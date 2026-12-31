// HuezaAI dev (31 Des 2026): ingatan tugas bertahap HuezaAI per channel.
// Menyimpan perintah bertahap + tahap terakhir yang selesai, supaya
// "lanjut" nyambung walau bot restart.
const fs = require('fs');
const path = require('path');
const FILE = path.join(__dirname, 'tugas-bertahap.json');
function muat() { try { return JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch { return {}; } }
function simpan(d) { try { fs.writeFileSync(FILE, JSON.stringify(d, null, 2)); } catch {} }
module.exports = {
    catatPerintah(channelId, userId, teks) {
        if (!/tahap|step|langkah/i.test(teks)) return;
        const d = muat();
        d[channelId] = { userId, perintah: teks.slice(0, 2000), tahapSelesai: 0, waktu: Date.now() };
        simpan(d);
    },
    tandaiSelesai(channelId, tahap) {
        const d = muat();
        if (d[channelId] && tahap > d[channelId].tahapSelesai) { d[channelId].tahapSelesai = tahap; d[channelId].waktu = Date.now(); simpan(d); }
    },
    teksUntukPrompt(channelId) {
        const d = muat();
        const t = d[channelId];
        if (!t || Date.now() - t.waktu > 7 * 24 * 3600 * 1000) return '';
        return `\n\n--- TUGAS BERTAHAP YANG SEDANG BERJALAN DI CHANNEL INI ---\nPerintah aslinya: ${t.perintah}\nTahap yang sudah selesai: ${t.tahapSelesai}. Kalau pengguna bilang "lanjut", kerjakan tahap berikutnya (${t.tahapSelesai + 1}) dari perintah itu. Kerjakan SATU tahap saja per jawaban, lalu akhiri jawaban dengan baris persis: [TAHAP_SELESAI:${t.tahapSelesai + 1}] dan tanya apakah lanjut ke tahap berikutnya.`;
    },
};
