// Pencarian web HuezaAI via Google Berita RSS (gratis, tanpa key)
async function cariWeb(query) {
    const url = 'https://news.google.com/rss/search?q=' + encodeURIComponent(query) + '&hl=id&gl=ID&ceid=ID:id';
    const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' } });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const xml = await res.text();
    const items = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].slice(0, 6).map(m => {
        const ambil = (tag) => {
            const mm = m[1].match(new RegExp('<' + tag + '>([\\s\\S]*?)</' + tag + '>'));
            return mm ? mm[1].replace(/<!\[CDATA\[|\]\]>/g, '').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').trim() : '';
        };
        return { judul: ambil('title'), link: ambil('link'), ringkas: ambil('description').slice(0, 300), tanggal: ambil('pubDate') };
    }).filter(x => x.judul);
    return items;
}
module.exports = { cariWeb };
