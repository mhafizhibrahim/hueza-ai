// Pengingat terjadwal HuezaAI (HuezaAI dev, 31 Des 2026)
// Pengerasan 1 Jan 2027: pengingat yang jatuh tempo saat bot mati
// langsung dikirim saat startup (cek pertama tidak menunggu interval),
// dan pengingat hanya dihapus setelah kirim berhasil. Gagal kirim
// dicoba lagi pada cek berikutnya (maks 10x / 24 jam lewat tempo),
// jadi tidak hilang dan tidak dobel selama proses hidup.
const fs = require('fs');
const path = require('path');
const FILE = path.join(__dirname, 'pengingat.json');
function muat() { try { return JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch (_) { return []; } }
function simpan(d) {
    const tmp = FILE + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(d, null, 2));
    fs.renameSync(tmp, FILE);
}
function tambah({ waktu, teks, userId, channelId }) {
    const d = muat();
    d.push({ waktu, teks, userId, channelId, id: Date.now().toString(36) + Math.random().toString(36).slice(2, 8), percobaan: 0 });
    simpan(d);
    return d.length;
}
let sedangPeriksa = false;
async function periksa(client) {
    if (sedangPeriksa) return;
    sedangPeriksa = true;
    try {
        const now = Date.now();
        let d = muat();
        const jatuh = d.filter(x => new Date(x.waktu).getTime() <= now);
        if (!jatuh.length) return;
        for (const p of jatuh) {
            const lewatMs = now - new Date(p.waktu).getTime();
            if ((p.percobaan || 0) >= 10 || lewatMs > 24 * 60 * 60 * 1000) {
                console.log('Pengingat dibuang (terlalu lama/gagal terus):', p.teks);
                d = d.filter(x => x !== p);
                simpan(d);
                continue;
            }
            try {
                const ch = await client.channels.fetch(p.channelId);
                if (!ch) throw new Error('channel tidak ketemu');
                await ch.send(`⏰ <@${p.userId}> pengingat: **${p.teks}**`);
                d = d.filter(x => x !== p);
                simpan(d);
                if (lewatMs > 60000) console.log('Pengingat susulan terkirim (telat', Math.round(lewatMs / 60000), 'menit):', p.teks);
            } catch (e) {
                p.percobaan = (p.percobaan || 0) + 1;
                simpan(d);
                console.log('Gagal kirim pengingat (percobaan', p.percobaan + '):', e.message);
            }
        }
    } finally { sedangPeriksa = false; }
}
function mulai(client) {
    periksa(client).catch(e => console.log('Cek pengingat awal gagal:', e.message));
    setInterval(() => { periksa(client).catch(e => console.log('Cek pengingat gagal:', e.message)); }, 20000);
    console.log(`Pengingat aktif: ${muat().length} terjadwal`);
}
module.exports = { tambah, mulai, muat, periksa };
