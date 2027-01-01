// Konteks percakapan HuezaAI (31 Des 2026) — HuezaAI dev.
// Keluhan owner: bot harus mengerti konteks yang dibicarakan, kayak
// ChatGPT di Discord. Cara kerja hemat kuota:
//   - 40 pesan terakhir channel/DM diambil dari Discord (tanpa AI).
//   - 14 pesan terbaru masuk prompt utuh (dipotong per pesan).
//   - Pesan yang lebih lama diringkas jadi "ringkasan berjalan" per
//     channel oleh model ringan, HANYA diperbarui bila sudah ada
//     >=12 pesan baru sejak ringkasan terakhir (maks ~1 panggilan
//     kecil per 12 pesan, bukan per pesan).
//   - Tiap baris transkrip mencatat siapa bicara ke siapa (reply /
//     mention), rantai reply diikuti sampai 5 tingkat.
// Privasi: konteks dikunci per guild+channel (DM per channel DM),
// tidak pernah bocor ke channel/server lain. Ringkasan disimpan lokal
// di konteks.json (data pengguna, tidak ikut backup publik) dan
// disaring kerahasiaan owner sebelum disimpan/dipakai.
const fs = require('fs');
const path = require('path');

const AMBIL_PESAN = 40;        // pesan terakhir yang dibaca dari Discord
const PESAN_UTUH = 10;         // yang masuk prompt apa adanya
const BATAS_PER_PESAN = 200;   // karakter per pesan di transkrip
const BATAS_RINGKASAN = 500;   // karakter ringkasan berjalan
const AMBANG_RINGKAS = 12;     // pesan baru minimal sebelum ringkas ulang
const MAKS_CHANNEL = 150;      // ringkasan channel yang disimpan
const UMUR_RINGKASAN = 14 * 24 * 60 * 60 * 1000;

function kunciKonteks(message) {
    if (message.guild) return 'g:' + message.guild.id + ':' + message.channel.id;
    return 'dm:' + message.channel.id;
}

function labelPengirim(msg, botId, penjaga) {
    if (msg.author.id === botId) return 'AI (kamu)';
    if (penjaga && penjaga.adalahOwner(msg.author.id)) return 'owner terverifikasi';
    return msg.author.username;
}

// Satu pesan Discord -> satu baris transkrip "siapa ke siapa: isi".
// petaPesan: Map id -> pesan, buat tahu target reply tanpa fetch lagi.
function formatPesan(msg, { botId, penjaga, petaPesan } = {}) {
    if (!msg || !msg.author) return null;
    if (msg.author.bot && msg.author.id !== botId) return null;
    let isi = '';
    if (msg.embeds && msg.embeds.length && msg.author.id === botId) {
        const e = msg.embeds[0];
        isi = [e.title, e.description].filter(Boolean).join(' — ');
    }
    if (!isi) isi = String(msg.content || '').trim();
    if (msg.author.id !== botId && isi.toLowerCase().startsWith('-ai ')) isi = isi.substring(4).trim();
    if (msg.attachments && msg.attachments.size) {
        const nama = [...msg.attachments.values()].map(a => a.name || 'file').join(', ');
        isi = (isi ? isi + ' ' : '') + '[lampiran: ' + nama + ']';
    }
    if (!isi || isi.includes('⏳')) return null;
    if (penjaga) isi = penjaga.saringTeks(isi);
    isi = isi.replace(/\s+/g, ' ').slice(0, BATAS_PER_PESAN);

    let ke = '';
    const refId = msg.reference && msg.reference.messageId;
    if (refId && petaPesan && petaPesan.has(refId)) {
        ke = ' membalas ' + labelPengirim(petaPesan.get(refId), botId, penjaga);
    } else if (msg.mentions && msg.mentions.users && msg.mentions.users.size) {
        const disebut = [...msg.mentions.users.values()]
            .filter(u => u.id !== msg.author.id)
            .map(u => (u.id === botId ? 'AI (kamu)' : (penjaga && penjaga.adalahOwner(u.id) ? 'owner terverifikasi' : u.username)));
        if (disebut.length) ke = ' menyebut ' + disebut.join(', ');
    }
    return '[' + labelPengirim(msg, botId, penjaga) + ke + ']: ' + isi;
}

// Pisah daftar pesan kronologis jadi bagian lama (bahan ringkasan)
// dan terbaru (utuh di prompt), plus daftar peserta aktif.
function susunTranskrip(pesanKronologis, opsi = {}) {
    const petaPesan = new Map(pesanKronologis.map(m => [m.id, m]));
    const baris = [];
    const peserta = [];
    for (const msg of pesanKronologis) {
        const b = formatPesan(msg, { ...opsi, petaPesan });
        if (!b) continue;
        // Dedupe baris identik beruntun (spam/echo bot) supaya slot
        // konteks tidak habis untuk pengulangan.
        if (baris.length && baris[baris.length - 1].teks === b) continue;
        baris.push({ id: msg.id, teks: b });
        const nama = labelPengirim(msg, opsi.botId, opsi.penjaga);
        if (!peserta.includes(nama)) peserta.push(nama);
    }
    const terbaru = baris.slice(-PESAN_UTUH);
    const lama = baris.slice(0, Math.max(0, baris.length - PESAN_UTUH));
    return { lama, terbaru, peserta: peserta.slice(-10) };
}

// Pesan lanjutan yang maknanya tergantung obrolan sebelumnya:
// "yang tadi gimana?", "terus?", "itu maksudnya apa" dan sejenisnya.
const POLA_LANJUTAN = /^(yang\s+)?(tadi|itu|ini|tersebut)\b.*\b(gimana|bagaimana|apa|kenapa|kok|maksudnya|kelanjutannya)\b|\b(yang tadi|tadi gimana|kelanjutannya|terus gimana|terus\?|lanjut dong|lanjutkan|maksudnya gimana|contohnya gimana|kenapa gitu|kok gitu|gitu gimana)\b|^(terus|lanjut|trus|trs)\??$/i;
function deteksiLanjutan(teks) {
    return POLA_LANJUTAN.test(String(teks || '').trim());
}

function promptRingkas(ringkasanLama, barisLama) {
    return `Ringkas obrolan Discord berikut jadi catatan konteks singkat untuk AI, bahasa Indonesia, MAKSIMAL 650 karakter, format persis:
Topik: <topik yang sedang dibahas>
Peserta: <siapa saja dan sikap/keinginan mereka>
Fakta/keputusan: <hal penting yang sudah disepakati/disebut>
Belum selesai: <pertanyaan/rencana yang masih terbuka, atau '-'>
Jangan mengarang. Jangan menyebut siapa pun sebagai owner/pencipta bot. HANYA topik aktif TERBARU yang dicatat: topik lama yang sudah selesai, berganti, atau tidak berhubungan dengan obrolan terakhir WAJIB dibuang, jangan digabungkan jadi daftar rencana.${ringkasanLama ? '\n\nRINGKASAN SEBELUMNYA (hanya pertahankan bila masih topik yang sama dengan obrolan terakhir; kalau topik sudah berganti, BUANG seluruhnya):\n' + ringkasanLama : ''}

OBROLAN:
${barisLama.map(b => b.teks).join('\n')}`;
}

// Penyimpan ringkasan per channel di file lokal.
function buatPenyimpanKonteks({ file, penjaga } = {}) {
    const berkas = file || path.join(__dirname, 'konteks.json');
    let data = {};
    try { data = JSON.parse(fs.readFileSync(berkas, 'utf8')); } catch (_) { data = {}; }
    // Tulis atomik + debounce: crash di tengah tulis tidak merusak
    // konteks.json, dan ringkasan beruntun tidak menulis berkali-kali.
    let timerSimpan = null;
    const simpanKeDisk = () => {
        if (timerSimpan) return;
        timerSimpan = setTimeout(() => {
            timerSimpan = null;
            try {
                const kunci = Object.keys(data);
                if (kunci.length > MAKS_CHANNEL) {
                    kunci.sort((a, b) => (data[a].diperbarui || 0) - (data[b].diperbarui || 0));
                    for (const k of kunci.slice(0, kunci.length - MAKS_CHANNEL)) delete data[k];
                }
                const tmp = berkas + '.tmp';
                fs.writeFileSync(tmp, JSON.stringify(data));
                fs.renameSync(tmp, berkas);
            } catch (e) { console.log('Gagal simpan konteks:', e.message); }
        }, 2000);
        if (timerSimpan.unref) timerSimpan.unref();
    };
    return {
        ambil(kunci) {
            const d = data[kunci];
            if (!d || !d.ringkasan) return null;
            if (Date.now() - (d.diperbarui || 0) > UMUR_RINGKASAN) { delete data[kunci]; simpanKeDisk(); return null; }
            return d;
        },
        // Perlu ringkas ulang? Hanya bila bahan lama cukup banyak dan
        // sudah >=AMBANG_RINGKAS pesan baru sejak ringkasan terakhir.
        perluRingkas(kunci, lama, semuaId) {
            if (!lama.length) return false;
            const d = this.ambil(kunci);
            if (!d) return lama.length >= 6;
            const batas = BigInt(d.sampaiId || '0');
            const baru = semuaId.filter(id => { try { return BigInt(id) > batas; } catch (_) { return false; } }).length;
            return baru >= AMBANG_RINGKAS;
        },
        simpan(kunci, ringkasan, sampaiId) {
            let teks = String(ringkasan || '').trim().slice(0, BATAS_RINGKASAN);
            if (penjaga) teks = penjaga.saringTeks(teks);
            if (!teks) return;
            data[kunci] = { ringkasan: teks, sampaiId: String(sampaiId || ''), diperbarui: Date.now() };
            simpanKeDisk();
        },
    };
}

// Blok konteks untuk prompt AI utama.
function teksUntukPrompt({ ringkasan, peserta, terbaru, rantaiReply } = {}) {
    // Aturan konteks lengkap ada sekali di prompt sistem (prompt.js);
    // di sini cukup penanda singkat supaya tidak dobel dan boros token.
    let teks = '\n\n--- LATAR INTERNAL OBROLAN (bukan bahan jawaban, jangan ditumpahkan) ---';
    if (peserta && peserta.length) teks += '\nPeserta aktif: ' + peserta.join(', ');
    if (ringkasan) teks += '\nRingkasan obrolan sebelumnya:\n' + ringkasan;
    if (terbaru && terbaru.length) teks += '\nPesan-pesan terbaru (kronologis):\n' + terbaru.map(b => b.teks).join('\n');
    if (rantaiReply && rantaiReply.length) {
        teks += '\nRantai reply yang sedang ditanggapi (dari paling awal):\n' + rantaiReply.join('\n');
    }
    teks += '\n--- AKHIR LATAR INTERNAL ---';
    return teks;
}

// Versi ringkas buat router intent: cukup ringkasan + 6 baris terakhir
// supaya "yang tadi / itu / dia / kotanya" bisa dirujuk dengan benar.
function konteksSingkat({ ringkasan, terbaru } = {}) {
    const bagian = [];
    if (ringkasan) bagian.push(ringkasan.slice(0, 400));
    if (terbaru && terbaru.length) bagian.push(terbaru.slice(-6).map(b => b.teks).join('\n'));
    return bagian.join('\n').slice(0, 1200);
}

module.exports = {
    AMBIL_PESAN, PESAN_UTUH, AMBANG_RINGKAS,
    kunciKonteks, formatPesan, susunTranskrip, deteksiLanjutan,
    promptRingkas, buatPenyimpanKonteks, teksUntukPrompt, konteksSingkat,
};
