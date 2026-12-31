// Cari gambar HuezaAI (31 Des 2026) — HuezaAI dev.
// Permintaan Hapis: "-ai cari gambar kucing" membalas galeri gambar
// hasil pencarian (bukan gambar buatan AI). Sumber yang diuji dari
// komputer Muse:
//   - SearXNG searxng.world: kategori images diabaikan instance itu,
//     hasilnya web umum tanpa img_src. Tidak bisa dipakai.
//   - Bing Images langsung: markup tanpa hasil terstruktur untuk IP ini.
//   - DuckDuckGo Images (i.js + token vqd): jalan, ~1 detik, hasil
//     relevan, thumbnail HTTPS. Ini sumber utama (indeksnya dari Bing).
//   - Wikimedia Commons API: jalan, gambar lisensi bebas. Cadangan.
// Safe search: kp=1 (strict) di DuckDuckGo + saringan kata dewasa di
// kueri/judul/URL. Rate limit: antrean serial + jeda + cache 5 menit.

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';
const JEDA_MS = 1200;
const CACHE_TTL = 5 * 60 * 1000;
const cache = new Map();
let antrean = Promise.resolve();
let terakhir = 0;

// Kata yang menandai permintaan/judul dewasa. Dicek sebagai kata utuh
// (atau frasa) supaya "seksual" tertangkap tapi "Essex" tidak.
const KATA_DEWASA = /\b(porn\w*|bokep|xxx|hentai|nude\w*|naked|telanjang|bugil|seks|sex|sexy|erotis|erotic|adult|dewasa|nsfw|onlyfans|jav|memek|kontol|tetek|payudara telanjang|gadis telanjang|cewek telanjang|wanita telanjang|foto bugil|gambar bugil|video bokep)\b/i;

function kueriDewasa(kueri) {
    return KATA_DEWASA.test(String(kueri || ''));
}

function bersihJudul(s) {
    return String(s || '').replace(/\s+/g, ' ').trim().slice(0, 120);
}

function hostDari(url) {
    try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return ''; }
}

// Saring + rapikan hasil mentah jadi daftar gambar siap tampil.
function saringHasil(mentah, maks = 4) {
    const terlihat = new Set();
    const hasil = [];
    for (const x of mentah || []) {
        const gambar = String(x.gambar || '');
        const thumb = String(x.thumbnail || '');
        // Embed Discord butuh HTTPS; thumbnail DDG selalu HTTPS.
        const tampil = /^https:\/\//i.test(gambar) ? gambar : (/^https:\/\//i.test(thumb) ? thumb : '');
        if (!tampil) continue;
        if (x.lebar && x.lebar < 200) continue; // ikon/thumbnail mungil
        const judul = bersihJudul(x.judul) || 'Gambar';
        if (KATA_DEWASA.test(judul) || KATA_DEWASA.test(gambar) || KATA_DEWASA.test(String(x.sumber || ''))) continue;
        const kunci = tampil.replace(/[?#].*$/, '').toLowerCase();
        if (terlihat.has(kunci)) continue;
        terlihat.add(kunci);
        hasil.push({
            judul,
            gambar: tampil,
            gambarAsli: gambar,
            sumber: /^https?:\/\//i.test(String(x.sumber || '')) ? String(x.sumber) : '',
            host: hostDari(x.sumber) || hostDari(gambar),
            lebar: x.lebar || 0,
            tinggi: x.tinggi || 0,
        });
        if (hasil.length >= maks) break;
    }
    return hasil;
}

async function fetchTimeout(url, opsi = {}, ms = 15000) {
    return fetch(url, {
        ...opsi,
        signal: AbortSignal.timeout(ms),
        headers: { 'User-Agent': UA, 'Accept-Language': 'id-ID,id;q=0.9,en;q=0.7', ...(opsi.headers || {}) },
    });
}

// DuckDuckGo Images: ambil token vqd dari halaman, lalu i.js JSON.
// kp=1 = safe search strict.
async function cariDdg(kueri) {
    const halaman = await fetchTimeout(
        'https://duckduckgo.com/?q=' + encodeURIComponent(kueri) + '&iax=images&ia=images&kp=1');
    if (!halaman.ok) throw new Error('DuckDuckGo HTTP ' + halaman.status);
    const html = await halaman.text();
    const vqd = (html.match(/vqd=["']([\d-]+)["']/) || [])[1];
    if (!vqd) throw new Error('token vqd DuckDuckGo tidak ketemu');
    const url = 'https://duckduckgo.com/i.js?l=id-id&o=json&q=' + encodeURIComponent(kueri) +
        '&vqd=' + vqd + '&f=,,,&p=1';
    const res = await fetchTimeout(url, { headers: { Referer: 'https://duckduckgo.com/' } });
    if (!res.ok) throw new Error('DuckDuckGo i.js HTTP ' + res.status);
    const j = await res.json();
    return (j.results || []).map(x => ({
        judul: x.title,
        gambar: x.image,
        thumbnail: x.thumbnail,
        sumber: x.url,
        lebar: x.width,
        tinggi: x.height,
    }));
}

// Cadangan: Wikimedia Commons (gambar lisensi bebas, API resmi).
async function cariCommons(kueri) {
    const url = 'https://commons.wikimedia.org/w/api.php?action=query&generator=search' +
        '&gsrsearch=' + encodeURIComponent(kueri + ' filetype:bitmap') +
        '&gsrnamespace=6&gsrlimit=12&prop=imageinfo&iiprop=url|size&iiurlwidth=900&format=json';
    const res = await fetchTimeout(url, { headers: { 'User-Agent': 'HuezaAI/1.0 (Discord bot; cari gambar atas permintaan pengguna)' } });
    if (!res.ok) throw new Error('Commons HTTP ' + res.status);
    const j = await res.json();
    const pages = j.query ? Object.values(j.query.pages || {}) : [];
    return pages
        .sort((a, b) => (a.index || 0) - (b.index || 0))
        .map(p => {
            const info = (p.imageinfo || [])[0] || {};
            return {
                judul: String(p.title || '').replace(/^File:/, '').replace(/\.[a-z0-9]+$/i, '').replace(/_/g, ' '),
                gambar: info.thumburl || info.url,
                thumbnail: info.thumburl,
                sumber: info.descriptionurl,
                lebar: info.thumbwidth || info.width,
                tinggi: info.thumbheight || info.height,
            };
        });
}

// Cari gambar: serial + jeda + cache demi rate limit sumbernya.
function cariGambar(kueriMentah, maks = 4) {
    const kueri = String(kueriMentah || '').replace(/\s+/g, ' ').trim().slice(0, 100);
    const tugas = antrean.then(async () => {
        if (!kueri) return { kueri, mesin: '', hasil: [] };
        const kunci = kueri.toLowerCase();
        const tersimpan = cache.get(kunci);
        if (tersimpan && Date.now() - tersimpan.waktu < CACHE_TTL) return tersimpan.data;
        const jeda = JEDA_MS - (Date.now() - terakhir);
        if (jeda > 0) await new Promise(r => setTimeout(r, jeda));
        terakhir = Date.now();
        let hasil = [], mesin = 'DuckDuckGo Images';
        try {
            hasil = saringHasil(await cariDdg(kueri), maks);
        } catch (e) {
            console.log('Cari gambar DuckDuckGo gagal:', e.message);
        }
        if (!hasil.length) {
            try {
                hasil = saringHasil(await cariCommons(kueri), maks);
                mesin = 'Wikimedia Commons (cadangan)';
            } catch (e) {
                console.log('Cari gambar Commons gagal:', e.message);
            }
        }
        const data = { kueri, mesin, hasil };
        if (hasil.length) {
            if (cache.size >= 100) cache.delete(cache.keys().next().value);
            cache.set(kunci, { data, waktu: Date.now() });
        }
        return data;
    });
    antrean = tugas.catch(() => {});
    return tugas;
}

// Galeri embed: 4 embed dengan url sama digabung Discord jadi kolase.
// Embed pertama berisi judul + daftar sumber, sisanya gambar saja.
function buatEmbedGaleri(EmbedBuilder, data) {
    const { kueri, mesin, hasil } = data;
    const urlCari = 'https://duckduckgo.com/?q=' + encodeURIComponent(kueri) + '&iax=images&ia=images';
    const daftar = hasil.map((x, i) => {
        const judul = x.judul.replace(/[\[\]]/g, ''); // kurung siku merusak link markdown
        return `${i + 1}. ${x.sumber ? `[${judul}](${x.sumber})` : judul}${x.host ? ` — ${x.host}` : ''}`;
    }).join('\n');
    const pertama = new EmbedBuilder()
        .setTitle(`🖼️ Gambar: ${kueri}`)
        .setURL(urlCari)
        .setDescription(daftar)
        .setImage(hasil[0].gambar)
        .setColor(0x5865f2)
        .setFooter({ text: `Sumber: ${mesin} • safe search aktif • klik judul buat halaman aslinya` })
        .setTimestamp();
    const embeds = [pertama];
    for (const x of hasil.slice(1)) {
        embeds.push(new EmbedBuilder().setURL(urlCari).setImage(x.gambar).setColor(0x5865f2));
    }
    return embeds;
}

// Deteksi permintaan cari gambar eksplisit. Mengembalikan kueri atau
// null. Dibedakan dari buat gambar AI ("buatkan gambar kucing" = AI,
// "cari gambar kucing" / "gambar kucing" = pencarian).
function deteksiCariGambar(teks) {
    const t = String(teks || '').trim();
    if (!t) return null;
    // Buat gambar AI / edit foto: bukan pencarian.
    if (/\b(buatkan|bikinkan|buat|bikin|gambar(kan)?|lukis(kan)?|generate|edit|hapus background|jadikan stiker)\b[^.]*\b(gambar|foto|logo|ilustrasi|wallpaper|stiker)\b/i.test(t)
        && !/\b(cari|carikan|search|tampilkan|lihat)\b/i.test(t)) return null;
    let m = t.match(/^(?:tolong\s+|coba\s+)?(?:cari(?:kan|in)?|search|tampilkan|lihat(?:kan)?|kasih|beri)\s+(?:gambar|foto|image|pic(?:ture)?s?)\s+(?:tentang\s+|dari\s+|of\s+)?(.+)/i)
        || t.match(/^(?:tolong\s+|coba\s+)?(?:cari(?:kan|in)?|search)\s+(?:di\s+|ke\s+|pakai\s+|lewat\s+)?(?:google|internet|web)\s+(?:gambar|foto)\s+(.+)/i)
        || t.match(/^(?:gambar|foto)\s+(.+)/i)
        || t.match(/\b(?:cari(?:kan|in)?|search)\s+(?:gambar|foto)\s+(.+)/i);
    if (!m) return null;
    const kueri = m[1]
        .replace(/^(?:di\s+|ke\s+|pakai\s+|lewat\s+)?(?:google|internet|web)\s+/i, '')
        .replace(/\s+(?:di\s+)?(?:google|internet|web)$/i, '')
        .replace(/\b(dong|ya|please|plis)\b[.!?]*$/i, '').replace(/[.!?]+$/, '').trim();
    if (kueri.length < 2) return null;
    if (/^(ini|itu|yang|nya|di atas|tadi)\b/i.test(kueri)) return null; // merujuk lampiran/konteks
    return kueri.slice(0, 100);
}

module.exports = { cariGambar, buatEmbedGaleri, deteksiCariGambar, kueriDewasa, saringHasil };
