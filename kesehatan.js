// Kesehatan HuezaAI (1 Jan 2027): metrik ringan in-memory + file status
// untuk panel privat. Tidak menyimpan isi pesan, user ID, atau secret —
// hanya model, latensi, ukuran prompt, dan pesan error terakhir (dipotong).
const fs = require('fs');
const path = require('path');

const MAKS_SAMPEL = 100;
const sampel = []; // {waktu, model, ms, promptChars, ok}
let errorTerakhir = null; // {waktu, konteks, pesan}
let mulaiPada = Date.now();
let totalJawaban = 0;
let totalError = 0;
let timerTulis = null;
const berkas = path.join(__dirname, 'panel-web', 'health.json');

function ringkasPesanError(e) {
    let teks = String((e && e.message) || e || 'error tidak dikenal');
    // Buang kemungkinan secret/URL ber-token dari pesan error.
    teks = teks.replace(/https?:\/\/\S+/g, '[url]')
        .replace(/\b[A-Za-z0-9_-]{24,}\b/g, '[disaring]')
        .replace(/\s+/g, ' ').slice(0, 200);
    return teks;
}

function persentil(daftar, p) {
    if (!daftar.length) return null;
    const urut = [...daftar].sort((a, b) => a - b);
    return urut[Math.min(urut.length - 1, Math.floor(p * urut.length))];
}

function status() {
    const ok = sampel.filter(s => s.ok);
    const latensi = ok.map(s => s.ms);
    const perModel = {};
    for (const s of sampel) {
        perModel[s.model] = perModel[s.model] || { jumlah: 0, gagal: 0, totalMs: 0 };
        perModel[s.model].jumlah++;
        if (s.ok) perModel[s.model].totalMs += s.ms; else perModel[s.model].gagal++;
    }
    for (const m of Object.values(perModel)) {
        const berhasil = m.jumlah - m.gagal;
        m.rataMs = berhasil ? Math.round(m.totalMs / berhasil) : null;
        delete m.totalMs;
    }
    const terakhir = sampel[sampel.length - 1] || null;
    return {
        diperbarui: new Date().toISOString(),
        jalanSejak: new Date(mulaiPada).toISOString(),
        uptimeDetik: Math.round((Date.now() - mulaiPada) / 1000),
        totalJawaban, totalError,
        modelTerakhir: terakhir ? terakhir.model : null,
        latensiTerakhirMs: terakhir && terakhir.ok ? terakhir.ms : null,
        latensiMedianMs: persentil(latensi, 0.5),
        latensiP90Ms: persentil(latensi, 0.9),
        promptMedianChars: persentil(ok.map(s => s.promptChars).filter(Boolean), 0.5),
        perModel,
        errorTerakhir,
        memoriRssMb: Math.round(process.memoryUsage().rss / 104857.6) / 10,
    };
}

function jadwalkanTulis() {
    if (timerTulis) return;
    timerTulis = setTimeout(() => {
        timerTulis = null;
        try {
            fs.mkdirSync(path.dirname(berkas), { recursive: true });
            const tmp = berkas + '.tmp';
            fs.writeFileSync(tmp, JSON.stringify(status(), null, 2));
            fs.renameSync(tmp, berkas);
        } catch (_) { /* panel status opsional, jangan ganggu bot */ }
    }, 1000);
    if (timerTulis.unref) timerTulis.unref();
}

function catatJawaban({ model, ms, promptChars }) {
    totalJawaban++;
    sampel.push({ waktu: Date.now(), model: String(model || '?'), ms: Math.round(ms), promptChars: promptChars || 0, ok: true });
    if (sampel.length > MAKS_SAMPEL) sampel.splice(0, sampel.length - MAKS_SAMPEL);
    jadwalkanTulis();
}

function catatError(konteks, e) {
    totalError++;
    errorTerakhir = { waktu: new Date().toISOString(), konteks: String(konteks || 'umum'), pesan: ringkasPesanError(e) };
    jadwalkanTulis();
}

function tandaiMulai() { mulaiPada = Date.now(); jadwalkanTulis(); }

module.exports = { catatJawaban, catatError, status, tandaiMulai, ringkasPesanError };
