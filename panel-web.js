// Chat web Panel Bot Discord (31 Des 2026).
// Panel (privat khusus owner) -> bridge menulis file permintaan di
// panel-web/requests/, modul ini memprosesnya sebagai perintah owner
// dengan konteks server/channel pilihan, balasan ditulis ke
// panel-web/responses/. HuezaAI yang mengeksekusi, bukan Muse.
// Mode "pesan": teks dikirim apa adanya sebagai pesan bot ke channel.
// Mode "perintah": teks diproses handler -ai yang sama seperti di Discord.
// Riwayat: hanya channel server tempat bot berada, tidak pernah DM.
const fs = require('fs');
const path = require('path');

const OWNER_ID = String((() => { try { return require('./config.json').ownerId; } catch (_) { return ''; } })() || '');
const DIR = path.join(__dirname, 'panel-web');
const DIR_REQ = path.join(DIR, 'requests');
const DIR_RES = path.join(DIR, 'responses');

function serialEmbed(e) {
  const d = (e && (e.data || (e.toJSON && e.toJSON()))) || {};
  return {
    title: d.title || null,
    description: d.description || null,
    color: typeof d.color === 'number' ? d.color : null,
    fields: Array.isArray(d.fields) ? d.fields.map(f => ({ name: f.name, value: f.value, inline: !!f.inline })) : [],
    footer: d.footer && d.footer.text ? d.footer.text : null,
    thumbnail: d.thumbnail && d.thumbnail.url ? d.thumbnail.url : null,
    image: d.image && d.image.url ? d.image.url : null,
    timestamp: d.timestamp || null,
  };
}

function serialPayload(payload, jenis, discordMessageId) {
  if (typeof payload === 'string') {
    return { jenis, content: payload, embeds: [], files: [], discordMessageId: discordMessageId || null, waktu: new Date().toISOString() };
  }
  const p = payload || {};
  return {
    jenis,
    content: p.content || '',
    embeds: Array.isArray(p.embeds) ? p.embeds.map(serialEmbed) : [],
    files: Array.isArray(p.files) ? p.files.map(f => (f && (f.name || (f.attachment && f.attachment.name))) || 'lampiran') : [],
    discordMessageId: discordMessageId || null,
    waktu: new Date().toISOString(),
  };
}

function serialPesanDiscord(m) {
  return {
    id: m.id,
    content: m.content || '',
    waktu: new Date(m.createdTimestamp).toISOString(),
    penulis: {
      id: m.author.id,
      nama: m.member ? m.member.displayName : (m.author.globalName || m.author.username),
      username: m.author.username,
      bot: !!m.author.bot,
      avatarUrl: m.author.displayAvatarURL({ size: 128 }),
    },
    embeds: [...m.embeds].map(serialEmbed),
    lampiran: [...m.attachments.values()].map(a => ({ nama: a.name, url: a.url, contentType: a.contentType || null })),
    dibalasId: m.reference && m.reference.messageId ? m.reference.messageId : null,
  };
}


// --- Profil global HuezaAI lewat panel (31 Des 2026) ---------------------
// Khusus owner lewat panel privatnya, jadi global boleh: avatar, banner,
// bio (user + deskripsi aplikasi), activity/status. Tiap bagian dicoba
// sendiri-sendiri; gagal satu tidak menggagalkan yang lain.
const { ActivityType } = require('discord.js');
const FILE_PROFIL = path.join(DIR, 'profil.json');
const MAKS_GAMBAR = 8 * 1024 * 1024;
const TIPE_ACTIVITY = { playing: ActivityType.Playing, watching: ActivityType.Watching, listening: ActivityType.Listening, competing: ActivityType.Competing, custom: ActivityType.Custom };
const STATUS_PRESENCE = ['online', 'idle', 'dnd', 'invisible', 'none'];

function bufferGambar(dataUrl, label) {
  const m = /^data:image\/(png|jpe?g|gif|webp);base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl || ''));
  if (!m) throw new Error(label + ': format gambar tidak didukung (png/jpg/gif/webp).');
  const buf = Buffer.from(m[2], 'base64');
  if (!buf.length) throw new Error(label + ': gambar kosong.');
  if (buf.length > MAKS_GAMBAR) throw new Error(label + ': gambar terlalu besar (maks 8MB).');
  const magicOk =
    (buf[0] === 0x89 && buf[1] === 0x50) || // PNG
    (buf[0] === 0xff && buf[1] === 0xd8) || // JPG
    buf.subarray(0, 3).toString('ascii') === 'GIF' ||
    (buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP');
  if (!magicOk) throw new Error(label + ': isi file bukan gambar yang valid.');
  return buf;
}

function bacaProfilTersimpan() {
  try { return JSON.parse(fs.readFileSync(FILE_PROFIL, 'utf8')); } catch { return {}; }
}

function buatPanelWeb({ client, tanganiPesan, ChannelType, Collection }) {
  fs.mkdirSync(DIR_REQ, { recursive: true });
  fs.mkdirSync(DIR_RES, { recursive: true });

  async function tulisDaftarServer() {
    try {
      if (!client.user) return;
      const owner = await client.users.fetch(OWNER_ID).catch(() => null);
      const servers = [...client.guilds.cache.values()].map(g => ({
        id: g.id,
        name: g.name,
        iconUrl: g.iconURL({ size: 128 }) || null,
        memberCount: g.memberCount || null,
        channels: [...g.channels.cache.values()]
          .filter(c => c.type === ChannelType.GuildText || c.type === ChannelType.GuildAnnouncement)
          .sort((a, b) => (a.parent ? a.parent.position : -1) - (b.parent ? b.parent.position : -1) || a.position - b.position)
          .map(c => ({ id: c.id, name: c.name, kategori: c.parent ? c.parent.name : null, topic: c.topic || null })),
      })).sort((a, b) => a.name.localeCompare(b.name));
      const data = {
        diperbarui: new Date().toISOString(),
        bot: { id: client.user.id, nama: client.user.username, avatarUrl: client.user.displayAvatarURL({ size: 128 }) },
        pengguna: owner ? { id: owner.id, nama: owner.globalName || owner.username, username: owner.username, avatarUrl: owner.displayAvatarURL({ size: 128 }) } : null,
        servers,
      };
      const tmp = path.join(DIR, 'servers.json.tmp');
      fs.writeFileSync(tmp, JSON.stringify(data));
      fs.renameSync(tmp, path.join(DIR, 'servers.json'));
    } catch (e) { console.log('Panel web: gagal tulis daftar server:', e.message); }
  }

  async function ambilChannel(guildId, channelId) {
    const guild = client.guilds.cache.get(String(guildId));
    if (!guild) throw new Error('Bot tidak berada di server itu.');
    const channel = guild.channels.cache.get(String(channelId)) || await client.channels.fetch(String(channelId)).catch(() => null);
    if (!channel || channel.guildId !== guild.id) throw new Error('Channel tidak ditemukan di server itu.');
    if (channel.type !== ChannelType.GuildText && channel.type !== ChannelType.GuildAnnouncement) {
      throw new Error('Hanya channel teks server yang bisa dipilih.');
    }
    return { guild, channel };
  }

  async function prosesPerintah(req) {
    const { guild, channel } = await ambilChannel(req.guildId, req.channelId);
    const teks = String(req.text || '').slice(0, 2000).trim();
    if (!teks) throw new Error('Pesan kosong.');

    // Mode pesan: kirim apa adanya sebagai bot ke channel terpilih.
    if (req.mode === 'pesan') {
      const terkirim = await channel.send({ content: teks, allowedMentions: { parse: ['users', 'roles'] } });
      return { mode: 'pesan', balasan: [serialPayload(teks, 'pesan-bot', terkirim.id)] };
    }

    // Mode perintah: handler -ai yang sama, konteks server/channel pilihan,
    // identitas owner asli. Balasan ditangkap untuk panel dan juga
    // diposting ke channel terpilih supaya terlihat di Discord.
    const ownerUser = await client.users.fetch(OWNER_ID);
    const member = guild.members.cache.get(OWNER_ID) || await guild.members.fetch(OWNER_ID).catch(() => null);
    const balasan = [];

    const tangkapDanKirim = async (payload, jenis) => {
      let terkirim = null;
      try { terkirim = await channel.send(payload); } catch (e) { console.log('Panel web: gagal posting balasan ke channel:', e.message); }
      balasan.push(serialPayload(payload, jenis, terkirim && terkirim.id));
      return terkirim || { id: 'web-' + Date.now(), delete: async () => {}, edit: async () => {} };
    };

    const channelWeb = new Proxy(channel, {
      get(target, prop) {
        if (prop === 'send') return (payload) => tangkapDanKirim(payload, 'channel');
        if (prop === 'sendTyping') return async () => { try { await target.sendTyping(); } catch (_) {} };
        const v = target[prop];
        return typeof v === 'function' ? v.bind(target) : v;
      },
    });

    const authorWeb = new Proxy(ownerUser, {
      get(target, prop) {
        if (prop === 'send') return async (payload) => {
          let terkirim = null;
          try { terkirim = await target.send(payload); } catch (_) {}
          balasan.push(serialPayload(payload, 'dm', terkirim && terkirim.id));
          return terkirim || { id: 'web-dm-' + Date.now(), delete: async () => {} };
        };
        const v = target[prop];
        return typeof v === 'function' ? v.bind(target) : v;
      },
    });

    const message = {
      __dariWeb: true,
      id: 'web-' + req.id,
      content: /^-ai(\s|$)/i.test(teks) ? teks : '-ai ' + teks,
      author: authorWeb,
      member,
      guild,
      channel: channelWeb,
      mentions: { users: new Collection() },
      attachments: new Collection(),
      reference: null,
      partial: false,
      createdTimestamp: Date.now(),
      reply: (payload) => tangkapDanKirim(payload, 'balasan'),
      react: async () => {},
      delete: async () => {},
      fetch: async function () { return this; },
    };

    await tanganiPesan(message);
    if (!balasan.length) {
      balasan.push(serialPayload('Perintah dijalankan, tapi bot tidak membalas apa-apa di channel ini (mungkin hasilnya di tempat lain, atau perintahnya tidak dikenali).', 'info', null));
    }
    return { mode: 'perintah', balasan };
  }

  async function prosesRiwayat(req) {
    const { guild, channel } = await ambilChannel(req.guildId, req.channelId);
    const limit = Math.min(50, Math.max(1, Number(req.limit) || 50));
    const pesan = await channel.messages.fetch({ limit });
    return {
      guild: { id: guild.id, name: guild.name },
      channel: { id: channel.id, name: channel.name, topic: channel.topic || null },
      pesan: [...pesan.values()].reverse().map(serialPesanDiscord),
    };
  }


  async function profilSaatIni() {
    const me = await client.users.fetch(client.user.id, { force: true }).catch(() => client.user);
    let bio = null, deskripsiAplikasi = null;
    try { const u = await client.rest.get('/users/@me'); bio = u.bio || ''; } catch (_) {}
    try { const a = await client.rest.get('/applications/@me'); deskripsiAplikasi = a.description || ''; } catch (_) {}
    const tersimpan = bacaProfilTersimpan();
    const act = client.user.presence && client.user.presence.activities && client.user.presence.activities[0];
    return {
      profil: {
        id: me.id,
        nama: me.username,
        avatarUrl: me.displayAvatarURL({ size: 256 }),
        bannerUrl: me.bannerURL ? me.bannerURL({ size: 1024 }) : null,
        bio,
        deskripsiAplikasi,
        activity: {
          teks: (act && act.name) || tersimpan.activityTeks || '',
          tipe: tersimpan.activityTipe || 'listening',
        },
        status: (client.user.presence && client.user.presence.status) || tersimpan.status || 'online',
      },
    };
  }

  async function terapkanProfil(req) {
    const hasil = {};
    const coba = async (kunci, fn) => {
      try { await fn(); hasil[kunci] = { ok: true }; }
      catch (e) { hasil[kunci] = { ok: false, error: String(e.message || e).slice(0, 300) }; }
    };
    if (req.avatarDataUrl) await coba('avatar', async () => {
      await client.user.setAvatar(bufferGambar(req.avatarDataUrl, 'Avatar'));
    });
    if (req.bannerDataUrl) await coba('banner', async () => {
      await client.user.setBanner(bufferGambar(req.bannerDataUrl, 'Banner'));
    });
    if (typeof req.bio === 'string') await coba('bio', async () => {
      const teks = req.bio.slice(0, 190);
      const gagal = [];
      try { await client.rest.patch('/users/@me', { body: { bio: teks } }); } catch (e) { gagal.push('bio user: ' + e.message); }
      try { await client.rest.patch('/applications/@me', { body: { description: teks } }); } catch (e) { gagal.push('deskripsi aplikasi: ' + e.message); }
      if (gagal.length === 2) throw new Error(gagal.join('; '));
      if (gagal.length) hasil.bioCatatan = gagal.join('; ');
    });
    if (typeof req.activityTeks === 'string' || req.activityTipe || req.status) await coba('activity', async () => {
      const tersimpan = bacaProfilTersimpan();
      const teks = (typeof req.activityTeks === 'string' ? req.activityTeks : tersimpan.activityTeks || '').slice(0, 128);
      const tipe = TIPE_ACTIVITY[req.activityTipe] !== undefined ? req.activityTipe : (tersimpan.activityTipe || 'listening');
      const status = STATUS_PRESENCE.includes(req.status) ? req.status : (tersimpan.status || 'online');
      await client.user.setPresence(status === 'none'
        ? { activities: teks ? [{ name: teks, type: TIPE_ACTIVITY[tipe] }] : [] }
        : { status, activities: teks ? [{ name: teks, type: TIPE_ACTIVITY[tipe] }] : [] });
      fs.writeFileSync(FILE_PROFIL, JSON.stringify({ activityTeks: teks, activityTipe: tipe, status }, null, 2));
    });
    const kini = await profilSaatIni().catch(() => ({ profil: null }));
    tulisStatusPublik();
    return { hasil, profil: kini.profil };
  }

  async function prosesFile(nama) {
    const fileReq = path.join(DIR_REQ, nama);
    let req;
    try { req = JSON.parse(fs.readFileSync(fileReq, 'utf8')); } catch { return; }
    try { fs.unlinkSync(fileReq); } catch (_) {}
    if (!req || !/^[a-zA-Z0-9-]{8,64}$/.test(String(req.id || ''))) return;
    let hasil;
    try {
      if (Date.now() - Number(req.createdAt || 0) > 120000) throw new Error('Permintaan kedaluwarsa, kirim ulang.');
      const data = req.type === 'history' ? await prosesRiwayat(req)
        : req.type === 'profile' ? await profilSaatIni()
        : req.type === 'profileUpdate' ? await terapkanProfil(req)
        : await prosesPerintah(req);
      hasil = { ok: true, ...data };
    } catch (e) {
      hasil = { ok: false, error: e.message };
    }
    try {
      const tmp = path.join(DIR_RES, req.id + '.json.tmp');
      fs.writeFileSync(tmp, JSON.stringify(hasil));
      fs.renameSync(tmp, path.join(DIR_RES, req.id + '.json'));
    } catch (e) { console.log('Panel web: gagal tulis balasan:', e.message); }
    console.log('Panel web:', req.type || 'chat', req.mode || '', hasil.ok ? 'ok' : 'gagal: ' + hasil.error);
  }

  // --- Snapshot status publik (31 Des 2026) ------------------------------
  // Ditulis tiap menit ke panel-web/status-publik.json: hanya data profil
  // publik bot (nama/avatar/banner/bio/status/aktivitas/jumlah server/
  // warna aksen avatar). File ini yang diterbitkan ke halaman status
  // publik tiap backup GitHub. Tanpa token/config/owner/data pengguna.
  let aksenCache = { kunci: null, warna: null };
  async function warnaAksenAvatar(url) {
    if (!url) return null;
    if (aksenCache.kunci === url) return aksenCache.warna;
    try {
      const res = await fetch(url);
      if (!res.ok) return aksenCache.warna;
      const buf = Buffer.from(await res.arrayBuffer());
      const sharp = require('sharp');
      // Rata-rata piksel paling jenuh, abaikan putih/hitam/abu: warna
      // dominan mentah sering putih latar dan tidak berguna buat ambient.
      const { data, info } = await sharp(buf).resize(64, 64).removeAlpha()
        .raw().toBuffer({ resolveWithObject: true });
      let r = 0, g = 0, b = 0, bobot = 0;
      for (let i = 0; i < data.length; i += info.channels) {
        const [pr, pg, pb] = [data[i], data[i + 1], data[i + 2]];
        const maks = Math.max(pr, pg, pb), mins = Math.min(pr, pg, pb);
        const jenuh = maks - mins;
        if (jenuh < 40 || maks < 40) continue;
        const w = jenuh * jenuh;
        r += pr * w; g += pg * w; b += pb * w; bobot += w;
      }
      if (!bobot) {
        // Avatar abu/putih: campur warna dominannya dengan biru brand
        // supaya ambient tetap hidup, bukan putih pucat.
        const { dominant } = await sharp(buf).stats();
        const campur = [dominant.r, dominant.g, dominant.b]
          .map((v, i) => Math.round(v * 0.45 + [38, 110, 220][i] * 0.55));
        const hexAbu = '#' + campur.map(v => v.toString(16).padStart(2, '0')).join('');
        aksenCache = { kunci: url, warna: hexAbu };
        return hexAbu;
      }
      const hex = '#' + [r / bobot, g / bobot, b / bobot]
        .map(v => Math.round(v).toString(16).padStart(2, '0')).join('');
      aksenCache = { kunci: url, warna: hex };
      return hex;
    } catch { return aksenCache.warna; }
  }

  async function tulisStatusPublik() {
    try {
      if (!client.user) return;
      const me = await client.users.fetch(client.user.id, { force: true }).catch(() => client.user);
      let bio = '';
      try { const u = await client.rest.get('/users/@me'); bio = u.bio || ''; } catch (_) {}
      const tersimpan = bacaProfilTersimpan();
      const act = client.user.presence && client.user.presence.activities && client.user.presence.activities[0];
      const avatarUrl = me.displayAvatarURL({ size: 256 });
      const data = {
        name: me.username,
        tag: me.tag,
        avatarUrl,
        bannerUrl: me.bannerURL ? me.bannerURL({ size: 1024 }) : null,
        bio,
        status: (client.user.presence && client.user.presence.status) || tersimpan.status || 'online',
        activity: (act && act.name) || tersimpan.activityTeks || '',
        servers: client.guilds.cache.size,
        prefix: '-ai',
        startedAt: client.readyAt ? client.readyAt.toISOString() : null,
        accent: await warnaAksenAvatar(avatarUrl),
        updatedAt: new Date().toISOString(),
      };
      const tmp = path.join(DIR, 'status-publik.json.tmp');
      fs.writeFileSync(tmp, JSON.stringify(data, null, 2));
      fs.renameSync(tmp, path.join(DIR, 'status-publik.json'));
    } catch (e) { console.log('Panel web: gagal tulis status publik:', e.message); }
  }

  let memproses = false;
  setInterval(async () => {
    if (memproses || !client.user) return;
    let daftar = [];
    try { daftar = fs.readdirSync(DIR_REQ).filter(n => n.endsWith('.json')).sort(); } catch (_) {}
    if (!daftar.length) return;
    memproses = true;
    try { for (const nama of daftar) await prosesFile(nama); }
    finally { memproses = false; }
  }, 400);

  // Bersihkan balasan yatim > 10 menit.
  setInterval(() => {
    try {
      for (const nama of fs.readdirSync(DIR_RES)) {
        const p = path.join(DIR_RES, nama);
        if (Date.now() - fs.statSync(p).mtimeMs > 10 * 60 * 1000) fs.unlinkSync(p);
      }
    } catch (_) {}
  }, 60000);

  client.once('clientReady', () => {
    const tersimpan = bacaProfilTersimpan();
    if (tersimpan.activityTeks || tersimpan.status) {
      setTimeout(() => {
        Promise.resolve(client.user.setPresence(tersimpan.status === 'none'
          ? { activities: tersimpan.activityTeks ? [{ name: tersimpan.activityTeks, type: TIPE_ACTIVITY[tersimpan.activityTipe] ?? ActivityType.Listening }] : [] }
          : { status: STATUS_PRESENCE.includes(tersimpan.status) ? tersimpan.status : 'online', activities: tersimpan.activityTeks ? [{ name: tersimpan.activityTeks, type: TIPE_ACTIVITY[tersimpan.activityTipe] ?? ActivityType.Listening }] : [] })).catch(e => console.log('Panel web: gagal pasang activity tersimpan:', e.message));
      }, 3000);
    }
    tulisDaftarServer();
    setInterval(tulisDaftarServer, 30000);
    setTimeout(tulisStatusPublik, 6000);
    setInterval(tulisStatusPublik, 60000);
    console.log('Panel web chat aktif (antrean file).');
  });
  client.on('guildCreate', tulisDaftarServer);
  client.on('guildDelete', tulisDaftarServer);
  client.on('channelCreate', tulisDaftarServer);
  client.on('channelDelete', tulisDaftarServer);
  client.on('channelUpdate', tulisDaftarServer);
}

module.exports = { buatPanelWeb };
