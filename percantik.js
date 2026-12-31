// HuezaAI dev (31 Des 2026): pemetaan fungsi channel -> emoji untuk percantik.
// Deteksi dari nama (Indonesia/Inggris), nama kategori, topik, dan tipe channel,
// supaya emoji tidak jatuh ke fallback yang sama semua.

// Urutan penting: yang spesifik dicek duluan.
const ATURAN = [
    [/aturan|peraturan|rules?|tata-tertib|guidelines?/, '📜'],
    [/pengumuman|announcements?|berita|news|info|update|informasi/, '📢'],
    [/selamat-datang|welcome|sambutan|gerbang|pintu-masuk/, '👋'],
    [/perkenalan|intro|kenalan/, '🙋'],
    [/giveaway|event|acara|lomba|undian/, '🎉'],
    [/saran|suggestion|feedback|masukan|usulan/, '💡'],
    [/tiket|ticket|bantuan|help|support|laporan|report|pengaduan/, '🎫'],
    [/log|audit|staff|admin|moderator|mod-|khusus-staff/, '🛡️'],
    [/level|leaderboard|peringkat|xp|rank/, '🏆'],
    [/kuis|quiz|tebak|trivia/, '🧠'],
    [/musik|music|lagu|spotify|karaoke|nyanyi/, '🎵'],
    [/game|gaming|mabar|roblox|minecraft|valorant|mobile-legends|mlbb|free-fire|pubg|genshin|steam|esport/, '🎮'],
    [/meme|shitpost|lucu|jokes?/, '😂'],
    [/foto|media|gambar|video|clip|klip|art|fanart|screenshot|galeri|gallery|selfie/, '📸'],
    [/bot|command|perintah|prefix/, '🤖'],
    [/belajar|sekolah|tugas|materi|kelas|study|homework|ujian|jadwal-pelajaran/, '📚'],
    [/coding|program|developer|dev|ngoding|github/, '💻'],
    [/anime|wibu|manga|otaku/, '🌸'],
    [/bola|olahraga|sport|futsal|sepak/, '⚽'],
    [/jualan|store|shop|market|toko|dagang|jual-beli/, '🛒'],
    [/ekonomi|uang|duit|bisnis|cuan/, '💰'],
    [/sholat|salat|ibadah|doa|quran|ngaji|masjid|puasa|ramadan/, '🕌'],
    [/curhat|cerita|keluh/, '💭'],
    [/diskusi|debat|bahas|opini/, '🗣️'],
    [/random|off-topic|offtopic|acak|bebas/, '🎲'],
    [/afk|tidur|istirahat|sleep/, '💤'],
    [/stream|live|nobar|watch/, '📺'],
    [/rapat|meeting|diskusi-suara|podcast/, '🎙️'],
    [/ngobrol|chat|general|umum|santai|lounge|hangout|main|tongkrongan|basecamp/, '💬'],
];

function bersihkanNama(nama) {
    return String(nama || '')
        .replace(/^[^a-zA-Z0-9]+/u, '')          // buang emoji/simbol di depan
        .replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}️]/gu, '')
        .toLowerCase()
        .replace(/[\s_]+/g, '-')
        .replace(/-+/g, '-')
        .replace(/^-|-$/g, '');
}

// tipe: string discord.js ChannelType numerik atau nama ('voice','text','category','forum','stage','announcement')
function emojiUntukChannel({ nama, tipe, kategori, topik } = {}) {
    const bersih = bersihkanNama(nama);
    const konteks = [bersih, bersihkanNama(kategori), bersihkanNama(topik)].filter(Boolean).join(' ');
    for (const [pola, emoji] of ATURAN) {
        if (pola.test(bersih)) return emoji;
    }
    // Nama channel tidak dikenali: coba konteks kategori/topik.
    for (const [pola, emoji] of ATURAN) {
        if (pola.test(konteks)) return emoji;
    }
    // Fallback menurut tipe, bukan satu emoji untuk semua.
    const t = String(tipe ?? '').toLowerCase();
    if (t === '2' || t.includes('voice')) return '🔊';
    if (t === '13' || t.includes('stage')) return '🎤';
    if (t === '4' || t.includes('categor')) return '📂';
    if (t === '15' || t.includes('forum')) return '🧵';
    if (t === '5' || t.includes('announce')) return '📢';
    return '💬';
}

function namaModernChannel(ch) {
    const bersih = bersihkanNama(ch.name) || 'channel';
    const emoji = emojiUntukChannel({
        nama: ch.name,
        tipe: ch.type,
        kategori: ch.parent && ch.parent.name,
        topik: ch.topic,
    });
    const t = String(ch.type ?? '');
    // Kategori gaya modern: emoji + NAMA BESAR.
    if (t === '4') return `${emoji} ${bersih.replace(/-/g, ' ').toUpperCase()}`.slice(0, 90);
    return `${emoji}・${bersih}`.slice(0, 90);
}

module.exports = { emojiUntukChannel, namaModernChannel, bersihkanNama };
