// HuezaAI dev (31 Des 2026): cari lagu + preview 30 detik resmi Spotify.
// Terinspirasi scraper yang dikirim owner, tapi tanpa cookie akun orang
// dan tanpa download MP3 full. Token guest dari halaman embed Spotify.
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';
let SEARCH_HASH = 'dd4baf2c2759133c5422531bda654eadd8363589991778e0496abb8b9d9a40bc';

async function guestToken() {
    const r = await fetch('https://open.spotify.com/embed/track/4cOdK2wGLETKBW3PvgPWqT', { headers: { 'User-Agent': UA } });
    const html = await r.text();
    const m = html.match(/"accessToken":"([^"]+)"/);
    if (!m) throw new Error('token guest spotify tidak ditemukan');
    return m[1];
}

async function cariLagu(query) {
    const token = await guestToken();
    const variables = { searchTerm: query, offset: 0, limit: 5, numberOfTopResults: 5, includeAudiobooks: false, includeArtistHasConcertsField: false, includePreReleases: true, includeLocalConcertsField: false, includeAuthors: false };
    const extensions = { persistedQuery: { version: 1, sha256Hash: SEARCH_HASH } };
    const url = 'https://api-partner.spotify.com/pathfinder/v1/query?' + new URLSearchParams({
        operationName: 'searchDesktop', variables: JSON.stringify(variables), extensions: JSON.stringify(extensions),
    });
    const r = await fetch(url, { headers: { 'User-Agent': UA, Authorization: `Bearer ${token}`, 'app-platform': 'WebPlayer' } });
    const d = await r.json().catch(() => null);
    const items = d && d.data && d.data.searchV2 && d.data.searchV2.tracksV2 && d.data.searchV2.tracksV2.items;
    if (!items || !items.length) throw new Error('lagu tidak ditemukan');
    const t = items[0].item.data;
    const id = t.id || (t.uri || '').split(':').pop();
    // detail + preview dari embed
    const re = await fetch(`https://open.spotify.com/embed/track/${id}`, { headers: { 'User-Agent': UA } });
    const html = await re.text();
    const m = html.match(/__NEXT_DATA__[^>]*>([\s\S]*?)<\/script>/);
    const entity = m ? JSON.parse(m[1]).props.pageProps.state.data.entity : {};
    const coverSources = t.albumOfTrack && t.albumOfTrack.coverArt && t.albumOfTrack.coverArt.sources;
    return {
        id,
        judul: t.name,
        artis: ((t.artists && t.artists.items) || []).map(a => a.profile && a.profile.name).filter(Boolean).join(', '),
        album: t.albumOfTrack && t.albumOfTrack.name,
        durasiMs: t.duration && t.duration.totalMilliseconds,
        cover: coverSources && coverSources.slice().sort((a, b) => (b.width || 0) - (a.width || 0))[0].url,
        preview: (entity.audioPreview && entity.audioPreview.url) || null,
        url: `https://open.spotify.com/track/${id}`,
    };
}
// HuezaAI dev (31 Des 2026): tautan YouTube resmi buat dengar full di Discord,
// ala Soniv tapi tanpa download file-nya. Cuma cari videoId dari halaman
// hasil pencarian publik, tanpa akun dan tanpa mengambil audio.
async function cariYoutube(judul, artis) {
    const q = `${artis} ${judul} official audio`;
    const r = await fetch('https://www.youtube.com/results?search_query=' + encodeURIComponent(q), {
        headers: { 'User-Agent': UA, 'Accept-Language': 'en-US' },
    });
    if (!r.ok) throw new Error('youtube HTTP ' + r.status);
    const html = await r.text();
    const m = html.match(/"videoId":"([A-Za-z0-9_-]{11})"/);
    if (!m) throw new Error('video youtube tidak ditemukan');
    return `https://www.youtube.com/watch?v=${m[1]}`;
}

// HuezaAI dev (31 Des 2026): deteksi permintaan lagu SEBELUM web search.
// "search Dahlia - Sadewok" harus ke Spotify, bukan berita karangan.
// Berita eksplisit ("berita lagu viral hari ini") bukan permintaan lagu.
function deteksiPermintaanLagu(teks) {
    const t = String(teks || '').trim();
    if (!t || t.length > 160) return null;
    const beritaEksplisit = /\b(berita|news|viral|terbaru|terkini|hari ini|fakta|info|kabar)\b/i.test(t);
    // "cari lagu X" / "carikan song X" / "lagu X" / "putar lagu X"
    let m = t.match(/^(?:tolong\s+|coba\s+|dong\s+)?(?:cari(?:kan|in)?|search|find|putar(?:kan)?|play|dengerin|dengarkan)\s+(?:lagu|song|musik|music)\s+(.+)$/i)
        || t.match(/^(?:lagu|song)\s+(.+)$/i);
    if (m) {
        const q = m[1].replace(/\s+(dong|ya|nih|please)$/i, '').trim();
        return q.length >= 2 ? q : null;
    }
    // "search Judul - Artis" / "cari Judul - Artis" (tanpa kata lagu)
    m = t.match(/^(?:tolong\s+|coba\s+)?(?:search|cari(?:kan|in)?|find)\s+(.+?)\s+[-–—]\s+(.+)$/i);
    if (m && !beritaEksplisit) return `${m[1].trim()} ${m[2].trim()}`;
    return null;
}
module.exports = { cariLagu, cariYoutube, deteksiPermintaanLagu };

