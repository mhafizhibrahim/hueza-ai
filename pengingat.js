// Pengingat terjadwal HuezaAI (HuezaAI dev, 31 Des 2026)
const fs = require('fs');
const path = require('path');
const FILE = path.join(__dirname, 'pengingat.json');
function muat() { try { return JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch (_) { return []; } }
function simpan(d) { fs.writeFileSync(FILE, JSON.stringify(d, null, 2)); }
function tambah({ waktu, teks, userId, channelId }) {
    const d = muat();
    d.push({ waktu, teks, userId, channelId });
    simpan(d);
    return d.length;
}
function mulai(client) {
    setInterval(async () => {
        const d = muat();
        const now = Date.now();
        const jatuh = d.filter(x => new Date(x.waktu).getTime() <= now);
        if (!jatuh.length) return;
        simpan(d.filter(x => new Date(x.waktu).getTime() > now));
        for (const p of jatuh) {
            try {
                const ch = await client.channels.fetch(p.channelId);
                if (ch) await ch.send(`⏰ <@${p.userId}> pengingat: **${p.teks}**`);
            } catch (e) { console.log('Gagal kirim pengingat:', e.message); }
        }
    }, 20000);
    console.log(`Pengingat aktif: ${muat().length} terjadwal`);
}
module.exports = { tambah, mulai, muat };
