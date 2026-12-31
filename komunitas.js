// Leveling, welcome, kuis HuezaAI
const fs = require('fs');
const path = require('path');
const FILE = path.join(__dirname, 'xp.json');
function baca() { try { return JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch (_) { return {}; } }
function tulis(d) { try { fs.writeFileSync(FILE, JSON.stringify(d, null, 2)); } catch (_) {} }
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
module.exports = { tambahXP, leaderboard };
