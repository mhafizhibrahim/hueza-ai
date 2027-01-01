// HuezaAI dev (31 Des 2026): pantau isi tampilan web secara berkala dan kabari
// channel Discord kalau isinya berubah. Hanya URL publik http/https; alamat
// privat/internal ditolak supaya bot tidak dipakai mengintip jaringan dalam.
const fs = require('fs');
const crypto = require('crypto');
const dns = require('dns').promises;
const net = require('net');

const INTERVAL_MS = 60 * 1000;
const MAKS_PANTAUAN = 20;
const MAKS_PER_CHANNEL = 5;

function ipPrivat(ip) {
    if (net.isIPv4(ip)) {
        const [a, b] = ip.split('.').map(Number);
        return a === 10 || a === 127 || a === 0 ||
            (a === 172 && b >= 16 && b <= 31) ||
            (a === 192 && b === 168) ||
            (a === 169 && b === 254) ||
            (a === 100 && b >= 64 && b <= 127);
    }
    const v6 = ip.toLowerCase();
    return v6 === '::1' || v6.startsWith('fe80:') || v6.startsWith('fc') || v6.startsWith('fd') || v6.startsWith('::ffff:127.') || v6.startsWith('::ffff:10.') || v6.startsWith('::ffff:192.168.');
}

async function urlAman(raw) {
    let u;
    try { u = new URL(raw); } catch { throw new Error('URL tidak valid'); }
    if (!['http:', 'https:'].includes(u.protocol)) throw new Error('hanya URL http/https yang bisa dipantau');
    const host = u.hostname.toLowerCase();
    if (host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) throw new Error('alamat internal tidak boleh dipantau');
    if (net.isIP(host)) {
        if (ipPrivat(host)) throw new Error('alamat IP privat tidak boleh dipantau');
    } else {
        const hasil = await dns.lookup(host, { all: true }).catch(() => []);
        if (!hasil.length) throw new Error('domain tidak bisa ditemukan');
        if (hasil.some(r => ipPrivat(r.address))) throw new Error('domain mengarah ke alamat privat, ditolak');
    }
    return u.toString();
}

function teksTampilan(html) {
    return html
        .replace(/<script[\s\S]*?<\/script>/gi, ' ')
        .replace(/<style[\s\S]*?<\/style>/gi, ' ')
        .replace(/<!--[\s\S]*?-->/g, ' ')
        .replace(/<[^>]+>/g, '\n')
        .replace(/&nbsp;/gi, ' ')
        .replace(/&amp;/gi, '&')
        .replace(/&lt;/gi, '<')
        .replace(/&gt;/gi, '>')
        .replace(/&quot;/gi, '"')
        .replace(/&#39;|&apos;/gi, "'")
        .split('\n')
        .map(s => s.replace(/\s+/g, ' ').trim())
        .filter(Boolean)
        .join('\n')
        .slice(0, 30000);
}

async function ambilIsi(rawUrl) {
    let url = await urlAman(rawUrl);
    for (let lompat = 0; lompat < 4; lompat++) {
        const res = await fetch(url, {
            redirect: 'manual',
            signal: AbortSignal.timeout(15000),
            headers: { 'User-Agent': 'HuezaAI-WebMonitor/1.0 (+Discord bot pemantau perubahan web)' }
        });
        if ([301, 302, 303, 307, 308].includes(res.status)) {
            const tujuan = res.headers.get('location');
            if (!tujuan) throw new Error('redirect tanpa tujuan');
            url = await urlAman(new URL(tujuan, url).toString());
            continue;
        }
        if (!res.ok) throw new Error('HTTP ' + res.status);
        const html = (await res.text()).slice(0, 2 * 1024 * 1024);
        const judul = (html.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1];
        const teks = teksTampilan(html);
        return {
            url,
            judul: judul ? judul.replace(/\s+/g, ' ').trim().slice(0, 150) : '',
            teks,
            hash: crypto.createHash('sha256').update(teks).digest('hex')
        };
    }
    throw new Error('terlalu banyak redirect');
}

function contohPerubahan(lama, baru) {
    const setLama = new Set(lama.split('\n'));
    const setBaru = new Set(baru.split('\n'));
    const tambah = baru.split('\n').filter(s => !setLama.has(s)).slice(0, 5);
    const hilang = lama.split('\n').filter(s => !setBaru.has(s)).slice(0, 5);
    let out = '';
    if (tambah.length) out += '\n**Baru:**\n' + tambah.map(s => '+ ' + s.slice(0, 150)).join('\n');
    if (hilang.length) out += '\n**Hilang:**\n' + hilang.map(s => '- ' + s.slice(0, 150)).join('\n');
    return out.slice(0, 1200);
}

function buatPantauWeb({ client, file }) {
    let daftar = [];
    try { daftar = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { daftar = []; }
    if (!Array.isArray(daftar)) daftar = [];
    // Antrean alert persisten (1 Jan 2027): perubahan yang terdeteksi
    // disimpan dulu, dihapus hanya setelah terkirim. Alert tidak
    // hilang kalau bot mati/gagal kirim, dan tidak dobel.
    const fileAlert = file.replace(/\.json$/, '-alert.json');
    let antreAlert = [];
    try { antreAlert = JSON.parse(fs.readFileSync(fileAlert, 'utf8')); } catch { antreAlert = []; }
    if (!Array.isArray(antreAlert)) antreAlert = [];
    const simpanAlert = () => { try { fs.writeFileSync(fileAlert, JSON.stringify(antreAlert, null, 2)); } catch (e) { console.log('Gagal simpan antrean alert:', e.message); } };

    const simpan = () => { try { fs.writeFileSync(file, JSON.stringify(daftar, null, 2)); } catch (e) { console.log('Gagal simpan pantauan web:', e.message); } };

    let sedangKirimAlert = false;
    async function kirimAntreAlert() {
        if (sedangKirimAlert) return;
        sedangKirimAlert = true;
        try {
            for (const a of [...antreAlert]) {
                if ((a.percobaan || 0) >= 10 || Date.now() - a.dibuat > 24 * 60 * 60 * 1000) {
                    antreAlert = antreAlert.filter(x => x !== a); simpanAlert(); continue;
                }
                try {
                    const channel = await client.channels.fetch(a.channelId).catch(() => null);
                    if (!channel) throw new Error('channel tidak ketemu');
                    let files = [];
                    if ((a.percobaan || 0) === 0) {
                        try {
                            const { screenshotWeb } = require('./browser-web.js');
                            const ss = await screenshotWeb(a.url);
                            files = [{ attachment: ss.buffer, name: 'tampilan-web.png' }];
                        } catch (e) { console.log('Screenshot pantauan gagal:', e.message); }
                    }
                    await channel.send({ content: a.konten, files });
                    antreAlert = antreAlert.filter(x => x !== a);
                    simpanAlert();
                } catch (e) {
                    a.percobaan = (a.percobaan || 0) + 1;
                    simpanAlert();
                    console.log('Gagal kirim notif pantauan (percobaan', a.percobaan + '):', e.message);
                }
            }
        } finally { sedangKirimAlert = false; }
    }

    async function tambah(rawUrl, channelId, userId) {
        const url = await urlAman(rawUrl);
        if (daftar.some(p => p.url === url && p.channelId === channelId)) throw new Error('web itu sudah dipantau di channel ini');
        if (daftar.length >= MAKS_PANTAUAN) throw new Error('pantauan sudah penuh (' + MAKS_PANTAUAN + ')');
        if (daftar.filter(p => p.channelId === channelId).length >= MAKS_PER_CHANNEL) throw new Error('channel ini sudah memantau ' + MAKS_PER_CHANNEL + ' web, batasnya segitu');
        const isi = await ambilIsi(url);
        daftar.push({ url: isi.url, channelId, userId, judul: isi.judul, hash: isi.hash, teks: isi.teks, terakhir: Date.now() });
        simpan();
        return isi;
    }

    function hapus(rawUrl, channelId) {
        const sebelum = daftar.length;
        daftar = daftar.filter(p => !(p.channelId === channelId && (p.url === rawUrl || p.url.replace(/\/$/, '') === String(rawUrl).replace(/\/$/, ''))));
        if (daftar.length !== sebelum) simpan();
        return sebelum - daftar.length;
    }

    const daftarChannel = (channelId) => daftar.filter(p => p.channelId === channelId);

    async function periksaSatu(p) {
        try {
            const isi = await ambilIsi(p.url);
            p.terakhir = Date.now();
            if (isi.hash !== p.hash) {
                const contoh = contohPerubahan(p.teks || '', isi.teks);
                p.hash = isi.hash;
                p.teks = isi.teks;
                p.judul = isi.judul || p.judul;
                simpan();
                antreAlert.push({
                    id: Date.now().toString(36) + Math.random().toString(36).slice(2, 8),
                    channelId: p.channelId, url: p.url,
                    konten: '🔔 **Isi web berubah!**\n' + (p.judul ? '**' + p.judul + '**\n' : '') + p.url + contoh,
                    dibuat: Date.now(), percobaan: 0,
                });
                simpanAlert();
                console.log('Pantauan web berubah:', p.url);
                await kirimAntreAlert();
            }
        } catch (e) {
            console.log('Pantauan web gagal cek', p.url, '-', e.message);
        }
    }

    let timer = null;
    function mulai() {
        if (timer) return;
        // Startup: kirim alert tertunda + cek langsung, supaya
        // perubahan selama bot mati ketahuan sekarang, bukan semenit lagi.
        kirimAntreAlert().catch(e => console.log('Kirim alert tertunda gagal:', e.message));
        (async () => { for (const p of [...daftar]) await periksaSatu(p); })()
            .catch(e => console.log('Cek pantauan awal gagal:', e.message));
        timer = setInterval(async () => {
            await kirimAntreAlert();
            for (const p of [...daftar]) await periksaSatu(p);
        }, INTERVAL_MS);
        console.log('Pemantau web aktif:', daftar.length, 'pantauan, cek tiap', INTERVAL_MS / 1000, 'detik');
    }

    return { tambah, hapus, daftarChannel, mulai };
}

module.exports = { buatPantauWeb, urlAman };
