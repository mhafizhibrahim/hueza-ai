// Jawaban mengalir/progresif (1 Jan 2027, permintaan Hapis opsi 4:
// teks muncul bertahap kayak ChatGPT ngetik). Modul ini murni logika
// teks supaya bisa dites tanpa Discord/provider:
//
// - saringParsial: teks yang SEDANG di-stream dari provider belum
//   melewati pembuangan mantra di index.js, jadi potong di mantra
//   pertama (termasuk yang belum lengkap) dan blok <think> yang belum
//   tertutup. Teks mantra tidak boleh bocor tampil walau sesaat.
// - potongDiBatas: potong teks di batas kalimat/kata terdekat.
// - rencanaLangkah: langkah-langkah tampilan untuk jawaban final yang
//   providernya tidak streaming (Gemini fallback) — simulasi progresif
//   singkat, bukan ngetik per karakter yang memperlambat total.
// - layakProgresif: jawaban pendek dikirim sekali saja (anti kedip),
//   jawaban ber-lampiran/embed khusus tidak diubah perilakunya.

// Mantra aksi/blok yang tidak boleh tampil: [CREATE_CHANNEL:...],
// [CARI:...], [FILE:...], [SETUP_SERVER], [TAMPILKAN_ICON], dst.
// Pola: kurung siku + huruf kapital/underscore minimal 3 (link markdown
// dan sitasi [1] tidak kena karena bukan kapital beruntun).
const POLA_MANTRA = /\[[A-Z][A-Z0-9_]{2,}(?::|\]|\|)/;

function saringParsial(teksMentah) {
    let t = String(teksMentah || '');
    // Blok think yang sudah tertutup dibuang; yang belum tertutup
    // dipotong dari awal bloknya (isi penalaran tidak ditampilkan).
    t = t.replace(/<think>[\s\S]*?<\/think>/gi, '');
    const thinkTerbuka = t.search(/<think>/i);
    if (thinkTerbuka >= 0) t = t.slice(0, thinkTerbuka);
    const mantra = t.search(POLA_MANTRA);
    if (mantra >= 0) t = t.slice(0, mantra);
    // Mantra yang baru terkirim sebagian di ujung, mis. "... [CREA"
    // atau "... [CREATE_CHAN" — tahan dari kurung sikunya.
    const kurungTerakhir = t.lastIndexOf('[');
    if (kurungTerakhir >= 0 && !t.slice(kurungTerakhir).includes(']')) {
        const ekor = t.slice(kurungTerakhir + 1);
        if (/^[A-Z][A-Z0-9_]*$/.test(ekor)) t = t.slice(0, kurungTerakhir);
    }
    return t;
}

// Potong di batas terdekat <= maks: akhir kalimat/paragraf dulu,
// lalu spasi. Tidak pernah memotong di tengah kata kecuali satu kata
// itu sendiri lebih panjang dari maks.
function potongDiBatas(teks, maks) {
    const t = String(teks || '');
    if (t.length <= maks) return t;
    const jendela = t.slice(0, maks);
    const batasKalimat = Math.max(
        jendela.lastIndexOf('\n'),
        jendela.lastIndexOf('. '),
        jendela.lastIndexOf('! '),
        jendela.lastIndexOf('? '),
    );
    if (batasKalimat >= maks * 0.5) return jendela.slice(0, batasKalimat + 1).trimEnd();
    const spasi = jendela.lastIndexOf(' ');
    if (spasi >= maks * 0.5) return jendela.slice(0, spasi).trimEnd();
    return jendela;
}

// Langkah tampilan simulasi untuk teks final: 2-3 potongan yang
// tumbuh, TANPA teks final (final dikirim/edit terpisah persis utuh).
// Target tiap langkah ~1/3, 2/3 dari panjang, dipotong di batas kata.
function rencanaLangkah(teks) {
    const t = String(teks || '');
    if (t.length < 200) return [];
    const langkah = [];
    for (const fraksi of [1 / 3, 2 / 3]) {
        const potongan = potongDiBatas(t, Math.floor(t.length * fraksi));
        if (potongan && potongan.length < t.length
            && (!langkah.length || potongan.length > langkah[langkah.length - 1].length + 40)) {
            langkah.push(potongan);
        }
    }
    return langkah;
}

// Progresif hanya untuk jawaban teks polos yang cukup panjang.
// Lampiran/embed khusus (gambar ikon server) = kirim sekali seperti
// sebelumnya, perilakunya tidak diubah.
function layakProgresif(teks, opsi = {}) {
    const t = String(teks || '');
    if (opsi.adaLampiran || opsi.adaGambarEmbed) return false;
    return t.length >= 200 && t.length <= 4096;
}

// Jawaban yang tetap terpotong setelah semua usaha lanjutan: buang
// ekor kalimat/butir yang belum selesai supaya pesan final tidak
// berhenti di tengah kalimat. Hanya dipakai saat provider mengaku
// finish_reason=length / stream mati, bukan untuk teks normal.
function rapikanTerpotong(teks) {
    let t = String(teks || '').trimEnd();
    if (!t) return t;
    // Sudah berakhir rapi (tanda baca akhir / pagar kode tertutup).
    if (/[.!?…)"']$/.test(t) || t.endsWith('```')) return t;
    const batas = Math.max(
        t.lastIndexOf('\n'),
        t.lastIndexOf('. '),
        t.lastIndexOf('! '),
        t.lastIndexOf('? '),
    );
    if (batas >= t.length * 0.4) t = t.slice(0, batas + (t[batas] === '\n' ? 0 : 1)).trimEnd();
    // Sisa butir menggantung tanpa penutup bold (mis. "- **Setup &")
    // dibuang; baris utuh yang sudah selesai tidak disentuh.
    const barisTerakhir = t.slice(t.lastIndexOf('\n') + 1);
    if (/^[-*•]\s/.test(barisTerakhir) && (barisTerakhir.match(/\*\*/g) || []).length % 2 === 1) {
        t = t.slice(0, t.lastIndexOf('\n')).trimEnd();
    }
    return t;
}

// Tampilan parsial: tutup pagar kode yang belum tertutup supaya
// markdown tidak rusak selama mengalir, tambah kursor mengetik.
function tampilanParsial(teks) {
    let t = String(teks || '').trimEnd();
    const pagar = (t.match(/```/g) || []).length;
    if (pagar % 2 === 1) t += '\n```';
    return t + ' ▍';
}

module.exports = { saringParsial, potongDiBatas, rencanaLangkah, layakProgresif, tampilanParsial, rapikanTerpotong, POLA_MANTRA };
