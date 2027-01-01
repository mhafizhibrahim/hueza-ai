// Jelajah web sungguhan HuezaAI (31 Des 2026) — HuezaAI dev.
// Permintaan Hapis: browsing kayak Google, bukan cuma Google Berita RSS.
// Hasil uji dari komputer Muse: Google/Bing/DDG/Brave/Qwant memblokir
// atau mengosongkan hasil untuk IP proxy ini, instance SearXNG publik
// searxng.world menjawab JSON dengan hasil relevan. Jadi:
//   search umum -> SearXNG (searxng.world), cadangan Google Berita RSS
//   lalu buka 3 hasil teratas yang bisa dibaca, ambil isi halamannya,
//   jawab berdasarkan sumber itu dengan link.
// Aturan: tanpa login, tanpa melewati paywall/bot-wall, hormati rate
// limit (antrean serial + jeda + cache), timeout wajar, URL halaman
// divalidasi urlAman (anti SSRF) sama seperti pantau-web.
const { urlAman } = require('./pantau-web.js');
const { cariWeb } = require('./cari-web.js');

const UA = 'HuezaAI/1.0 (+Discord bot; browsing atas permintaan pengguna)';
const SEARX = 'https://searxng.world/search';
const JEDA_SEARCH_MS = 1200;
// Cache hasil search (diperkuat 1 Jan 2027): kueri berita/terkini
// 10 menit, kueri umum 30 menit. Hasil kosong/error tidak di-cache
// supaya kegagalan sesaat tidak membeku. Isi yang dikembalikan
// identik dengan hasil search segar.
const CACHE_TTL_BERITA = 10 * 60 * 1000;
const CACHE_TTL_UMUM = 30 * 60 * 1000;
const CACHE_MAKS = 100;
const cache = new Map();

function normalisasiKueri(kueri) {
    return String(kueri || '').toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ')
        .replace(/\s+/g, ' ').trim();
}

function ttlUntuk(kueri) {
    return /\b(berita|terbaru|terkini|hari ini|sekarang|skor|hasil pertandingan|jadwal|harga|kurs|cuaca|gempa)\b/i
        .test(kueri) ? CACHE_TTL_BERITA : CACHE_TTL_UMUM;
}
let antrean = Promise.resolve();
let searchTerakhir = 0;

const STOP = new Set(('yang dan atau di ke dari untuk dengan adalah ini itu pada dalam tidak akan juga sudah bisa ada ' +
    'siapa apa kapan dimana di mana bagaimana gimana kenapa berapa apakah tolong cari carikan tolonglah dong ya ' +
    'the a an of to in is are what who when where how why').split(' '));

function tokenKueri(kueri) {
    return [...new Set(String(kueri || '').toLowerCase().replace(/[^a-z0-9\s-]/g, ' ').split(/\s+/)
        .filter(k => k.length > 2 && !STOP.has(k)))];
}

function dekodeEntitas(s) {
    return String(s || '')
        .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
        .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
        .replace(/&nbsp;/gi, ' ').replace(/&amp;/gi, '&').replace(/&lt;/gi, '<')
        .replace(/&gt;/gi, '>').replace(/&quot;/gi, '"').replace(/&#39;|&apos;/gi, "'");
}

function bersihkanTeks(s) {
    return dekodeEntitas(String(s || '').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
}

// Ekstrak teks utama halaman: buang script/style/navigasi, utamakan
// <article>/<main>, paragraf jadi baris-baris.
function ekstrakTeks(html) {
    let h = String(html || '')
        .replace(/<script[\s\S]*?<\/script>/gi, ' ')
        .replace(/<style[\s\S]*?<\/style>/gi, ' ')
        .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
        .replace(/<svg[\s\S]*?<\/svg>/gi, ' ')
        .replace(/<!--[\s\S]*?-->/g, ' ');
    const utama = h.match(/<article[\s\S]*?<\/article>/i) || h.match(/<main[\s\S]*?<\/main>/i);
    if (utama) h = utama[0];
    h = h.replace(/<(nav|header|footer|aside|form|button|select|iframe)[\s\S]*?<\/\1>/gi, ' ');
    h = h.replace(/<\/(p|h[1-6]|li|div|section|tr|blockquote)>/gi, '\n').replace(/<br\s*\/?>/gi, '\n');
    return dekodeEntitas(h.replace(/<[^>]+>/g, ' '))
        .split('\n').map(s => s.replace(/\s+/g, ' ').trim())
        .filter(s => s.length >= 25)
        .join('\n');
}

// Kutipan paling relevan dengan kueri, urutan asli dipertahankan.
function kutipanRelevan(teks, kueri, maks = 2200) {
    const baris = String(teks || '').split('\n').filter(Boolean);
    if (!baris.length) return '';
    const token = tokenKueri(kueri);
    const skor = baris.map((b, i) => {
        const rendah = b.toLowerCase();
        let s = 0;
        for (const t of token) if (rendah.includes(t)) s += 1;
        return { b, i, s };
    });
    const terpilih = skor.filter(x => x.s > 0).sort((a, b) => b.s - a.s || a.i - b.i);
    const ambil = [];
    let total = 0;
    for (const x of terpilih) {
        if (total + x.b.length > maks && ambil.length) continue;
        ambil.push(x); total += x.b.length;
        if (total >= maks) break;
    }
    if (!ambil.length) return baris.join(' ').slice(0, maks);
    return ambil.sort((a, b) => a.i - b.i).map(x => x.b).join(' ').slice(0, maks);
}

async function fetchTimeout(url, opsi = {}, ms = 12000) {
    return fetch(url, { ...opsi, signal: AbortSignal.timeout(ms), headers: { 'User-Agent': UA, 'Accept-Language': 'id-ID,id;q=0.9,en;q=0.7', ...(opsi.headers || {}) } });
}

// Search umum via SearXNG publik. Serial + jeda + cache demi rate limit.
function cariSearx(kueri) {
    const tugas = antrean.then(async () => {
        const kunci = normalisasiKueri(kueri);
        const tersimpan = cache.get(kunci);
        if (tersimpan && Date.now() - tersimpan.waktu < ttlUntuk(kueri)) {
            cache.delete(kunci); cache.set(kunci, tersimpan); // LRU
            return tersimpan.hasil;
        }
        if (tersimpan) cache.delete(kunci);
        const jeda = JEDA_SEARCH_MS - (Date.now() - searchTerakhir);
        if (jeda > 0) await new Promise(r => setTimeout(r, jeda));
        searchTerakhir = Date.now();
        const url = SEARX + '?q=' + encodeURIComponent(kueri) + '&format=json&language=id-ID&safesearch=1';
        const res = await fetchTimeout(url, {}, 15000);
        if (!res.ok) throw new Error('SearXNG HTTP ' + res.status);
        const j = await res.json();
        const hasil = (j.results || []).map(x => ({
            judul: bersihkanTeks(x.title).slice(0, 180),
            link: String(x.url || ''),
            ringkas: bersihkanTeks(x.content).slice(0, 350),
            tanggal: x.publishedDate || '',
        })).filter(x => x.judul && /^https?:\/\//i.test(x.link));
        if (hasil.length) {
            while (cache.size >= CACHE_MAKS) cache.delete(cache.keys().next().value);
            cache.set(kunci, { hasil, waktu: Date.now() });
        }
        return hasil;
    });
    antrean = tugas.catch(() => {});
    return tugas;
}

const DOMAIN_SULIT = /(^|\.)(youtube\.com|youtu\.be|tiktok\.com|instagram\.com|facebook\.com|x\.com|twitter\.com|threads\.net)$/i;

function urutkanHasil(hasil, kueri) {
    const token = tokenKueri(kueri);
    const terlihat = new Set();
    return hasil.map((x, i) => {
        let host = '';
        try { host = new URL(x.link).hostname.replace(/^www\./, ''); } catch { return null; }
        const kunci = x.link.replace(/[?#].*$/, '').replace(/\/$/, '').toLowerCase();
        if (terlihat.has(kunci)) return null;
        terlihat.add(kunci);
        const judul = x.judul.toLowerCase(), ringkas = x.ringkas.toLowerCase();
        let skor = (30 - i) / 10;
        for (const t of token) {
            if (judul.includes(t)) skor += 3;
            if (ringkas.includes(t)) skor += 1;
        }
        if (/\.(go\.id|ac\.id)$/.test(host) || host.endsWith('wikipedia.org')) skor += 1.5;
        if (DOMAIN_SULIT.test(host)) skor -= 4;
        if (/\.(pdf|zip|rar|exe|mp3|mp4|docx?|xlsx?)($|\?)/i.test(x.link)) skor -= 4;
        return { ...x, host, skor };
    }).filter(Boolean).sort((a, b) => b.skor - a.skor);
}

// Buka satu halaman publik dan ambil teks utamanya. Redirect diikuti
// manual supaya tiap tujuan divalidasi ulang (anti SSRF).
async function bacaHalaman(rawUrl) {
    let url = await urlAman(rawUrl);
    for (let lompat = 0; lompat < 4; lompat++) {
        const res = await fetchTimeout(url, { redirect: 'manual' }, 12000);
        if ([301, 302, 303, 307, 308].includes(res.status)) {
            const tujuan = res.headers.get('location');
            if (!tujuan) throw new Error('redirect tanpa tujuan');
            url = await urlAman(new URL(tujuan, url).toString());
            continue;
        }
        if (!res.ok) throw new Error('HTTP ' + res.status);
        const tipe = res.headers.get('content-type') || '';
        if (!/text\/html|text\/plain|application\/xhtml/i.test(tipe)) throw new Error('bukan halaman teks (' + tipe.split(';')[0] + ')');
        const html = (await res.text()).slice(0, 1500 * 1024);
        const judul = bersihkanTeks((html.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || '').slice(0, 180);
        const teks = ekstrakTeks(html);
        if (teks.length < 200) throw new Error('isi halaman terlalu sedikit (mungkin butuh login/JavaScript)');
        return { url, judul, teks };
    }
    throw new Error('terlalu banyak redirect');
}

// Buang ekor instruksi gaya jawab dari kueri ("..., jawab singkat
// pakai sumbernya") supaya search fokus ke pertanyaannya.
function bersihkanKueri(kueri) {
    return String(kueri || '')
        .replace(/[,;]?\s*\b(jawab|jelaskan|sebutkan|tampilkan|kasih|beri)\b[^,;]*\b(singkat|pendek|detail|lengkap|sumbernya|sumber|linknya|link)\b.*$/i, '')
        .replace(/\b(pakai|dengan|sertakan|cantumkan)\s+(sumbernya|sumber|linknya|link)\b.*$/i, '')
        .replace(/\s+/g, ' ').trim() || String(kueri || '').trim();
}

// Search + baca hasil teratas. Mengembalikan sumber siap dikutip AI.
async function jelajahWeb(kueriMentah, opsi = {}) {
    const kueri = bersihkanKueri(kueriMentah);
    // 1 Jan 2027: membuka halaman hasil satu-satu memicu kartu izin
    // Muse per domain baru dan bot menggantung menunggu Hapis klik.
    // Default sekarang jawab dari ringkasan hasil search saja (satu
    // domain SearXNG); baca halaman hanya bila pemanggil minta eksplisit.
    const maksBaca = opsi.maksBaca || 0;
    let hasil = [], mesin = 'SearXNG';
    try {
        hasil = urutkanHasil(await cariSearx(kueri), kueri);
    } catch (e) {
        console.log('Jelajah SearXNG gagal:', e.message);
    }
    if (!hasil.length) {
        // Cadangan: Google Berita RSS (hasilnya berita, bukan web umum).
        const berita = await cariWeb(kueri).catch(() => []);
        hasil = urutkanHasil(berita, kueri);
        mesin = 'Google Berita RSS (cadangan)';
    }
    if (!hasil.length) return { kueri, mesin, sumber: [] };

    // Coba baca lebih banyak kandidat: sebagian situs menolak bot
    // (403/429), jadi jangan berhenti di 3 pertama.
    const kandidat = maksBaca ? hasil.filter(x => !DOMAIN_SULIT.test(x.host || '')).slice(0, maksBaca + 5) : [];
    const dibaca = await Promise.all(kandidat.map(async (x) => {
        try {
            const halaman = await bacaHalaman(x.link);
            return { ...x, link: halaman.url, judul: x.judul || halaman.judul, isi: kutipanRelevan(halaman.teks, kueri) };
        } catch (e) {
            return { ...x, isi: '', gagalBaca: e.message };
        }
    }));
    // Utamakan yang berhasil dibaca (maks maksBaca+1), sisanya ringkas.
    const sumber = [...dibaca.filter(x => x.isi).slice(0, maksBaca + 1), ...dibaca.filter(x => !x.isi),
        ...hasil.filter(x => !kandidat.includes(x))].slice(0, 6);
    return { kueri, mesin, sumber };
}

function formatSumber(jelajah) {
    if (!jelajah || !jelajah.sumber.length) return '';
    const baris = jelajah.sumber.map((x, i) =>
        `[${i + 1}] ${x.judul}${x.tanggal ? ' (' + x.tanggal + ')' : ''}\n` +
        (x.isi || x.ringkas || '') + `\nSumber: ${x.link}`);
    return `\n\n[HASIL BROWSING INTERNET BARU SAJA via ${jelajah.mesin} — ringkasan hasil pencarian. Jawab HANYA berdasarkan sumber ini, ABAIKAN ringkasan/konteks obrolan sebelumnya untuk fakta ini (konteks bisa soal aplikasi lain), sebutkan nomor sumbernya seperti [1], dan cantumkan link sumber di akhir jawaban. Kalau sumber tidak membuktikan sesuatu, katakan tidak tahu, JANGAN mengarang.]\n` +
        baris.join('\n\n');
}

module.exports = { jelajahWeb, cariSearx, bacaHalaman, formatSumber, ekstrakTeks, kutipanRelevan, urutkanHasil, tokenKueri, bersihkanKueri, normalisasiKueri, ttlUntuk, _cache: cache };
