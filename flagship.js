// HuezaAI dev (1 Jan 2027): mode flagship Hueza Ultra. Model biasa =
// Hueza Flash (NVIDIA Nemotron 3 Ultra, thinking mati, cepat);
// flagship = Hueza Ultra (model sama, thinking dinyalakan, jawaban
// lebih dalam, lebih lambat). Jatah 25x per user per hari (reset
// harian Asia/Jakarta), hitungan persisten lokal di flagship.json
// (data user, tidak pernah masuk repo publik). Owner tidak dibatasi
// (pengecekan owner di pemanggil, modul ini tidak tahu siapa owner).
const fs = require('fs');
const path = require('path');

const BATAS_HARIAN = 25;
const BATAS_GLOBAL = 200; // rem global harian non-owner, jaga kuota provider
const NAMA_BIASA = 'Hueza Flash';
const NAMA_FLAGSHIP = 'Hueza Ultra';

// Pemicu natural di awal pesan -ai: "flagship: ...", "mode flagship
// ...", "pakai flagship ...", "jawab flagship ...", juga nama
// resminya "ultra: ..." / "hueza ultra ...". Kata flagship di tengah
// kalimat obrolan (mis. "flagship itu apa") BUKAN pemicu, itu
// pertanyaan biasa. Sisa pesan sesudah pemicu = pertanyaan aslinya.
const POLA_PEMICU = /^(?:(?:mode|pakai|gunakan|jawab(?:kan)?(?:\s+pakai)?|dengan)\s+)?(?:flagship|hueza\s+ultra|ultra)\s*(?:[:,\-]\s*|\s+)([\s\S]+)$/i;
const POLA_SAJA = /^(?:mode\s+)?(?:flagship|hueza\s+ultra|ultra)\s*[?:.!]*$/i;

function deteksiFlagship(pesan) {
    const teks = String(pesan || '').trim();
    if (!teks) return { flagship: false, sisa: teks, hanyaPemicu: false };
    if (POLA_SAJA.test(teks)) return { flagship: true, sisa: '', hanyaPemicu: true };
    const m = teks.match(POLA_PEMICU);
    if (!m) return { flagship: false, sisa: teks, hanyaPemicu: false };
    const sisa = m[1].trim();
    // "flagship itu apa / gimana cara..." = nanya soal modenya, bukan
    // minta jawaban flagship. Biar dijawab mode biasa + bantuan.
    if (/^(itu|ini)\s+(apa|gimana|bagaimana)\b/i.test(sisa) || /^gimana\s+cara\b/i.test(sisa)) {
        return { flagship: false, sisa: teks, hanyaPemicu: false };
    }
    return { flagship: true, sisa, hanyaPemicu: false };
}

function tanggalJakarta(sekarang = new Date()) {
    // YYYY-MM-DD di Asia/Jakarta, tanpa library.
    const bagian = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit', day: '2-digit',
    }).formatToParts(sekarang);
    const ambil = (t) => bagian.find(b => b.type === t).value;
    return `${ambil('year')}-${ambil('month')}-${ambil('day')}`;
}

function buatPenyimpanFlagship(opsi = {}) {
    const file = opsi.file || path.join(__dirname, 'flagship.json');
    const batas = opsi.batas || BATAS_HARIAN;
    let data = { tanggal: '', hitung: {}, global: 0, statistik: { panggilan: 0, sukses: 0, gagal: 0, timeout: 0, totalMs: 0 } };
    try {
        const mentah = JSON.parse(fs.readFileSync(file, 'utf8'));
        if (mentah && typeof mentah === 'object') {
            data = { tanggal: String(mentah.tanggal || ''), hitung: (mentah.hitung && typeof mentah.hitung === 'object') ? mentah.hitung : {}, global: parseInt(mentah.global, 10) || 0, statistik: Object.assign({ panggilan: 0, sukses: 0, gagal: 0, timeout: 0, totalMs: 0 }, mentah.statistik || {}) };
        }
    } catch (_) { /* belum ada file: mulai kosong */ }

    function segarkan(sekarang) {
        const hari = tanggalJakarta(sekarang);
        if (data.tanggal !== hari) {
            data = { tanggal: hari, hitung: {}, global: 0, statistik: data.statistik };
            simpan();
        }
        return hari;
    }
    function simpan() {
        try {
            const tmp = file + '.tmp';
            fs.writeFileSync(tmp, JSON.stringify(data));
            fs.renameSync(tmp, file);
        } catch (e) { console.log('Simpan jatah flagship gagal:', e.message); }
    }
    function terpakai(userId, sekarang = new Date()) {
        segarkan(sekarang);
        return Math.max(0, parseInt(data.hitung[userId], 10) || 0);
    }
    function sisa(userId, sekarang = new Date()) {
        return Math.max(0, batas - terpakai(userId, sekarang));
    }
    // Catat satu pemakaian flagship yang benar-benar terjawab.
    // Mengembalikan sisa sesudah dicatat.
    function catat(userId, sekarang = new Date()) {
        segarkan(sekarang);
        data.hitung[userId] = (parseInt(data.hitung[userId], 10) || 0) + 1;
        data.global = (parseInt(data.global, 10) || 0) + 1;
        simpan();
        return Math.max(0, batas - data.hitung[userId]);
    }
    function globalTerpakai(sekarang = new Date()) { segarkan(sekarang); return data.global; }
    function globalPenuh(sekarang = new Date()) { return globalTerpakai(sekarang) >= BATAS_GLOBAL; }
    // Statistik agregat tanpa isi obrolan: panggilan/sukses/gagal/
    // timeout/latensi. Token tidak dicatat (provider stream tidak
    // mengembalikan usage di jalur ini).
    function catatStatistik({ sukses, timeout, ms } = {}, sekarang = new Date()) {
        segarkan(sekarang);
        data.statistik.panggilan++;
        if (sukses) data.statistik.sukses++; else data.statistik.gagal++;
        if (timeout) data.statistik.timeout++;
        if (ms) data.statistik.totalMs += Math.round(ms);
        simpan();
    }
    function statistik() { return { ...data.statistik, globalHariIni: data.global, batasGlobal: BATAS_GLOBAL }; }
    return { terpakai, sisa, catat, batas, file, globalTerpakai, globalPenuh, catatStatistik, statistik };
}

function teksBantuan(sisaJatah, tanpaBatas) {
    const jatah = tanpaBatas
        ? 'Jatahmu tanpa batas.'
        : `Jatahmu hari ini sisa **${sisaJatah}/${BATAS_HARIAN}**, reset tiap tengah malam WIB.`;
    return `🚀 **${NAMA_FLAGSHIP}** itu mode flagship-ku: mikir lebih dalam sebelum jawab, cocok buat pertanyaan susah. Mode biasa namanya **${NAMA_BIASA}** (cepat).\n` +
        `Cara pakai: \`-ai flagship: pertanyaanmu\` atau \`-ai pakai flagship jelaskan ...\`\n${jatah}`;
}

function teksJatahHabis() {
    return `Jatah ${NAMA_FLAGSHIP} kamu hari ini sudah habis (${BATAS_HARIAN}x), jadi kujawab pakai ${NAMA_BIASA} dulu ya. Jatahnya reset tengah malam WIB.`;
}

module.exports = {
    deteksiFlagship, buatPenyimpanFlagship, tanggalJakarta, BATAS_GLOBAL,
    teksBantuan, teksJatahHabis, BATAS_HARIAN, NAMA_BIASA, NAMA_FLAGSHIP,
};
