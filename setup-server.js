// Setup server penuh HuezaAI: kategori + channel + role dari rencana AI (HuezaAI dev, 31 Des 2026)
const { ChannelType, PermissionFlagsBits } = require('discord.js');
const WARNA = { merah:0xe74c3c, oranye:0xe67e22, kuning:0xf1c40f, hijau:0x2ecc71, biru:0x3498db, ungu:0x9b59b6, pink:0xe91e63, cyan:0x00bcd4, emas:0xf1c40f, abu:0x95a5a6 };
async function setupServer(guild, rencana) {
    const hasil = { kategori: 0, channel: 0, role: 0, gagal: [] };
    for (const r of (rencana.roles || []).slice(0, 15)) {
        try {
            await guild.roles.create({ name: String(r.nama).slice(0, 90), color: WARNA[String(r.warna || '').toLowerCase()] || 0x99aab5, hoist: !!r.tampil, mentionable: true, reason: 'Setup server HuezaAI' });
            hasil.role++;
        } catch (e) { hasil.gagal.push('role ' + r.nama + ': ' + e.message); }
    }
    for (const kat of (rencana.kategori || []).slice(0, 10)) {
        let kategori = null;
        try {
            kategori = await guild.channels.create({ name: String(kat.nama).slice(0, 90), type: ChannelType.GuildCategory, reason: 'Setup server HuezaAI' });
            hasil.kategori++;
        } catch (e) { hasil.gagal.push('kategori ' + kat.nama + ': ' + e.message); }
        for (const ch of (kat.channels || []).slice(0, 12)) {
            try {
                const tipe = ch.tipe === 'voice' ? ChannelType.GuildVoice : ChannelType.GuildText;
                await guild.channels.create({ name: String(ch.nama).slice(0, 90), type: tipe, parent: kategori ? kategori.id : null, topic: ch.topik ? String(ch.topik).slice(0, 1000) : undefined, reason: 'Setup server HuezaAI' });
                hasil.channel++;
            } catch (e) { hasil.gagal.push('channel ' + ch.nama + ': ' + e.message); }
        }
    }
    return hasil;
}
module.exports = { setupServer };
// Sesuaikan struktur yang sudah ada: rename/pindah channel & role lama + buat yang kurang
async function sesuaikanServer(guild, rencana) {
    const hasil = { rename: 0, pindah: 0, kategori: 0, channel: 0, role: 0, gagal: [] };
    const cariChannel = (ref) => {
        const id = String(ref).replace(/[<#>]/g, '');
        return guild.channels.cache.get(id) || guild.channels.cache.find(c => c.name.toLowerCase() === String(ref).toLowerCase()) || guild.channels.cache.find(c => c.name.toLowerCase().includes(String(ref).toLowerCase()));
    };
    const cariRole = (ref) => {
        const id = String(ref).replace(/[<@&>]/g, '');
        return guild.roles.cache.get(id) || guild.roles.cache.find(r => r.name.toLowerCase() === String(ref).toLowerCase());
    };
    for (const op of (rencana.operasi || []).slice(0, 60)) {
        try {
            if (op.aksi === 'rename_channel') { const c = cariChannel(op.channel); if (!c) throw new Error('channel tidak ketemu'); await c.setName(String(op.nama_baru).slice(0, 90)); hasil.rename++; }
            else if (op.aksi === 'rename_role') { const r = cariRole(op.role); if (!r) throw new Error('role tidak ketemu'); await r.setName(String(op.nama_baru).slice(0, 90)); if (op.warna && WARNA[String(op.warna).toLowerCase()]) await r.setColor(WARNA[String(op.warna).toLowerCase()]); hasil.rename++; }
            else if (op.aksi === 'buat_kategori') { await guild.channels.create({ name: String(op.nama).slice(0, 90), type: ChannelType.GuildCategory }); hasil.kategori++; }
            else if (op.aksi === 'buat_channel') { const kat = op.kategori ? cariChannel(op.kategori) : null; await guild.channels.create({ name: String(op.nama).slice(0, 90), type: op.tipe === 'voice' ? ChannelType.GuildVoice : ChannelType.GuildText, parent: kat ? kat.id : null, topic: op.topik ? String(op.topik).slice(0, 1000) : undefined }); hasil.channel++; }
            else if (op.aksi === 'buat_role') { await guild.roles.create({ name: String(op.nama).slice(0, 90), color: WARNA[String(op.warna || '').toLowerCase()] || 0x99aab5, hoist: !!op.tampil, mentionable: true }); hasil.role++; }
            else if (op.aksi === 'pindah_channel') { const c = cariChannel(op.channel); const kat = cariChannel(op.kategori); if (!c || !kat) throw new Error('channel/kategori tidak ketemu'); await c.setParent(kat.id, { lockPermissions: false }); hasil.pindah++; }
        } catch (e) { hasil.gagal.push(op.aksi + ': ' + e.message); }
    }
    return hasil;
}
module.exports = { setupServer, sesuaikanServer };
