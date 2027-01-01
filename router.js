// Router maksud HuezaAI (31 Des 2026) — HuezaAI dev.
// Keluhan owner: "masih banyak yang ga sesuai perintah dan malah
// nyantol kata kunci". Arsitektur baru:
//   1. Jalur cepat: HANYA perintah sangat eksplisit (pola perintah/
//      pertanyaan yang jelas bentuknya) langsung dirutekan, tanpa AI.
//   2. Ambigu / sinyal lemah / konflik sinyal / negasi: maksud dibaca
//      AI klasifikasi ringan SEBELUM fitur apa pun jalan.
//   3. Tanpa sinyal fitur sama sekali: ngobrol biasa, tanpa AI
//      klasifikasi (hemat kuota) dan tanpa prompt mantra.
// Kata kunci lama hanya jadi sinyal "mungkin fitur" + cadangan bila
// klasifikasi gagal — bukan lagi penentu.
const { deteksiPermintaanLagu } = require('./spotify.js');
const { deteksiPermintaanProfil } = require('./maksud.js');
const { deteksiPermintaanGempa, deteksiPermintaanCuaca, deteksiPeringatanDini } = require('./bmkg.js');
const { deteksiLanjutan } = require('./konteks.js');
const { deteksiCariGambar } = require('./cari-gambar.js');
const { deteksiVideoLirik } = require('./video.js');

const INTENT = [
    'LAGU', 'CUACA', 'GEMPA', 'PERINGATAN', 'COUNTDOWN', 'PROFIL',
    'INFO_SERVER', 'LEVEL', 'LEADERBOARD', 'KUIS', 'KLASEMEN_BOLA',
    'KLASEMEN_F1', 'KURS', 'JADWAL_BOLA', 'DAFTAR_ADMIN', 'DAFTAR_MEMBER',
    'OWNER_SERVER', 'NAMA_BOT', 'DAFTAR_SERVER', 'PERCANTIK', 'PURGE',
    'ANTI_SPAM', 'STIKER', 'SETUP', 'AKSI_SERVER', 'CARI_GAMBAR', 'GAMBAR', 'BERITA',
    'VIDEO_LIRIK', 'NGOBROL',
];

// Negasi / pertanyaan tentang fitur / omongan lewat: jangan pernah
// jalur cepat, biar AI yang membaca maksudnya.
const NEGASI = /\b(jangan|nggak usah|gak usah|gausah|tidak usah|batal|stop|cancel|jgn)\b/i;
const TENTANG_FITUR = /\b(gimana cara|bagaimana cara|cara pakai|apa itu|kenapa|kok bisa|bisa nggak|bisa ga|fitur apa|lu bisa apa|kamu bisa apa|bisa apa aja)\b/i;

function sinyalFitur(t) {
    const s = [];
    const cek = (nama, re) => { if (re.test(t)) s.push(nama); };
    cek('LAGU', /\b(lagu|song|musik|spotify|preview)(nya)?\b/i);
    cek('CUACA', /\b(cuaca|hujan|panas|mendung|prakiraan)(nya)?\b/i);
    cek('GEMPA', /\bgempa(nya)?\b/i);
    cek('PERINGATAN', /\b(peringatan dini|cuaca ekstrem|nowcast)(nya)?\b/i);
    cek('COUNTDOWN', /\b(countdown|hitung mundur|tahun baru|ramadan|puasa)(nya)?\b/i);
    cek('PROFIL', /\b(profil|profile)(nya)?\b/i);
    cek('LEVEL', /\b(level|xp)(nya)?\b/i);
    cek('LEADERBOARD', /\b(leaderboard|peringkat member|papan peringkat)(nya)?\b/i);
    cek('KUIS', /\b(kuis|tebak-tebakan)(nya)?\b/i);
    cek('KLASEMEN', /\b(klasemen|peringkat|posisi tim|tabel liga|f1|formula)(nya)?\b/i);
    cek('KURS', /\b(kurs|dollar|dolar|usd|mata uang|rupiah)(nya)?\b/i);
    cek('JADWAL_BOLA', /\b(jadwal|pertandingan|skor)\b.*\b(bola|liga|premier|mu|arsenal|liverpool|chelsea|city)\b|\b(bola|liga inggris)\b.*\b(jadwal|main|pertandingan)(nya)?\b/i);
    cek('PERCANTIK', /\b(percantik|perindah|makeover|restyle|cantikkan)(nya)?\b/i);
    cek('PURGE', /\b(purge|bersihkan|hapus)\b.*\b\d+\b|\b\d+\b.*\b(pesan|chat)(nya)?\b/i);
    cek('ANTI_SPAM', /anti.?spam/i);
    cek('STIKER', /\b(stiker|sticker)(nya)?\b/i);
    cek('SETUP', /\b(setup|setupin|bangun|sesuaikan|rapikan|restyle|perbagus|perbaiki|rombak)\b.*\bserver\b|\bserver\b.*\b(setup|sesuaikan|tema)(nya)?\b|\b(terapin|terapkan|eksekusi)\b/i);
    cek('AKSI_SERVER', /\b(channel|kategori|role|kick|ban|timeout|mute|nickname|emoji|voice|vc|purge|slowmode|kunci|umumkan|pengumuman|broadcast)(nya)?\b/i);
    cek('GAMBAR', /\b(gambar|lukis|foto|logo|video|background)(nya)?\b/i);
    cek('VIDEO_LIRIK', /\bvideo lirik\b/i);
    cek('CARI_GAMBAR', /\b(cari|carikan|search|tampilkan|lihat)\b.*\b(gambar|foto)\b|\b(gambar|foto)\b.*\b(cari|search)\b/i);
    cek('BERITA', /\b(berita|terbaru|terkini|viral|fakta terbaru|cari tahu|cari tau|harga emas|harga bitcoin|browsing|googling|cari di (google|internet|web)|search di (google|internet|web))(nya)?\b/i);
    cek('ADMIN_MEMBER', /\b(admin|member|anggota|owner|pemilik)(nya)?\b/i);
    return s;
}

// Perintah setup + lanjutan eksekusi (1 Jan 2027). Regresi nyata:
// "perbagus server tema komunitas streamer + gaming" -> gambaran,
// lalu "buat full fiturnya sekarang" / "oke terapin ke server ini"
// dirutekan NGOBROL (tanpa sinyal fitur), prompt tanpa mantra setup,
// bot cuma memberi rencana copy-paste dan mengaku tidak bisa
// eksekusi. Perintah lanjutan sesudah gambaran setup WAJIB SETUP
// supaya mantra [SESUAIKAN_SERVER] benar-benar dieksekusi.
function deteksiEksekusiSetup(teks, konteks = {}) {
    const t = String(teks || '').trim();
    if (!t || NEGASI.test(t)) return false;
    // Minta gambaran/rencana dulu = memang belum eksekusi.
    if (/\b(gambaran|contohnya|rencananya|usul|usulan|ide dulu|jangan eksekusi|belum eksekusi)\b/i.test(t)
        && !/\b(sekarang|terapin|terapkan|eksekusi sekarang|gas)\b/i.test(t)) return false;
    // Langsung: setup/perbagus server (tema apa pun).
    if (/\b(setup|setupin|bangun|sesuaikan|rapikan|restyle|perbagus|perbaiki|rombak|upgrade)\b.*\bserver\b/i.test(t)
        || /\bserver\b.*\b(setup|sesuaikan)(nya)?\b/i.test(t)) return true;
    if (/^(setup|setupin)\s*(in\s*)?(sekarang|dong|aja|ya)?[.!]*$/i.test(t)) return true;
    // Lanjutan eksekusi: frasa perintahnya pendek, maknanya dari
    // konteks gambaran setup sebelumnya di channel yang sama.
    const frasaEksekusi = /^(oke|ok|ya|yoi|siap)?\s*(gas|gass|lanjut|lanjutkan|langsung|terapin|terapkan|eksekusi|jalankan|setup|setupin|buat|bikin)\b/i.test(t)
        && /\b(sekarang|dong|aja|ya|ke server|full|fiturnya|semuanya|itu|ini|setup)\b/i.test(t);
    if (!frasaEksekusi) return false;
    if (/\bsetup(in)?\b/i.test(t)) return true;
    const ks = String(konteks.konteksSingkat || '');
    return /(setup|sesuaikan|perbagus|rapikan|restyle)/i.test(ks)
        || /gambaran[^\n]*(server|tema|streamer|gaming)/i.test(ks)
        || /tema[^\n]*(streamer|gaming|komunitas)/i.test(ks);
}

// Jalur cepat: pola yang bentuknya perintah/pertanyaan eksplisit.
// Mengembalikan { intent, params, sumber:'cepat' } atau null.
function ruteCepat(teks, konteks = {}) {
    const t = String(teks || '').trim();
    if (!t) return { intent: 'NGOBROL', params: {}, sumber: 'cepat' };
    if (TENTANG_FITUR.test(t)) return { intent: 'NGOBROL', params: {}, sumber: 'cepat' };
    if (deteksiEksekusiSetup(t, konteks)) return { intent: 'SETUP', params: {}, sumber: 'cepat' };
    // Eksekusi umum (1 Jan 2027): "eksekusi sekarang/gas/terapin/
    // jalankan" sesudah rencana aksi server = perintah eksekusi,
    // bukan obrolan. Rencana boleh, disuruh eksekusi ya eksekusi.
    if (!NEGASI.test(t)
        && /^(oke|ok|ya|yoi|siap)?\s*(gas|gass|lanjut|lanjutkan|langsung|terapin|terapkan|eksekusi|jalankan|lakukan|buat|bikin)\b/i.test(t)
        && /\b(sekarang|dong|aja|ya|itu|ini|semuanya)\b/i.test(t)
        && /(channel|kategori|role|server|pengumuman|emoji|voice|pesan|permission|setup|gambaran|rencana)/i.test(String(konteks.konteksSingkat || '')))
        return { intent: 'AKSI_SERVER', params: {}, sumber: 'cepat' };
    // Minta gambaran/rencana setup dulu: jawab rencana, jangan eksekusi.
    if (/\b(gambaran|contohnya|rencananya|usulan)\b/i.test(t) && /\b(setup|server)\b/i.test(t))
        return { intent: 'NGOBROL', params: {}, sumber: 'cepat' };
    // Pesan lanjutan ("yang tadi gimana?", "terus?") maknanya ada di
    // konteks obrolan: jawab sebagai obrolan dengan konteks, jangan
    // ditembak fitur dari kata nyantol.
    if (deteksiLanjutan(t) && !/^(countdown|purge|percantik|setup|search|cari lagu)(nya)?\b/i.test(t))
        return { intent: 'NGOBROL', params: {}, sumber: 'cepat' };
    // Kata rujukan (itu/tadi/-nya) + ada konteks + sinyal fitur:
    // parameternya (kota/liga/lagu) mungkin dari obrolan sebelumnya,
    // biar AI klasifikasi yang membaca dengan konteksnya.
    if (konteks.konteksSingkat && /\b(itu|tadi|tersebut|nya)\b/i.test(t) && sinyalFitur(t).length >= 1
        && !/\b(admin|member|anggota|owner server|profilku|levelku)\b/i.test(t)
        && !/\b(di|ke)\s+(ponorogo|surabaya|jakarta|bandung|semarang|yogyakarta|jogja|malang|medan|makassar|denpasar)\b/i.test(t)
        && t.length < 80)
        return null;
    if (NEGASI.test(t)) return sinyalFitur(t).length <= 2 ? { intent: 'NGOBROL', params: {}, sumber: 'cepat' } : null;
    const ids = konteks.idsDisebut || [];

    // Konfirmasi destruktif & perintah destruktif eksplisit: biarkan
    // handler khususnya (sudah multi-kata + konfirmasi), tandai AKSI.
    if (/^(saya|aku|gw|gue) konfirmasi$/i.test(t)) return { intent: 'AKSI_SERVER', params: {}, sumber: 'cepat' };

    let m;
    if (/^(countdown|hitung mundur)\b/i.test(t) || /^tahun baru\b/i.test(t) || /\bcountdown(nya)?\b/i.test(t) && t.length < 60)
        return { intent: 'COUNTDOWN', params: {}, sumber: 'cepat' };

    const mintaVideoLirik = deteksiVideoLirik(t);
    if (mintaVideoLirik) return { intent: 'VIDEO_LIRIK', params: { gaya: mintaVideoLirik.gaya }, sumber: 'cepat' };

    // Cari gambar eksplisit ("cari gambar kucing", "gambar pemandangan")
    // adalah pencarian gambar, BUKAN buat gambar AI dan bukan browsing
    // teks. Cek sebelum browsing/lagu/gambar-AI.
    const kueriGambar = deteksiCariGambar(t);
    if (kueriGambar) return { intent: 'CARI_GAMBAR', params: { kueri: kueriGambar }, sumber: 'cepat' };

    // Browsing eksplisit ("cari di google X", "browsing X") adalah
    // perintah jelajah web walau X menyebut lagu; cek sebelum lagu.
    const browsingEksplisit = t.match(/\b(?:coba\s+)?(?:browsing|googling|search|cari(?:kan|in)?)\s+(?:di\s+|ke\s+|pakai\s+|lewat\s+)?(?:google|internet|web)\b[:\s]*(.+)/i)
        || t.match(/^(?:browsing|googling)\b[:\s]+(.+)/i);
    if (browsingEksplisit && browsingEksplisit[1].trim().length >= 3
        && !/^(yang|gitu|dong|aja|dulu|kah|nggak|ga)\b/i.test(browsingEksplisit[1].trim()))
        return { intent: 'BERITA', params: { kueri: browsingEksplisit[1].trim() }, sumber: 'cepat' };

    const kueriLagu = deteksiPermintaanLagu(t);
    if (kueriLagu && !/^(ini|itu|yang|nya)\b/i.test(kueriLagu)) return { intent: 'LAGU', params: { kueri: kueriLagu }, sumber: 'cepat' };

    if (/^(info\s+)?gempa(nya)?\b/i.test(t) || /\bgempa(nya)?\b.*\b(tadi|terbaru|terkini|hari ini|di|mana|berapa|kapan)\b/i.test(t) || /\b(info|kabar|ada)\b.*\bgempa(nya)?\b/i.test(t)) {
        const g = deteksiPermintaanGempa(t);
        if (g) return { intent: 'GEMPA', params: { lokasi: g.lokasi }, sumber: 'cepat' };
    }
    if (deteksiPeringatanDini(t) && /^(peringatan dini|waspada cuaca|cuaca ekstrem|info peringatan)/i.test(t))
        return { intent: 'PERINGATAN', params: {}, sumber: 'cepat' };
    if (!/\b(kemarin|dulu|tadi malam)\b/i.test(t) && (/^(info\s+)?cuaca(nya)?\b/i.test(t) || /\bcuaca(nya)?\b.*\b(di|hari ini|besok|sekarang|gimana|bagaimana)\b/i.test(t) || /^(hujan|panas|mendung)\s+(nggak|ga|tidak|kah)\b/i.test(t) || /\bprakiraan cuaca(nya)?\b/i.test(t))) {
        const c = deteksiPermintaanCuaca(t);
        if (c) return { intent: 'CUACA', params: { kota: c.kota }, sumber: 'cepat' };
    }

    if (/^(profilku|profil saya|profil aku|profileku)\b/i.test(t)) return { intent: 'PROFIL', params: { sendiri: true }, sumber: 'cepat' };
    const profil = deteksiPermintaanProfil(t, ids);
    if (profil && /^(profil|profile|siapa|info)\b/i.test(t)) return { intent: 'PROFIL', params: profil, sumber: 'cepat' };
    if (/^(info|profil) server\b/i.test(t)) return { intent: 'INFO_SERVER', params: {}, sumber: 'cepat' };

    if (/^(levelku|level ku|xpku)\b/i.test(t) || /\b(berapa level|level berapa|levelku berapa)\b/i.test(t))
        return { intent: 'LEVEL', params: {}, sumber: 'cepat' };
    if (/^(leaderboard|papan peringkat|peringkat member)\b/i.test(t) || /\b(leaderboard|papan peringkat)\b.*\b(siapa|mana|dong|lihat|tampilkan)\b/i.test(t))
        return { intent: 'LEADERBOARD', params: {}, sumber: 'cepat' };
    if (/^kuis(nya)?\b/i.test(t) || /\b(minta|main|buat|bikin|kasih)\b.*\bkuis(nya)?\b/i.test(t))
        return { intent: 'KUIS', params: {}, sumber: 'cepat' };

    if (/\bklasemen(nya)?\b/i.test(t) && /\b(f1|formula)\b/i.test(t)) return { intent: 'KLASEMEN_F1', params: {}, sumber: 'cepat' };
    m = t.match(/\bklasemen(?:nya)?\b.*\b(inggris|spanyol|italia|jerman|prancis|indonesia)\b/i)
        || t.match(/\b(inggris|spanyol|italia|jerman|prancis|indonesia)\b.*\bklasemen(?:nya)?\b/i);
    if (m) return { intent: 'KLASEMEN_BOLA', params: { liga: m[1].toLowerCase() }, sumber: 'cepat' };
    if (/^(kurs|harga dollar|harga dolar)\b/i.test(t) || /\b(kurs|dollar|dolar)\b.*\b(berapa|sekarang|hari ini)\b/i.test(t) || /\bberapa\b.*\b(kurs|dollar|dolar)\b/i.test(t))
        return { intent: 'KURS', params: {}, sumber: 'cepat' };
    if (/\b(jadwal|hasil)\b.*\b(bola|liga|pertandingan)\b/i.test(t) || /\bpertandingan\b.*\b(hari ini|besok|nanti)\b/i.test(t))
        return { intent: 'JADWAL_BOLA', params: {}, sumber: 'cepat' };

    if (/\b(siapa|daftar|list|sebut)\b.*\badmin/i.test(t) || /\badmin\b.*\b(siapa|aja|nya)\b/i.test(t))
        return { intent: 'DAFTAR_ADMIN', params: {}, sumber: 'cepat' };
    if (/\b(sebut\w*|daftar|list|siapa)\b.*\b(member|anggota)/i.test(t) || /\bsemua (member|anggota)/i.test(t))
        return { intent: 'DAFTAR_MEMBER', params: {}, sumber: 'cepat' };
    if (/\b(siapa owner|owner server ini siapa|siapa pemilik server|pemilik server ini siapa)\b/i.test(t))
        return { intent: 'OWNER_SERVER', params: {}, sumber: 'cepat' };
    if (/\b(nama (kamu|lu|lo|mu)|namalu|namamu|siapa nama)\b/i.test(t) && t.length < 40)
        return { intent: 'NAMA_BOT', params: {}, sumber: 'cepat' };
    if (/\b(server mana|masuk server|daftar server|list server|server apa saja)\b/i.test(t))
        return { intent: 'DAFTAR_SERVER', params: {}, sumber: 'cepat' };

    if (/^(percantik|perindah|makeover|restyle|cantikkan)\b/i.test(t) || /\b(percantik|perindah)\b.*\b(channel|server)\b/i.test(t))
        return { intent: 'PERCANTIK', params: {}, sumber: 'cepat' };
    if (/^(purge|bersihkan|hapus)\s+\d+\s*(pesan|chat)?$/i.test(t))
        return { intent: 'PURGE', params: {}, sumber: 'cepat' };
    if (/^anti.?spam\b/i.test(t) || /\banti.?spam\b.*\b(on|off|aktif|mati|nyala|nonaktif)\b/i.test(t))
        return { intent: 'ANTI_SPAM', params: {}, sumber: 'cepat' };
    if (konteks.adaLampiran && /\b(stiker|sticker)\b/i.test(t) && /\b(buat|bikin|jadikan|jadi)\b/i.test(t))
        return { intent: 'STIKER', params: {}, sumber: 'cepat' };

    if (/\b(setup|bangun|sesuaikan|rapikan)\b.*\bserver\b/i.test(t) && /\b(tolong|setup|bangun|sesuaikan|rapikan|buatkan|bikinkan)\b/i.test(t))
        return { intent: 'SETUP', params: {}, sumber: 'cepat' };

    // Screenshot/pantau/klik: URL penuh ATAU domain telanjang (youtube.com).
    // Regresi 1 Jan 2027: "ss web youtube.com" jatuh ke NGOBROL lalu AI
    // malah kirim lagu, karena domain tanpa https:// tidak dikenali.
    if (/(https?:\/\/|\b[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}(\/\S*)?)/i.test(t) && /\b(ss|screenshot|pantau|monitor|klik|foto web)\b/i.test(t))
        return { intent: 'AKSI_SERVER', params: {}, sumber: 'cepat' };
    if (/\b(buat|bikin|buatkan|bikinkan|gambar|lukis)\b.*\b(gambar|logo|ilustrasi|wallpaper)\b/i.test(t) || /^buatkan logo\b/i.test(t))
        return { intent: 'GAMBAR', params: {}, sumber: 'cepat' };
    if (/^(ingatkan|pengingat|alarm)\b/i.test(t))
        return { intent: 'AKSI_SERVER', params: {}, sumber: 'cepat' };

    // Pembuat/pencipta aplikasi LAIN (bukan bot ini): wajib cari web,
    // jangan nebak/jangan rahasia (perintah owner 1 Jan 2027).
    m = t.match(/\b(?:pembuat|pencipta|developer|pengembang)\s+(?:dari\s+)?([a-z0-9][a-z0-9 ._-]{0,40}?)(?:nya)?\s*(?:siapa|\?|$)/i)
        || t.match(/\bsiapa\s+(?:pembuat|pencipta|developer|pengembang)\s+(?:dari\s+)?([a-z0-9][a-z0-9 ._-]{0,40}?)(?:nya)?\s*(?:\?|$)/i);
    if (m && !/^(lu|lo|kamu|mu|huezaai|bot|server|guild)\b/i.test(m[1].trim()))
        return { intent: 'BERITA', params: { kueri: m[1].trim() + ' app developer creator github' }, sumber: 'cepat' };

    // Berita eksplisit tanpa sinyal fitur lain.
    const sinyal = sinyalFitur(t);
    if (sinyal.length === 1 && sinyal[0] === 'BERITA')
        return { intent: 'BERITA', params: {}, sumber: 'cepat' };
    // Tanpa sinyal fitur: ngobrol, hemat kuota.
    if (sinyal.length === 0)
        return { intent: 'NGOBROL', params: {}, sumber: 'cepat' };
    return null; // ambigu -> klasifikasi AI
}

// Prompt klasifikasi ringkas. Output JSON satu baris.
function promptKlasifikasi(teks, konteks = {}) {
    return `Klasifikasikan maksud pesan Discord ke HuezaAI. Balas HANYA JSON satu baris: {"intent":"...","kueri":"","kota":"","liga":"","yakin":0.0}
Intent: LAGU (minta dicarikan/ditampilkan lagu), CUACA (tanya cuaca/prakiraan kota), GEMPA (tanya info gempa), PERINGATAN (peringatan dini cuaca), COUNTDOWN (hitung mundur ke waktu/tanggal/tahun baru/puasa), PROFIL (minta kartu profil orang/pengirim), INFO_SERVER, LEVEL (tanya level/XP), LEADERBOARD, KUIS, KLASEMEN_BOLA, KLASEMEN_F1, KURS, JADWAL_BOLA, DAFTAR_ADMIN, DAFTAR_MEMBER, OWNER_SERVER (HANYA tanya eksplisit siapa owner server/guild ini; pertanyaan owner/pencipta BOT seperti 'gua owner lu kan' BUKAN ini, itu NGOBROL), NAMA_BOT, DAFTAR_SERVER, PERCANTIK (rename channel jadi gaya modern), PURGE (hapus N pesan), ANTI_SPAM, STIKER, SETUP (setup/sesuaikan/perbagus struktur server, termasuk lanjutan eksekusi sesudah gambaran setup seperti 'terapin ke server ini', 'buat full fiturnya sekarang', 'eksekusi sekarang' bila konteksnya setup server), AKSI_SERVER (perintah manajemen server lain: buat/hapus/rename channel/role, kick/ban/timeout, kirim pesan, emoji, voice, profil bot, pengingat, file, video, suara, pantau web, screenshot), CARI_GAMBAR (minta dicarikan/ditampilkan gambar/foto yang sudah ada di internet, mis. "cari gambar kucing"; isi kueri dengan kata kunci gambarnya), GAMBAR (minta dibuatkan/digambarkan gambar/logo baru oleh AI), VIDEO_LIRIK (minta dibuatkan video lirik/teks bergaya karaoke/neon/minimalis/retro), BERITA (minta browsing/search internet, tanya berita/fakta/data terkini atau spesifik yang butuh sumber web; isi kueri dengan kata kunci pencariannya), NGOBROL (obrolan biasa, curhat, bercanda, pertanyaan umum, omongan lewat yang menyebut kata fitur tapi bukan perintah, negasi/batal).
Aturan: menyebut kata fitur saja BUKAN perintah ("lagu ini enak", "cuaca kemarin jelek", "dollar naik terus" = NGOBROL). "jangan/batal ..." = NGOBROL kecuali jelas perintah lain. Isi kueri untuk LAGU (judul+artis), CARI_GAMBAR (kata kunci gambar), dan BERITA (kata kunci browsing), kota untuk CUACA/GEMPA, liga untuk KLASEMEN_BOLA (inggris/spanyol/italia/jerman/prancis/indonesia).${konteks.adaLampiran ? ' Pesan ini ada lampiran gambar/file.' : ''}${konteks.adaMention ? ' Pesan ini me-mention orang.' : ''}${konteks.konteksSingkat ? `
KONTEKS OBROLAN SEBELUMNYA di channel ini (pakai untuk merujuk "yang tadi/itu/dia/-nya" dan mengisi parameter kota/liga/lagu yang disebut sebelumnya; pesan lanjutan yang cuma menanggapi obrolan = NGOBROL):
${konteks.konteksSingkat}` : ''}
Pesan: "${String(teks || '').replace(/"/g, "'").slice(0, 300)}"`;
}

function parseKlasifikasi(teksAI) {
    const s = String(teksAI || '');
    const m = s.match(/\{[\s\S]*\}/);
    if (!m) return null;
    try {
        const j = JSON.parse(m[0]);
        const intent = String(j.intent || '').toUpperCase().trim();
        if (!INTENT.includes(intent)) return null;
        const params = {};
        if (j.kueri) params.kueri = String(j.kueri).slice(0, 120);
        if (j.kota) params.kota = String(j.kota).toLowerCase().slice(0, 60);
        if (j.liga) params.liga = String(j.liga).toLowerCase().slice(0, 30);
        const yakin = Number(j.yakin);
        return { intent, params, yakin: Number.isFinite(yakin) ? yakin : 0.5, sumber: 'ai' };
    } catch (_) { return null; }
}

// Cache hasil klasifikasi pesan identik: hemat kuota + konsisten.
const cache = new Map();
const CACHE_MAKS = 200, CACHE_TTL = 10 * 60 * 1000;
function kunciCache(teks, konteks = {}) {
    // Konteks ikut jadi kunci: "cuacanya gimana" di obrolan Surabaya
    // dan di obrolan Jakarta tidak boleh berbagi hasil cache.
    let hash = 0;
    const ks = String(konteks.konteksSingkat || '');
    for (let i = 0; i < ks.length; i++) hash = ((hash << 5) - hash + ks.charCodeAt(i)) | 0;
    return String(teks || '').toLowerCase().trim() + '|' + (konteks.adaLampiran ? 'L' : '') + (konteks.adaMention ? 'M' : '') + '|' + hash;
}

// tanyaAI: async (prompt) => teks jawaban model ringan.
// Cadangan bila AI gagal: rute kata kunci lama yang paling spesifik,
// atau NGOBROL (jangan pernah menembak fitur destruktif dari cadangan).
async function tentukanRute(teks, konteks, tanyaAI) {
    const cepat = ruteCepat(teks, konteks);
    if (cepat) return cepat;
    const kunci = kunciCache(teks, konteks);
    const tersimpan = cache.get(kunci);
    if (tersimpan && Date.now() - tersimpan.waktu < CACHE_TTL) return { ...tersimpan.rute, sumber: 'cache' };
    try {
        const jawaban = await Promise.race([
            tanyaAI(promptKlasifikasi(teks, konteks)),
            new Promise((_, tolak) => setTimeout(() => tolak(new Error('timeout klasifikasi')), konteks.timeoutMs || 4000)),
        ]);
        const rute = parseKlasifikasi(jawaban);
        if (rute) {
            // Yakin rendah untuk fitur ber-efek: turunkan ke ngobrol,
            // kecuali intent informasional yang aman.
            const aman = ['CUACA', 'GEMPA', 'PERINGATAN', 'LAGU', 'COUNTDOWN', 'CARI_GAMBAR', 'BERITA', 'NGOBROL', 'NAMA_BOT'];
            if (rute.yakin < 0.45 && !aman.includes(rute.intent)) rute.intent = 'NGOBROL';
            if (cache.size >= CACHE_MAKS) cache.delete(cache.keys().next().value);
            cache.set(kunci, { rute, waktu: Date.now() });
            return rute;
        }
    } catch (e) { console.log('Klasifikasi maksud gagal, pakai cadangan:', e.message); }
    // Cadangan: sinyal tunggal yang informasional saja.
    const sinyal = sinyalFitur(String(teks || ''));
    const peta = { BERITA: 'BERITA' }; // ambigu + AI gagal = ngobrol, jangan tebak fitur
    if (sinyal.length === 1 && peta[sinyal[0]]) return { intent: peta[sinyal[0]], params: {}, sumber: 'cadangan' };
    return { intent: 'NGOBROL', params: {}, sumber: 'cadangan' };
}

module.exports = { INTENT, sinyalFitur, ruteCepat, promptKlasifikasi, parseKlasifikasi, tentukanRute, deteksiEksekusiSetup };
