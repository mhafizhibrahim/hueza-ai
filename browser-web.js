// HuezaAI dev (31 Des 2026): screenshot tampilan web + klik elemen.
// 1 Jan 2027: screenshot biasa lewat API Microlink (api.microlink.io,
// satu domain saja — browser lokal memicu kartu persetujuan Muse tiap
// domain baru, kata Hapis "api aja, lebih bagus dan ga perlu izin
// izin"). Kualitas terukur: viewport desktop 1440x900 retina
// (2880x1800) JPEG q90, render JS penuh (YouTube/Soniv/Wikipedia
// terverifikasi visual, bukan blank). API key opsional: taruh di
// microlink-key.txt untuk kuota Pro, tanpa key tetap jalan.
// Klik elemen tidak bisa lewat API, tetap Chrome headless lokal.
// API gagal/timeout -> fallback browser lokal, ss tidak mati total.
const fs = require('fs');
const path = require('path');
const puppeteer = require('puppeteer-core');
const { urlAman } = require('./pantau-web.js');

const DOMAIN_API = 'api.microlink.io';

function bangunUrlApi(url) {
    const q = new URLSearchParams({
        url,
        screenshot: 'true',
        meta: 'false',
        embed: 'screenshot.url',
        'viewport.width': '1440',
        'viewport.height': '900',
        'screenshot.type': 'jpeg',
        'screenshot.quality': '90',
        waitForTimeout: '1000',
    });
    return 'https://' + DOMAIN_API + '/?' + q.toString();
}

function bacaKeyMicrolink(dir = __dirname) {
    try {
        const key = fs.readFileSync(path.join(dir, 'microlink-key.txt'), 'utf8').trim();
        return key.length >= 10 && !/\s/.test(key) ? key : null;
    } catch (_) { return null; }
}

function gambarValid(buffer) {
    if (!buffer || buffer.length < 10000) return false;
    const jpeg = buffer[0] === 0xff && buffer[1] === 0xd8;
    const png = buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47;
    return jpeg || png;
}

async function screenshotViaApi(rawUrl, opsi = {}) {
    const url = await urlAman(rawUrl);
    const fetchImpl = opsi.fetchImpl || fetch;
    const key = opsi.key !== undefined ? opsi.key : bacaKeyMicrolink(opsi.dir);
    const headers = { 'Accept-Language': 'id-ID,id;q=0.9,en;q=0.8' };
    if (key) headers['x-api-key'] = key;
    const res = await fetchImpl(bangunUrlApi(url), {
        headers,
        signal: AbortSignal.timeout(opsi.timeoutMs || 30000),
    });
    if (!res.ok) throw new Error('API screenshot HTTP ' + res.status);
    const buffer = Buffer.from(await res.arrayBuffer());
    if (!gambarValid(buffer)) throw new Error('API screenshot mengembalikan bukan gambar');
    return { buffer, judul: '', urlAkhir: url, klikBerhasil: null, via: 'api' };
}

function cariChrome() {
    const dasar = path.join(__dirname, '..', 'browser', 'chrome-headless-shell');
    try {
        for (const versi of fs.readdirSync(dasar)) {
            const kandidat = path.join(dasar, versi, 'chrome-headless-shell-linux64', 'chrome-headless-shell');
            if (fs.existsSync(kandidat)) return kandidat;
        }
    } catch {}
    return null;
}

let antrean = Promise.resolve();

async function jalankan(rawUrl, klikTeks) {
    const url = await urlAman(rawUrl);
    const executablePath = cariChrome();
    if (!executablePath) throw new Error('browser headless belum terpasang');
    // Chrome tidak bisa CONNECT langsung ke proxy keluar Muse (IPv6),
    // jadi buat relay lokal sebentar: Chrome -> 127.0.0.1 -> proxy keluar.
    const net = require('net');
    const relay = net.createServer((client) => {
        client.once('data', (buf) => {
            const upstream = net.connect(3128, 'hatch-egress-proxy', () => {
                upstream.write(buf);
                client.pipe(upstream);
                upstream.pipe(client);
            });
            upstream.on('error', () => client.destroy());
            client.on('error', () => upstream.destroy());
        });
    });
    await new Promise((resolve, reject) => { relay.once('error', reject); relay.listen(0, '127.0.0.1', resolve); });
    const proxyArg = '--proxy-server=http://127.0.0.1:' + relay.address().port;
    let browser;
    try {
        browser = await puppeteer.launch({
        executablePath,
        headless: true,
        args: [
            '--no-sandbox',
            '--disable-dev-shm-usage',
            '--disable-gpu',
            proxyArg,
            '--ignore-certificate-errors',
            '--window-size=1280,800'
        ]
    });
    try {
        const page = await browser.newPage();
        await page.setViewport({ width: 1280, height: 800 });
        await page.setUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 HuezaAI-Screenshot');
        // Optimasi 1 Jan 2027: networkidle2 menunggu iklan/tracker yang
        // tidak pernah diam (terukur 8,1 dtk untuk example.com). Cukup
        // DOM siap + jeda render singkat; halaman berat tetap kena
        // batas 20 detik lalu screenshot apa adanya.
        await page.setExtraHTTPHeaders({ 'Accept-Language': 'id-ID,id;q=0.9,en;q=0.8' }).catch(() => {});
        await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 20000 }).catch(async (e) => {
            if (!/timeout/i.test(e.message)) throw e;
        });
        // 1 Jan 2027: YouTube tampil nyaris putih kosong dengan 900ms
        // (aplikasi JS-nya belum selesai render). 2,2 detik memberi waktu
        // render tanpa kembali ke networkidle yang tidak pernah diam.
        await new Promise(r => setTimeout(r, 1500));
        let klikBerhasil = null;
        if (klikTeks) {
            const target = klikTeks.trim();
            const selectorLike = /^[.#\[]/.test(target) || target.includes('>');
            if (selectorLike) {
                const el = await page.$(target).catch(() => null);
                if (!el) throw new Error('elemen "' + target + '" tidak ditemukan');
                await el.click();
                klikBerhasil = target;
            } else {
                const ketemu = await page.evaluate((teks) => {
                    const kandidat = [...document.querySelectorAll('a, button, [role="button"], input[type="submit"], input[type="button"]')];
                    const cocok = kandidat.find(el => (el.innerText || el.value || '').trim().toLowerCase() === teks.toLowerCase())
                        || kandidat.find(el => (el.innerText || el.value || '').trim().toLowerCase().includes(teks.toLowerCase()));
                    if (!cocok) return null;
                    cocok.scrollIntoView({ block: 'center' });
                    const label = (cocok.innerText || cocok.value || '').trim().slice(0, 80);
                    cocok.click();
                    return label;
                }, target);
                if (!ketemu) throw new Error('tombol/link bertuliskan "' + target + '" tidak ditemukan');
                klikBerhasil = ketemu;
            }
            await Promise.race([
                page.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 8000 }).catch(() => null),
                new Promise(r => setTimeout(r, 3000))
            ]);
        }
        await urlAman(page.url());
        // JPEG kualitas 82: jauh lebih kecil dari PNG untuk foto web,
        // upload ke Discord lebih cepat, teks tetap terbaca.
        const buffer = Buffer.from(await page.screenshot({ type: 'jpeg', quality: 82 }));
        return { buffer, judul: await page.title().catch(() => ''), urlAkhir: page.url(), klikBerhasil };
    } finally {
        await browser.close().catch(() => {});
    }
    } finally {
        relay.close();
    }
}

function screenshotLokal(rawUrl, klikTeks) {
    const tugas = antrean.then(() => jalankan(rawUrl, klikTeks));
    antrean = tugas.catch(() => {});
    return tugas;
}

// Screenshot biasa: API dulu (kualitas retina, satu domain), gagal
// baru browser lokal. Klik elemen: selalu lokal (API tidak bisa klik).
async function screenshotWeb(rawUrl, klikTeks, opsi = {}) {
    if (klikTeks) return screenshotLokal(rawUrl, klikTeks);
    try {
        return await screenshotViaApi(rawUrl, opsi);
    } catch (e) {
        console.log('API screenshot gagal (' + e.message + '), fallback browser lokal');
        if (opsi.tanpaFallback) throw e;
        const hasil = await screenshotLokal(rawUrl);
        return { ...hasil, via: 'lokal' };
    }
}

module.exports = { screenshotWeb, screenshotViaApi, bangunUrlApi, gambarValid, bacaKeyMicrolink, DOMAIN_API };
