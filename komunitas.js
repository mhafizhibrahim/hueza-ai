// Leveling, welcome, kuis HuezaAI.
// Leveling PER SERVER (keputusan owner 1 Jan 2027): XP/level/
// leaderboard dipisah per guild, kunci data "guildId:userId".
// Migrasi data lama: entri yang kuncinya sudah guildId:userId tetap
// apa adanya di servernya. Entri lama tanpa guild (kalau ada) TIDAK
// dihapus dan TIDAK ditebak masuk server mana pun: dibiarkan apa
// adanya di xp.json, tidak dihitung di xpPengguna/leaderboard
// server mana pun. Data saat perubahan ini: semua entri sudah
// berkunci guildId:userId, jadi tidak ada yang perlu dipindah.
const fs = require('fs');
const path = require('path');

function levelDariXP(xp) { return Math.floor(Math.sqrt(Math.max(0, xp || 0) / 100)); }
const KUNCI_PER_SERVER = /^\d+:\d+$/;

function buatKomunitas(opsi = {}) {
    const FILE = opsi.file || path.join(__dirname, 'xp.json');
    // Optimasi 1 Jan 2027: dulu xp.json dibaca+ditulis ulang di SETIAP
    // pesan guild. Sekarang cache in-memory, tulis ke disk di-debounce 5 dtk.
    let cache = null;
    let timerTulis = null;
    function baca() {
        if (!cache) { try { cache = JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch (_) { cache = {}; } }
        if (!cache || typeof cache !== 'object') cache = {};
        return cache;
    }
    function tulis(d) {
        cache = d;
        if (timerTulis) return;
        timerTulis = setTimeout(() => {
            timerTulis = null;
            try { fs.writeFileSync(FILE, JSON.stringify(cache, null, 2)); } catch (_) {}
        }, 5000);
        if (timerTulis.unref) timerTulis.unref();
    }
    // Hanya XP user itu DI SERVER ITU. Tanpa guildId (DM) = 0, level
    // memang per server, bukan global.
    function xpPengguna(guildId, userId) {
        if (!guildId || !userId) return { xp: 0 };
        return baca()[guildId + ':' + userId] || { xp: 0 };
    }
    function tambahXP(guildId, userId, nama) {
        if (!guildId || !userId) return null;
        const d = baca();
        const kunci = guildId + ':' + userId;
        const sebelum = d[kunci] ? levelDariXP(d[kunci].xp) : 0;
        d[kunci] = d[kunci] || { xp: 0, nama };
        d[kunci].xp += 10 + Math.floor(Math.random() * 10);
        d[kunci].nama = nama;
        const sesudah = levelDariXP(d[kunci].xp);
        tulis(d);
        return sesudah > sebelum ? sesudah : null;
    }
    // Leaderboard hanya entri server itu; entri legacy tanpa guild
    // tidak pernah ikut tampil.
    function leaderboard(guildId) {
        if (!guildId) return '';
        const d = baca();
        return Object.entries(d)
            .filter(([k]) => KUNCI_PER_SERVER.test(k) && k.startsWith(guildId + ':'))
            .map(([, v]) => v).sort((a, b) => b.xp - a.xp).slice(0, 10)
            .map((v, i) => `${i + 1}. ${v.nama} — Level ${levelDariXP(v.xp)} (${v.xp} XP)`).join('\n');
    }
    return { tambahXP, leaderboard, xpPengguna, baca };
}

const bawaan = buatKomunitas();
module.exports = { ...bawaan, buatKomunitas, levelDariXP };
