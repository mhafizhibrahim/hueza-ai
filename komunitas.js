// Leveling, welcome, kuis HuezaAI
const fs = require('fs');
const path = require('path');
const FILE = path.join(__dirname, 'xp.json');
// Optimasi 1 Jan 2027: dulu xp.json dibaca+ditulis ulang di SETIAP
// pesan guild. Sekarang cache in-memory, tulis ke disk di-debounce 5 dtk.
let cache = null;
let timerTulis = null;
function baca() {
    if (!cache) { try { cache = JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch (_) { cache = {}; } }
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
function xpPengguna(guildId, userId) { return baca()[guildId + ':' + userId] || { xp: 0 }; }
function tambahXP(guildId, userId, nama) {
    const d = baca();
    const kunci = guildId + ':' + userId;
    const sebelum = d[kunci] ? Math.floor(Math.sqrt(d[kunci].xp / 100)) : 0;
    d[kunci] = d[kunci] || { xp: 0, nama };
    d[kunci].xp += 10 + Math.floor(Math.random() * 10);
    d[kunci].nama = nama;
    const sesudah = Math.floor(Math.sqrt(d[kunci].xp / 100));
    tulis(d);
    return sesudah > sebelum ? sesudah : null;
}
function leaderboard(guildId) {
    const d = baca();
    return Object.entries(d).filter(([k]) => k.startsWith(guildId + ':'))
        .map(([, v]) => v).sort((a, b) => b.xp - a.xp).slice(0, 10)
        .map((v, i) => `${i + 1}. ${v.nama} — Level ${Math.floor(Math.sqrt(v.xp / 100))} (${v.xp} XP)`).join('\n');
}
module.exports = { tambahXP, leaderboard, xpPengguna };
