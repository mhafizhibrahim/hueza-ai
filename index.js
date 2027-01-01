const { Client, GatewayIntentBits, Partials, EmbedBuilder, PermissionsBitField, ChannelType, ActivityType, AttachmentBuilder, Collection } = require('discord.js');
const { joinVoiceChannel, getVoiceConnection } = require('@discordjs/voice');
const { GoogleGenAI } = require("@google/genai");
const fs = require('fs');
const path = require('path');
const config = require('./config.json');
const profilUser = require('../profil.js');
const { buatPenyimpanVoice } = require('../voice-persist.js');
const sharp = require('sharp');
const tugasBertahap = require('./tugas.js');
const pengingat = require('./pengingat.js');
const rencanaModul = require('./rencana.js');
const { bacaLampiran } = require('./baca-file.js');
const { buatSuara } = require('./suara.js');
const { setupServer, sesuaikanServer } = require('./setup-server.js');
const { cariWeb } = require('./cari-web.js');
const { jelajahWeb, formatSumber } = require('./jelajah-web.js');
const { kompresGambar } = require('./gambar.js');
const { cariGambar, buatEmbedGaleri, deteksiCariGambar, kueriDewasa } = require('./cari-gambar.js');
const { klasemen } = require('./klasemen.js');
const komunitas = require('./komunitas.js');
const kataKunci = require('./kata-kunci.js');
const { namaModernChannel } = require('./percantik.js');
const { buatVideo, deteksiVideoLirik } = require('./video.js');
const { cariLagu, cariYoutube, deteksiPermintaanLagu } = require('./spotify.js');
const { buatPantauWeb } = require('./pantau-web.js');
const { screenshotWeb } = require('./browser-web.js');
const { buatPanelWeb } = require('./panel-web.js');
const countdown = require('./countdown.js');
const { deteksiPermintaanProfil } = require('./maksud.js');
const { tentukanRute, ruteCepat } = require('./router.js');
const { buatPenjagaOwner } = require('./kerahasiaan.js');
const penjagaOwner = buatPenjagaOwner({ ownerId: config.ownerId, alias: config.ownerAliases });
const konteksModul = require('./konteks.js');
const penyimpanKonteks = konteksModul.buatPenyimpanKonteks({ file: path.join(__dirname, 'konteks.json'), penjaga: penjagaOwner });
const { deteksiPermintaanGempa, daftarGempa, cocokLokasi, deteksiPermintaanCuaca, ambilCuacaLengkap, buatEmbedCuacaLengkap, deteksiPeringatanDini, ambilPeringatanDini, buatEmbedGempa, buatEmbedPeringatan } = require('./bmkg.js');
const { tanyaNvidia, adaKeyNvidia, bacaStreamSSE } = require('./nvidia.js');
const { tanyaInferway, adaKeyInferway } = require('./inferway.js');
const mengalir = require('./mengalir.js');
const { buatPromptSistem } = require('./prompt.js');
const kesehatan = require('./kesehatan.js');
const { buatFase1 } = require('./fase1.js');
const fase1 = buatFase1({ dir: __dirname, profilFile: path.join(__dirname, '..', 'profil-user.json') });
const flagshipModul = require('./flagship.js');
const jatahFlagship = flagshipModul.buatPenyimpanFlagship({ file: path.join(__dirname, 'flagship.json') });
let ultraBerjalan = 0; // maks 2 Hueza Ultra bersamaan, sisanya turun ke Flash
const uncModul = require('./unc.js');
const jatahUnc = uncModul.buatPenyimpanUnc({ file: path.join(__dirname, 'unc.json') });
const modeUnc = uncModul.buatPenyimpanModeUnc({ file: path.join(__dirname, 'mode-unc.json') });
let uncBerjalan = 0; // maks 2 Hueza Unc bersamaan; sisanya jujur gagal, tidak turun ke Flash

// Anti-crash (1 Jan 2027): error tak tertangkap dicatat ke log +
// kesehatan, bukan mati diam-diam. unhandledRejection tidak mematikan
// bot; uncaughtException keluar supaya systemd me-restart bersih.
process.on('unhandledRejection', (e) => {
    console.log('unhandledRejection:', (e && e.message) || e);
    kesehatan.catatError('unhandledRejection', e);
});
process.on('uncaughtException', (e) => {
    console.log('uncaughtException, restart bersih:', (e && e.message) || e);
    kesehatan.catatError('uncaughtException', e);
    setTimeout(() => process.exit(1), 300);
});

const ai = new GoogleGenAI({ apiKey: config.geminiKey });

const client = new Client({ 
    intents: [
        GatewayIntentBits.Guilds, 
        GatewayIntentBits.GuildMessages, 
        GatewayIntentBits.GuildVoiceStates,
        GatewayIntentBits.MessageContent,
        GatewayIntentBits.DirectMessages,
        GatewayIntentBits.GuildMembers,
        GatewayIntentBits.GuildMessageReactions,
        GatewayIntentBits.DirectMessageReactions 
    ],
    partials: [Partials.Channel, Partials.Message, Partials.Reaction] 
});

const aiCooldowns = new Map();
const konfirmasiHapusServer = new Map();
const konfirmasiRenameKosong = new Map(); // userId -> { guildId, waktu }
const pantauWeb = buatPantauWeb({ client, file: path.join(__dirname, 'pantauan-web.json') });
client.voicePersist = buatPenyimpanVoice({ client, file: path.join(__dirname, 'voice-state.json'), joinVoiceChannel, getVoiceConnection, namaBot: 'HuezaAI' });
client.on('voiceStateUpdate', (oldState, newState) => client.voicePersist.tanganiVoiceState(oldState, newState));


function parseRencana(teks) {
    const mulai = teks.indexOf('{');
    if (mulai < 0) throw new Error('JSON tidak ditemukan');
    let dalam = 0, diString = false, escape = false;
    for (let i = mulai; i < teks.length; i++) {
        const c = teks[i];
        if (escape) { escape = false; continue; }
        if (c === '\\') { escape = true; continue; }
        if (c === '"') diString = !diString;
        if (diString) continue;
        if (c === '{') dalam++;
        if (c === '}') { dalam--; if (dalam === 0) return JSON.parse(teks.slice(mulai, i + 1)); }
    }
    throw new Error('JSON kepotong');
}


// Pengembang (31 Des 2026): terjemahan react bendera.
const BENDERA = { '🇮🇩': 'Indonesia', '🇬🇧': 'Inggris', '🇺🇸': 'Inggris', '🇯🇵': 'Jepang', '🇰🇷': 'Korea', '🇨🇳': 'Mandarin', '🇸🇦': 'Arab', '🇩🇪': 'Jerman', '🇫🇷': 'Prancis', '🇪🇸': 'Spanyol', '🇷🇺': 'Rusia', '🇹🇭': 'Thailand', '🇲🇾': 'Melayu', '🇮🇳': 'Hindi' };
client.on('messageReactionAdd', async (reaction, user) => {
    try {
        if (user.bot) return;
        const bahasa = BENDERA[reaction.emoji.name];
        if (!bahasa) return;
        if (reaction.partial) await reaction.fetch();
        const pesan = reaction.message.partial ? await reaction.message.fetch() : reaction.message;
        if (!pesan.content) return;
        const resp = await ai.models.generateContent({ model: 'gemini-3.5-flash-lite', contents: `Terjemahkan teks berikut ke bahasa ${bahasa}. Balas HANYA hasil terjemahannya, tanpa penjelasan:\n\n${pesan.content.slice(0, 1500)}`, config: { maxOutputTokens: 500 } });
        await pesan.reply(`🌐 **Terjemahan (${bahasa}):** ${resp.text.trim()}`);
    } catch (e) { console.log('Gagal terjemah bendera:', e.message); }
});


// Cache key Groq per mtime (panel bisa ganti tanpa restart).
let cacheKeyGroq = { mtimeMs: -1, nilai: '' };
function bacaKeyGroq() {
    const berkas = __dirname + '/groq-key.txt';
    const mtimeMs = fs.statSync(berkas).mtimeMs;
    if (cacheKeyGroq.mtimeMs !== mtimeMs) {
        cacheKeyGroq = { mtimeMs, nilai: fs.readFileSync(berkas, 'utf8').trim() };
    }
    return cacheKeyGroq.nilai;
}
async function tanyaGroq(prompt, maxTokens, timeoutMs = 10000, onParsial = null) {
    const key = bacaKeyGroq();
    if (!key) throw new Error('key kosong');
    const messages = [{ role: 'user', content: prompt }];
    let utuh = '';
    // Maksimal 2x lanjutan (1 Jan 2027): gpt-oss menghabiskan
    // max_tokens termasuk token penalaran, jawaban panjang berhenti
    // di tengah kalimat dengan finish_reason=length (terbukti di DM
    // owner). Terpotong = minta lanjutan, bukan tampil apa adanya.
    for (let percobaan = 0; percobaan <= 2; percobaan++) {
        const body = {
            model: 'openai/gpt-oss-120b', messages,
            max_tokens: percobaan === 0 ? maxTokens : Math.max(maxTokens, 900),
            temperature: 0.8,
            // Penalaran seperlunya: token habis buat jawaban, bukan mikir.
            reasoning_effort: 'low',
        };
        if (onParsial) body.stream = true;
        const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
            method: 'POST',
            headers: { 'Authorization': 'Bearer ' + key, 'Content-Type': 'application/json' },
            body: JSON.stringify(body),
            // Abort beneran (dulu Promise.race: request tetap jalan di latar).
            signal: AbortSignal.timeout(timeoutMs),
        });
        if (!res.ok) throw new Error('Groq HTTP ' + res.status);
        let isi = '';
        let meta = { finishReason: null, sawDone: true };
        if (onParsial && res.body && /text\/event-stream/.test(res.headers.get('content-type') || '')) {
            const dasar = utuh;
            isi = await bacaStreamSSE(res,
                (parsial) => { try { onParsial(dasar + parsial); } catch (_) {} },
                (m) => { meta = m; });
        } else {
            const data = await res.json();
            const pilihan = data && data.choices && data.choices[0];
            isi = pilihan && pilihan.message ? pilihan.message.content || '' : '';
            meta = { finishReason: pilihan ? pilihan.finish_reason : null, sawDone: true };
            if (onParsial && isi) { try { onParsial(utuh + isi); } catch (_) {} }
        }
        utuh += isi;
        const terpotong = meta.finishReason === 'length' || (onParsial && !meta.sawDone && !meta.finishReason);
        if (!terpotong || !utuh.trim()) break;
        if (percobaan === 2) {
            console.log('Groq jawaban tetap terpotong setelah lanjutan, ekor dirapikan');
            utuh = mengalir.rapikanTerpotong(utuh);
            break;
        }
        console.log('Groq jawaban terpotong (' + (meta.finishReason || 'stream mati') + '), meminta lanjutan ' + (percobaan + 1));
        messages.push({ role: 'assistant', content: utuh });
        messages.push({ role: 'user', content: 'Jawabanmu terpotong karena batas token. Lanjutkan PERSIS dari titik terakhir jawaban di atas, tanpa mengulang dan tanpa kata pembuka, lalu selesaikan dengan ringkas.' });
    }
    if (!utuh.trim()) throw new Error('Groq jawaban kosong');
    return utuh;
}

// Pengembang (31 Des 2026, inferway 1 Jan 2027): rantai otak teks NVIDIA
// (utama) -> Groq -> inferway -> (pemanggil jatuh ke Gemini). Tanpa key
// provider mana pun, perilaku persis seperti sebelumnya.
async function tanyaOtakTeks(prompt, maxTokens, modeSuruh, onParsial = null, flagship = false, unc = false) {
    // Hueza Unc (1 Jan 2027): mode yang dinyalakan user langsung ke
    // model uncensored Inferway, bukan cadangan. GLM 5.4 Uncensored
    // dulu; ditolak provider (mis. 402) turun ke Qwen4 35B
    // Uncensored. Dua-duanya gagal = LEMPAR error: model lain tidak
    // boleh mengambil alih diam-diam (protes Hapis: chat panjang
    // tiba-tiba berganti Hueza Flash). Pemanggil menjawab jujur
    // mode unc gagal dan menawarkan Flash.
    if (unc) {
        if (!adaKeyInferway(config)) throw new Error('key Inferway belum diisi');
        let errorTerakhir = null;
        for (const modelUnc of [uncModul.MODEL_UNC_UTAMA, uncModul.MODEL_UNC_CADANGAN]) {
            try {
                const hasil = await tanyaInferway(prompt, maxTokens, { config, model: modelUnc, timeoutMs: 45000, onParsial, abaikanPutus: true });
                return { ...hasil, unc: true, uncModel: modelUnc };
            } catch (e) { errorTerakhir = e; console.log(`Hueza Unc ${modelUnc} gagal:`, e.message); kesehatan.catatError('inferway-unc', e); }
        }
        throw new Error('Inferway tidak menjawab' + (errorTerakhir ? ' (' + errorTerakhir.message + ')' : ''));
    }
    // Hueza Ultra (1 Jan 2027): model NVIDIA sama, thinking dinyalakan,
    // batas tunggu longgar karena memang mikir lebih dalam. Gagal =
    // jatuh ke rantai biasa (Hueza Flash), jatah tidak hangus.
    if (flagship && adaKeyNvidia(config)) {
        try {
            const hasil = await tanyaNvidia(prompt, maxTokens, { config, timeoutMs: 45000, onParsial, thinking: true });
            return { ...hasil, flagship: true };
        } catch (e) { console.log('Hueza Ultra gagal, jatuh ke Hueza Flash:', e.message); kesehatan.catatError('nvidia-flagship', e); }
    }
    if (adaKeyNvidia(config)) {
        try {
            // Batas tunggu pendek (1 Jan 2027, dari data log: median
            // NVIDIA 1,2 dtk): obrolan 5 detik, perintah aksi 15 detik.
            // Lewat itu langsung Groq, jawaban tidak boleh menggantung.
            return await tanyaNvidia(prompt, maxTokens, { config, timeoutMs: modeSuruh ? 15000 : 5000, onParsial });
        } catch (e) { console.log('NVIDIA gagal, jatuh ke Groq:', e.message); kesehatan.catatError('nvidia', e); }
    }
    try {
        const teks = await tanyaGroq(prompt, maxTokens, modeSuruh ? 15000 : 10000, onParsial);
        return { text: teks, model: 'groq-gpt-oss-120b' };
    } catch (e) {
        // inferway (1 Jan 2027): sesudah Groq, sebelum Gemini. Belum terukur,
        // jadi hanya jalur cadangan; tanpa key perilaku lama persis.
        if (!adaKeyInferway(config)) throw e;
        console.log('Groq gagal, jatuh ke inferway:', e.message); kesehatan.catatError('groq', e);
        return await tanyaInferway(prompt, maxTokens, { config, timeoutMs: modeSuruh ? 15000 : 10000, onParsial });
    }
}

// Jawaban mengalir (1 Jan 2027): tampilkan teks yang tumbuh di embed
// yang sama dengan jawaban final. Aturan aman:
// - pesan parsial baru dibuat setelah teks aman >=300 karakter
//   (jawaban pendek/[CARI:...] tidak pernah kedip tampil);
// - edit maksimal 1x per 1,2 detik dan hanya kalau tumbuh >=80 char;
// - teks parsial disaring mantra + kerahasiaan sebelum tampil;
// - final selalu teks utuh persis seperti sebelumnya; kalau edit
//   gagal, pemanggil fallback kirim biasa (jawaban tidak hilang).
// Catatan jawaban parsial yang sedang tampil (1 Jan 2027): kalau
// proses mati di tengah streaming, startup tahu pesan parsial mana
// yang menggantung dan pesan pemicu mana yang harus diulang sekali,
// supaya tidak ada jawaban berhenti di tengah kalimat selamanya.
const FILE_TERPUTUS = path.join(__dirname, 'jawaban-terputus.json');
function bacaTerputus() {
    try { const d = JSON.parse(fs.readFileSync(FILE_TERPUTUS, 'utf8')); return Array.isArray(d) ? d : []; }
    catch (_) { return []; }
}
function simpanTerputus(daftar) {
    try {
        const tmp = FILE_TERPUTUS + '.tmp';
        fs.writeFileSync(tmp, JSON.stringify(daftar));
        fs.renameSync(tmp, FILE_TERPUTUS);
    } catch (e) { console.log('Simpan catatan terputus gagal:', e.message); }
}
function catatTerputus(pemicuId, channelId, parsialId) {
    const daftar = bacaTerputus().filter(x => x.pemicuId !== pemicuId);
    daftar.push({ pemicuId, channelId, parsialId, sejak: Date.now() });
    simpanTerputus(daftar.slice(-20));
}
function hapusTerputus(pemicuId) {
    const daftar = bacaTerputus();
    const sisa = daftar.filter(x => x.pemicuId !== pemicuId);
    if (sisa.length !== daftar.length) simpanTerputus(sisa);
}

function buatPengalir(message) {
    let pesan = null;
    let terakhirEdit = 0;
    let teksTampil = '';
    let pending = null;
    let timer = null;
    let selesai = false;
    // Pengembang (1 Jan 2027): kunci kirim. Tanpa ini, potongan stream
    // yang datang selagi reply pertama masih terbang semuanya melihat
    // pesan==null dan masing-masing membuat pesan baru = spam embed
    // (kejadian nyata di DM owner). Selama satu kirim/edit berjalan,
    // potongan berikutnya hanya menimpa pending.
    let sedangKirim = false;
    let finalDikirim = false;
    const embedParsial = (teks) => new EmbedBuilder().setColor('#2b2d31')
        .setAuthor({ name: 'Hueza AI', iconURL: client.user.displayAvatarURL() })
        .setDescription(mengalir.tampilanParsial(teks).slice(0, 4096))
        .setFooter({ text: 'AI Mode' }).setTimestamp();
    async function tampilkan(teks) {
        if (selesai || sedangKirim) { if (!selesai) pending = teks; return; }
        sedangKirim = true;
        try {
            if (!pesan) {
                pesan = await message.reply({ embeds: [embedParsial(teks)] });
                // Parsial mendarat setelah final terkirim (balapan REST):
                // hapus parsialnya, satu pemicu = satu pesan bot.
                if (finalDikirim) {
                    const terlambat = pesan; pesan = null;
                    await terlambat.delete().catch(() => {});
                    console.log('Parsial terlambat dihapus (final sudah terkirim):', terlambat.id);
                    return;
                }
                catatTerputus(message.id, message.channel.id, pesan.id);
            } else {
                await pesan.edit({ embeds: [embedParsial(teks)] });
            }
            teksTampil = teks;
            terakhirEdit = Date.now();
        } catch (e) {
            // Edit/kirim parsial gagal: matikan pengalir, final dikirim
            // biasa oleh pemanggil. Pesan parsial yang terlanjur ada
            // dibiarkan; final tetap datang (tidak hilang).
            console.log('Pengalir gagal, fallback kirim biasa:', e.message);
            selesai = true;
            pending = null;
            if (timer) { clearTimeout(timer); timer = null; }
        } finally {
            sedangKirim = false;
            // Tampilkan potongan terbaru yang antre selama kirim tadi,
            // sekali saja dan hanya kalau tumbuh cukup.
            if (!selesai && pending && pending.length - teksTampil.length >= 80) {
                const t = pending; pending = null;
                const jeda = 1200 - (Date.now() - terakhirEdit);
                if (jeda <= 0) tampilkan(t);
                else if (!timer) {
                    timer = setTimeout(() => {
                        timer = null;
                        if (pending && !selesai) { const t2 = pending; pending = null; tampilkan(t2); }
                    }, jeda);
                    pending = t;
                } else pending = t;
            } else if (!selesai) pending = null;
        }
    }
    return {
        get pesan() { return pesan; },
        // Dipanggil provider tiap potongan token (teks kumulatif mentah).
        terima(teksMentah) {
            if (selesai) return;
            const aman = penjagaOwner.saringTeks(mengalir.saringParsial(teksMentah)).trim();
            if (aman.length < 300) return;
            if (aman.length - teksTampil.length < 80 && pesan) return;
            pending = aman;
            const jeda = 1200 - (Date.now() - terakhirEdit);
            if (!pesan || jeda <= 0) {
                const t = pending; pending = null;
                tampilkan(t);
            } else if (!timer) {
                timer = setTimeout(() => {
                    timer = null;
                    if (pending && !selesai) { const t = pending; pending = null; tampilkan(t); }
                }, jeda);
            }
        },
        // Async: tunggu kirim/edit parsial yang masih terbang selesai
        // dulu, supaya parsial tidak mendarat SETELAH edit final dan
        // menimpa jawaban utuh dengan teks setengah jadi.
        async berhenti() {
            selesai = true;
            if (timer) { clearTimeout(timer); timer = null; }
            pending = null;
            // Tunggu parsial yang masih terbang mendarat supaya final
            // mengedit pesan yang sama, bukan membuat pesan kedua
            // (kejadian nyata: parsial 303 char + final terpisah).
            const batas = Date.now() + 20000;
            while (sedangKirim && Date.now() < batas) await new Promise(r => setTimeout(r, 50));
        },
        tandaiFinal() { finalDikirim = true; },
    };
}


// Pengembang (31 Des 2026): welcome member baru + leveling XP.
client.on('guildMemberAdd', async (member) => {
    try {
        const channel = member.guild.systemChannel || member.guild.channels.cache.find(c => c.type === ChannelType.GuildText && /welcome|selamat|umum|general|ngobrol/.test(c.name));
        if (channel) {
            const embed = new EmbedBuilder().setTitle('👋 Selamat Datang!').setDescription(`Halo <@${member.id}>, selamat datang di **${member.guild.name}**!\n\nKenalan dulu yuk. Kalau butuh apa-apa, panggil aku pakai \`-ai\` — aku bisa ngobrol, bikin gambar, klasemen bola, sampai setup server.`).setThumbnail(member.user.displayAvatarURL()).setColor(0x57f287).setFooter({ text: `Member ke-${member.guild.memberCount}` }).setTimestamp();
            await channel.send({ content: `<@${member.id}>`, embeds: [embed] });
        }
    } catch (e) { console.log('Welcome gagal:', e.message); }
});

// Cache antispam.json per mtime: tidak di-parse di setiap pesan guild.
let cacheAntispam = { mtimeMs: -1, data: {} };
function bacaAntispam() {
    try {
        const berkas = __dirname + '/antispam.json';
        const mtimeMs = fs.statSync(berkas).mtimeMs;
        if (cacheAntispam.mtimeMs !== mtimeMs) {
            cacheAntispam = { mtimeMs, data: JSON.parse(fs.readFileSync(berkas, 'utf8')) };
        }
    } catch (_) {}
    return cacheAntispam.data;
}

// Pembungkus: typing indicator diperbarui tiap 8 detik selama pesan
// diproses (Discord mematikannya setelah ~10 detik), dan selalu
// berhenti saat handler selesai — termasuk semua jalur return.
async function tanganiPesan(message) {
    const mulaiMs = Date.now();
    try {
        return await tanganiPesanInti(message);
    } catch (e) {
        message.__gagal = true;
        throw e;
    } finally {
        // Fase 1: statistik agregat saja (nama fitur + latensi), isi
        // pesan tidak disimpan. Pesan non-pemicu tidak dihitung.
        if (message.__fitur) fase1.catat(message.__fitur, !message.__gagal, Date.now() - mulaiMs);
        // Handler tuntas (termasuk error yang sudah ditangani di dalam):
        // pesan ini selesai, tidak boleh dijawab ulang. Kalau proses
        // mati sebelum baris ini, klaim tertinggal dan startup
        // mengulanginya sekali.
        if (message.__diklaim) fase1.tandaiSelesai(message.id);
        if (message.__timerTyping) { clearInterval(message.__timerTyping); message.__timerTyping = null; }
    }
}

async function tanganiPesanInti(message) {
    if (message.author.bot) return;
    if (message.guild && !message.__dariWeb) {
        try {
            const data = bacaAntispam();
            if (data[message.guild.id]) {
                const spamLink = /(discord\.gg\/|free nitro|nitro gratis|steamcommunity\.com\/gift|bit\.ly|tinyurl)/i.test(message.content);
                const berulang = message.content.length > 5 && global.__pesanTerakhir?.[message.author.id] === message.content;
                global.__pesanTerakhir = global.__pesanTerakhir || {};
                global.__pesanTerakhir[message.author.id] = message.content;
                if (spamLink || berulang) {
                    await message.delete().catch(() => {});
                    global.__pelanggaran = global.__pelanggaran || {};
                    const kunci = message.guild.id + ':' + message.author.id;
                    global.__pelanggaran[kunci] = (global.__pelanggaran[kunci] || 0) + 1;
                    if (global.__pelanggaran[kunci] >= 3 && message.author.id !== message.guild.ownerId) {
                        global.__pelanggaran[kunci] = 0;
                        await message.member.timeout(10 * 60 * 1000, 'Anti-spam HuezaAI').catch(() => {});
                        await message.channel.send(`🛡️ <@${message.author.id}> di-timeout 10 menit karena spam berulang.`).catch(() => {});
                    }
                    return;
                }
            }
        } catch (_) {}
    }
    if (message.guild && !message.content.startsWith('-ai')) {
        const naik = komunitas.tambahXP(message.guild.id, message.author.id, message.author.username);
        if (naik) { const embed = new EmbedBuilder().setTitle('🎉 Naik Level!').setDescription(`<@${message.author.id}> sekarang **Level ${naik}**! Terus aktif ya.`).setThumbnail(message.author.displayAvatarURL()).setColor(0xfee75c).setTimestamp(); message.channel.send({ embeds: [embed] }).catch(() => {}); }
    }
    if (message.guild && message.content.length < 60 && (ruteCepat(message.content.replace(/^-ai\s+/i, ''), {}) || {}).intent === 'LEVEL') {
        const saya = komunitas.xpPengguna(message.guild.id, message.author.id);
        const level = Math.floor(Math.sqrt(saya.xp / 100));
        const embed = new EmbedBuilder().setTitle('⭐ Level Kamu di ' + message.guild.name).setDescription(`<@${message.author.id}> — **Level ${level}** (${saya.xp} XP) di server ini`).setThumbnail(message.author.displayAvatarURL()).setColor(0xfee75c).setTimestamp();
        return message.reply({ embeds: [embed] });
    }
    if (message.guild && message.content.length < 60 && (ruteCepat(message.content.replace(/^-ai\s+/i, ''), {}) || {}).intent === 'LEADERBOARD') {
        const papan = komunitas.leaderboard(message.guild.id);
        if (!papan) return message.reply('Belum ada data XP. Ngobrol dulu yuk!'); const embed = new EmbedBuilder().setTitle('🏆 Leaderboard Member Aktif').setDescription(papan).setColor(0xfee75c).setFooter({ text: 'XP khusus server ini, tidak nyampur server lain' }).setTimestamp(); return message.reply({ embeds: [embed] });
    }
    if (message.content.length < 40 && (message.content.startsWith('-ai') || message.reference) && (ruteCepat(message.content.replace(/^-ai\s+/i, ''), {}) || {}).intent === 'KUIS') {
        try {
            const resp = await ai.models.generateContent({ model: 'gemini-3.5-flash-lite', contents: 'Buat 1 soal kuis pengetahuan umum seru dalam bahasa Indonesia dengan 4 pilihan A B C D. Format: soal, pilihan, lalu baris terakhir persis "JAWABAN: X".', config: { maxOutputTokens: 400 } });
            const teks = resp.text || '';
            const jawaban = (teks.match(/JAWABAN:\s*([A-D])/i) || [])[1];
            const embedKuis = new EmbedBuilder().setTitle('🧠 Kuis!').setDescription(teks.replace(/JAWABAN:.*$/im, '').trim()).setColor(0x5865f2).setFooter({ text: 'Jawab dengan huruf A/B/C/D • 30 detik' }).setTimestamp(); await message.reply({ embeds: [embedKuis] });
            if (jawaban) {
                const filter = m => !m.author.bot && /^[A-D]$/i.test(m.content.trim());
                const terkumpul = await message.channel.awaitMessages({ filter, max: 1, time: 30000 }).catch(() => null);
                const pertama = terkumpul && terkumpul.first();
                if (pertama) await message.channel.send(pertama.content.trim().toUpperCase() === jawaban.toUpperCase() ? `🎉 Benar, <@${pertama.author.id}>! Jawabannya **${jawaban.toUpperCase()}**.` : `❌ Salah, <@${pertama.author.id}>. Jawaban benarnya **${jawaban.toUpperCase()}**.`);
                else await message.channel.send(`⏰ Waktu habis! Jawaban benarnya **${jawaban.toUpperCase()}**.`);
            }
        } catch (e) { console.log('Kuis gagal:', e.message); }
        return;
    }

    const isDM = message.channel.type === ChannelType.DM;
    const isAIPrefix = message.content.toLowerCase().startsWith('-ai ');

    const adaPesanSuara = message.attachments.some(a => (a.contentType || '').startsWith('audio/') || /\.(ogg|mp3|wav|m4a|opus)$/i.test(a.name || ''));
    // Pengembang (31 Des 2026): membalas (reply) pesan bot juga memicu AI.
    let pesanDibalas = null;
    if (message.reference && message.reference.messageId) {
        try { pesanDibalas = await message.channel.messages.fetch(message.reference.messageId); } catch (_) {}
    }
    const replyKeBot = !!(pesanDibalas && pesanDibalas.author.id === client.user.id);
    // Mode unc nempel (1 Jan 2027): user yang menyalakan mode unc di
    // channel ini pesannya berikutnya dijawab terus (tanpa -ai pun)
    // sampai dia mematikan/mengganti mode. User lain tidak terpengaruh.
    const kunciModeUnc = uncModul.kunciMode({ guildId: message.guild ? message.guild.id : null, channelId: message.channel.id, userId: message.author.id });
    const uncNempel = modeUnc.aktif(kunciModeUnc);
    if (!isDM && !isAIPrefix && !adaPesanSuara && !replyKeBot && !uncNempel) return;
    // Fase 1 anti-dobol: pesan pemicu yang sudah ditangani sebelum
    // restart/ganti mesin tidak dijawab lagi.
    if (!message.__dariWeb && !fase1.klaimPesan(message.id)) {
        console.log('Pesan dobel dilewati (sudah ditangani sebelum restart):', message.id);
        return;
    }
    if (!message.__dariWeb) message.__diklaim = true;
    message.__fitur = adaPesanSuara ? 'PESAN_SUARA' : 'CHAT';

    const userId = message.author.id;
    let actualMessage = (isAIPrefix ? message.content.substring(4).trim() : message.content.trim()).replace(/^<@!?\d+>\s*/, '');
    if (!actualMessage && !adaPesanSuara) return;

    // Mode unc nempel (1 Jan 2027): sekali dinyalakan user di
    // channel/DM ini, pesan berikutnya tetap unc sampai dimatikan
    // ("mode unc matikan") atau diganti mode ("mode flash ...",
    // "flagship: ..."). Akses unc wajib frasa menyalakan ("mode unc
    // nyalakan/aktif/on", "nyalakan mode uncensored"); "unc:" polos
    // bukan pemicu. Urutan cek: mati -> flash -> flagship -> nyala
    // unc -> nempel dari sebelumnya.
    let mintaFlagship = false;
    let mintaUnc = false;
    if (!adaPesanSuara) {
        const tanpaBatas = penjagaOwner.adalahOwner(userId);
        const deteksiMati = uncModul.deteksiMatikanUnc(actualMessage);
        if (deteksiMati.mati) {
            modeUnc.matikan(kunciModeUnc);
            if (deteksiMati.hanyaPemicu) return message.reply(uncModul.teksMati());
            actualMessage = deteksiMati.sisa;
        } else {
            const deteksiFlash = uncModul.deteksiFlash(actualMessage);
            if (deteksiFlash.flash) {
                modeUnc.matikan(kunciModeUnc);
                if (deteksiFlash.hanyaPemicu) return message.reply(uncModul.teksMati());
                actualMessage = deteksiFlash.sisa;
            } else {
                // Hueza Ultra: pemicu di awal pesan ("flagship: ...",
                // "pakai flagship ...") dicopot, sisanya pertanyaan
                // aslinya. Pemicu saja = bantuan + sisa jatah. Memakai
                // Ultra = mengganti mode, mode unc nempel dimatikan.
                const deteksiUltra = flagshipModul.deteksiFlagship(actualMessage);
                if (deteksiUltra.hanyaPemicu) {
                    return message.reply(flagshipModul.teksBantuan(tanpaBatas ? null : jatahFlagship.sisa(userId), tanpaBatas));
                }
                if (deteksiUltra.flagship) {
                    mintaFlagship = true;
                    modeUnc.matikan(kunciModeUnc);
                    actualMessage = deteksiUltra.sisa;
                } else {
                    const deteksiUnc = uncModul.deteksiUnc(actualMessage);
                    if (deteksiUnc.unc) {
                        modeUnc.nyalakan(kunciModeUnc);
                        if (deteksiUnc.hanyaPemicu) {
                            return message.reply(uncModul.teksMenyala(tanpaBatas ? null : jatahUnc.sisa(userId), tanpaBatas));
                        }
                        mintaUnc = true;
                        actualMessage = deteksiUnc.sisa;
                    } else if (uncNempel) {
                        mintaUnc = true;
                        modeUnc.sentuh(kunciModeUnc);
                    }
                }
            }
        }
    } else if (uncModul.deteksiUnc(actualMessage).unc) {
        // Menyalakan mode unc sambil kirim pesan suara: mode dinyalakan,
        // tapi audio ini tidak didengar model unc teks.
        modeUnc.nyalakan(kunciModeUnc);
        const tanpaBatas = penjagaOwner.adalahOwner(userId);
        return message.reply(uncModul.teksMenyala(tanpaBatas ? null : jatahUnc.sisa(userId), tanpaBatas) + '\nPesan suaramu barusan nggak kudengar karena model unc teks saja; ketik pertanyaannya ya.');
    } else if (uncNempel) {
        // Pesan suara saat mode unc nyala: model unc teks tidak bisa
        // mendengar audio. Jujur + tawarkan Flash, jangan diam-diam
        // dijawab model lain.
        return message.reply('⚠️ Mode **Hueza Unc** lagi nyala di sini, tapi model uncensored-nya teks saja, nggak bisa mendengar pesan suara. Mode unc tetap nyala.\nKetik pertanyaannya, atau kalau mau pesan suara dijawab **Hueza Flash**, matikan dulu mode unc pakai `-ai mode unc matikan`.');
    }

    // =================================================================
    // RADAR DM (MEMANTAU SELURUH OBROLAN DM KE CONSOLE WISPBYTE)
    // =================================================================
    if (isDM) {
        console.log(`\n📩 [DM MASUK] Dari: ${message.author.username} (ID: ${userId})`);
        console.log(`💬 Pesan: ${actualMessage}`);
    }
    // Audit ringan: catat perintah pengguna ke file, diputar maks 500 baris.
    try {
        const fs = require('fs');
        const fileAudit = __dirname + '/audit.log';
        const baris = `${new Date().toISOString()} | ${message.guild ? message.guild.name + '/' + message.channel.name : 'DM'} | ${message.author.username} (${userId}) | ${actualMessage.slice(0, 200)}\n`;
        fs.appendFileSync(fileAudit, baris);
        // Rotasi hanya tiap 50 baris (dulu seluruh file dibaca tiap pesan).
        global.__auditHitung = (global.__auditHitung || 0) + 1;
        if (global.__auditHitung >= 50) {
            global.__auditHitung = 0;
            const isi = fs.readFileSync(fileAudit, 'utf8').split('\n');
            if (isi.length > 600) fs.writeFileSync(fileAudit, isi.slice(-500).join('\n'));
        }
    } catch (_) {}

    if (!message.__dariWeb && aiCooldowns.has(userId) && Date.now() < aiCooldowns.get(userId)) {
        return message.reply({ content: `⏳ Mohon tunggu sebentar sebelum mengirim pesan lagi.` });
    }
    aiCooldowns.set(userId, Date.now() + 2500);
    await message.channel.sendTyping().catch(() => {});
    message.__timerTyping = setInterval(() => { message.channel.sendTyping().catch(() => {}); }, 8000);

    // Pengembang (1 Jan 2027): ingatan janji/rencana per user per server
    // (DM scope sendiri). Daftar/hapus deterministik; rencana bertanggal
    // jelas dari obrolan disimpan dan diingatkan otomatis.
    const scopeRencana = message.guild ? message.guild.id : 'dm';
    let rencanaInfo = '';
    if (/^(daftar|lihat|cek)\s+(rencana|jadwal|janji)(ku| saya)?\b/i.test(actualMessage) || /^rencanaku\b/i.test(actualMessage)) {
        clearInterval(message.__timerTyping);
        const daftar = rencanaModul.daftarRencana(userId, scopeRencana);
        if (!daftar.length) return message.reply('📌 Kamu belum punya rencana tersimpan di sini. Cerita aja mis. "besok jam 7 aku ujian", nanti kuingatkan.');
        const baris = daftar.map((r, i) => `${i + 1}. **${r.teks}** — ${rencanaModul.formatWaktu(r.waktuMs)}`);
        return message.reply(`📌 Rencanamu di sini:\n${baris.join('\n')}\nHapus pakai: \`-ai hapus rencana <nomor>\``);
    }
    const mHapusRencana = actualMessage.match(/^hapus\s+rencana\s+(\d+)\b/i);
    if (mHapusRencana) {
        clearInterval(message.__timerTyping);
        const terhapus = rencanaModul.hapusRencana(userId, scopeRencana, parseInt(mHapusRencana[1], 10));
        return message.reply(terhapus ? `🗑️ Rencana dihapus: **${terhapus.teks}**` : '📌 Nomor rencananya nggak ketemu. Cek pakai `-ai daftar rencanaku`.');
    }
    try {
        const terdeteksi = rencanaModul.parseRencana(actualMessage);
        if (terdeteksi) {
            const tersimpan = rencanaModul.tambahRencana({ userId, scope: scopeRencana, channelId: message.channel.id, ...terdeteksi });
            if (tersimpan) {
                console.log('Rencana tersimpan:', rencanaModul.formatWaktu(tersimpan.waktuMs), tersimpan.teks.slice(0, 60));
                rencanaInfo = `\n[SISTEM]: Rencana pengguna di atas sudah tersimpan dan akan diingatkan otomatis (${rencanaModul.formatWaktu(tersimpan.waktuMs)}). Sebutkan singkat di balasanmu bahwa rencananya dicatat dan akan diingatkan.`;
            }
        }
    } catch (e) { console.log('Deteksi rencana gagal:', e.message); }

    // Pengembang (31 Des 2026): konteks percakapan channel ini. 40 pesan
    // terakhir dibaca (tanpa AI): 14 terbaru utuh, yang lama jadi bahan
    // ringkasan berjalan per channel. Konteks dikunci per guild+channel
    // (DM per channel DM), tidak bocor ke tempat lain.
    const kunciKonteks = konteksModul.kunciKonteks(message);
    let transkrip = { lama: [], terbaru: [], peserta: [] };
    let semuaIdKonteks = [];
    try {
        const pesanKanal = await message.channel.messages.fetch({ limit: konteksModul.AMBIL_PESAN });
        const kronologis = [...pesanKanal.values()].reverse().filter(m => m.id !== message.id);
        semuaIdKonteks = kronologis.map(m => m.id);
        transkrip = konteksModul.susunTranskrip(kronologis, { botId: client.user.id, penjaga: penjagaOwner });
    } catch (e) { console.log('Gagal ambil konteks channel:', e.message); }
    const ringkasanTersimpan = penyimpanKonteks.ambil(kunciKonteks);
    const konteksSingkatRouter = konteksModul.konteksSingkat({
        ringkasan: ringkasanTersimpan && ringkasanTersimpan.ringkasan,
        terbaru: transkrip.terbaru,
    });

    // Pengembang (31 Des 2026): router maksud. Perintah eksplisit jalur
    // cepat tanpa AI; ambigu dibaca AI klasifikasi ringan dulu; tanpa
    // sinyal fitur = ngobrol. Semua handler di bawah digerbangi intent
    // ini, jadi kata kunci nyantol tidak lagi menembak fitur salah.
    // Router ikut membaca konteks: "yang tadi gimana?" dan parameter
    // rujukan (kota/liga/lagu dari obrolan sebelumnya) dipahami.
    const rute = adaPesanSuara
        ? { intent: 'AKSI_SERVER', params: {}, sumber: 'suara' }
        : await tentukanRute(actualMessage, {
            idsDisebut: [...message.mentions.users.values()].filter(u => u.id !== client.user.id).map(u => u.id),
            adaLampiran: message.attachments.size > 0,
            adaMention: message.mentions.users.size > 0,
            konteksSingkat: konteksSingkatRouter,
            timeoutMs: 2500,
        }, async (prompt) => {
            // Klasifikasi lewat NVIDIA (terukur jauh lebih cepat dari
            // Gemini yang kuotanya sering habis), Gemini cadangan.
            if (adaKeyNvidia(config)) {
                try { return (await tanyaNvidia(prompt, 60, { config, timeoutMs: 2500 })).text; }
                catch (_) { /* jatuh ke Gemini */ }
            }
            const k = await ai.models.generateContent({ model: 'gemini-3.5-flash-lite', contents: prompt, config: { maxOutputTokens: 60 } });
            return k.text;
        });
    const intent = rute.intent;
    message.__fitur = intent || 'CHAT';
    console.log('🧭 Rute:', intent, '(' + rute.sumber + ')', JSON.stringify(rute.params), '-', actualMessage.slice(0, 80));

    // Pengembang (31 Des 2026): countdown fleksibel, video MP4 lokal.
    // Target menyesuaikan permintaan: durasi ("10 menit"), tahun baru
    // ("2028"), atau tanggal/jam ("besok jam 7"). Tanpa argumen = tahun
    // baru berikutnya.
    if (intent === 'COUNTDOWN') {
        const pilihan = countdown.parseCountdown(actualMessage);
        if (!pilihan.valid) return message.reply(pilihan.pesan);
        // Video berdetak tiap detik menemani embed statis; lampiran
        // diganti tiap ~60 detik, embed tidak diedit per detik
        // (edit berkala merusak gambar di klien Discord).
        const live = countdown.bisaLive();
        const sisaAwal = pilihan.target - Date.now();
        const opsiEmbed = { live };
        try {
            if (live) {
                // Video per-detik: render untuk batas detik WIB beberapa
                // detik ke depan, kirim tepat di batas itu supaya angka
                // video dan embed selaras sejak detik pertama.
                const perkiraanRender = 1500 + Math.min(65, Math.ceil(sisaAwal / 1000) + 2) * 55;
                const mulaiPada = countdown.batasDetikBerikut(Date.now() + perkiraanRender);
                const hasil = await countdown.buatVideoLive(mulaiPada, pilihan);
                const tunggu = mulaiPada - Date.now();
                if (tunggu > 0) await new Promise(r => setTimeout(r, tunggu));
                const lampiran = new AttachmentBuilder(hasil.video, { name: pilihan.namaFile });
                const terkirim = await message.reply({ embeds: [countdown.embedCountdown(EmbedBuilder, Date.now(), pilihan, opsiEmbed)], files: [lampiran] });
                countdown.mulaiCountdownLive(terkirim, EmbedBuilder, pilihan, { AttachmentBuilder, gifMulaiPada: hasil.mulaiPada, gifBerakhirPada: hasil.berakhirPada });
                return terkirim;
            }
            const video = await countdown.buatVideoCountdown(Date.now(), pilihan);
            const lampiran = new AttachmentBuilder(video, { name: pilihan.namaFile });
            return await message.reply({ embeds: [countdown.embedCountdown(EmbedBuilder, Date.now(), pilihan, opsiEmbed)], files: [lampiran] });
        } catch (e) {
            console.log('Gagal countdown:', e.message);
            const terkirim = await message.reply({ embeds: [countdown.embedCountdown(EmbedBuilder, Date.now(), pilihan, { ...opsiEmbed, urlGambar: null })] });
            if (live) countdown.mulaiCountdownLive(terkirim, EmbedBuilder, pilihan, { AttachmentBuilder });
            return terkirim;
        }
    }


    // Pengembang (31 Des 2026): video lirik multi-gaya langsung tanpa AI.
    // "-ai video lirik v6 tema hitam durasi 3: baris 1 | baris 2",
    // gaya v1-v7 (karaoke/neon/minimalis/retro/sinematik/pop/lofi),
    // tema hitam/putih, durasi detik per baris, duet dua penyanyi,
    // foto latar dari lampiran. Render lokal, narasi + musik sintetis.
    if (intent === 'VIDEO_LIRIK') {
        const minta = deteksiVideoLirik(actualMessage) || { gaya: 'karaoke', baris: [] };
        if (!minta.baris.length)
            return message.reply('🎬 Video lirik gaya: **v1** karaoke, **v2** neon, **v3** minimalis, **v4** retro, **v5** sinematik, **v6** pop, **v7** lofi. Bisa tambah `tema hitam`/`tema putih`, `durasi 3` (detik per baris), `duet Nama1 & Nama2`, atau `foto` + lampirkan foto buat latar. Contoh: `-ai video lirik v6 tema hitam durasi 3: halo dunia | selamat malam` (maks 6 baris, pisahkan pakai `|`).');
        const lampiranFoto = [...message.attachments.values()]
            .find(a => (a.contentType || '').startsWith('image/') && a.size <= 8 * 1024 * 1024);
        if (minta.foto && !lampiranFoto)
            return message.reply('🎬 Gaya foto butuh foto latar: lampirkan fotonya bareng perintah, mis. `-ai video lirik foto: halo dunia | selamat malam` + foto.');
        try {
            await message.channel.sendTyping().catch(() => {});
            let fotoBuffer = null;
            if (lampiranFoto) {
                const resFoto = await fetch(lampiranFoto.url);
                if (!resFoto.ok) throw new Error('unduh foto HTTP ' + resFoto.status);
                fotoBuffer = Buffer.from(await resFoto.arrayBuffer());
            }
            const buf = await buatVideo(minta.baris, minta.gaya, {
                tema: minta.tema, durasiBaris: minta.durasiBaris,
                duet: minta.duet, fotoBuffer,
            });
            console.log('🎬 Video lirik gaya', minta.gaya, minta.tema || '', minta.duet ? 'duet ' + minta.duet.join(' & ') : '', fotoBuffer ? 'foto' : '', '-', minta.baris.length, 'baris,', buf.length, 'byte');
            const label = [minta.gayaDiminta || minta.gaya, minta.tema ? 'tema ' + minta.tema : '', minta.duet ? 'duet ' + minta.duet.join(' & ') : '', fotoBuffer ? 'foto latar' : ''].filter(Boolean).join(', ');
            return message.reply({ content: `🎬 Video lirik **${label}** jadi!`, files: [new AttachmentBuilder(buf, { name: `hueza-video-${minta.gaya}.mp4` })] });
        } catch (e) {
            console.log('Gagal buat video lirik:', e.message);
            return message.reply('🎬 Videonya gagal dibuat, coba lagi sebentar ya.');
        }
    }

    // Pengembang (31 Des 2026): permintaan lagu langsung ke Spotify,
    // sebelum klasifikasi maksud dan web search berita. "search Dahlia -
    // Sadewok" tidak boleh jadi karangan berita viral.
    const kueriLagu = intent === 'LAGU' ? (rute.params.kueri || deteksiPermintaanLagu(actualMessage)) : null;
    if (kueriLagu) {
        try {
            const lagu = await cariLagu(kueriLagu);
            const menit = Math.floor((lagu.durasiMs || 0) / 60000), detik = String(Math.floor((lagu.durasiMs || 0) % 60000 / 1000)).padStart(2, '0');
            let linkYoutube = '';
            try { linkYoutube = `\nDengar full di YouTube: ${await cariYoutube(lagu.judul, lagu.artis)}`; }
            catch (e) { console.log('Gagal cari youtube:', e.message); }
            const embedLagu = new EmbedBuilder()
                .setTitle(`🎵 ${lagu.judul} — ${lagu.artis}`)
                .setDescription(`Album: ${lagu.album || '-'} • Durasi: ${menit}:${detik}\nDengar full: ${lagu.url}${linkYoutube}` + (lagu.preview ? '\nPreview 30 detik terlampir di bawah.' : ''))
                .setColor(0x1db954).setTimestamp();
            if (lagu.cover) embedLagu.setImage(lagu.cover);
            const lampiranLagu = [];
            if (lagu.preview) {
                const resPrev = await fetch(lagu.preview);
                if (resPrev.ok) lampiranLagu.push(new AttachmentBuilder(Buffer.from(await resPrev.arrayBuffer()), { name: 'preview.mp3' }));
            }
            return message.reply({ embeds: [embedLagu], files: lampiranLagu });
        } catch (e) {
            console.log('Gagal cari lagu langsung:', e.message);
            return message.reply(`🎵 Lagu "${kueriLagu}" tidak ketemu di Spotify. Coba tulis judul dan artisnya lebih lengkap, mis. \`-ai cari lagu Dahlia Sadewok\`.`);
        }
    }

    // Pengembang (31 Des 2026): cari gambar sungguhan dari internet
    // (DuckDuckGo Images, safe search strict; cadangan Wikimedia
    // Commons), dibalas galeri embed. Beda dari [GAMBAR:] buatan AI.
    if (intent === 'CARI_GAMBAR') {
        const kueriGambar = (rute.params.kueri || deteksiCariGambar(actualMessage) || '').trim();
        if (!kueriGambar) return message.reply('🖼️ Mau cari gambar apa? Contoh: `-ai cari gambar kucing lucu`');
        if (kueriDewasa(kueriGambar)) return message.reply('🖼️ Maaf, aku cuma bisa cari gambar yang aman. Coba kata kunci lain ya.');
        try {
            await message.channel.sendTyping().catch(() => {});
            const dataGambar = await cariGambar(kueriGambar);
            if (!dataGambar.hasil.length)
                return message.reply(`🖼️ Gambar "${kueriGambar}" tidak ketemu. Coba kata kunci lain, mis. \`-ai cari gambar pemandangan gunung\`.`);
            console.log('🖼️ Cari gambar:', kueriGambar, 'via', dataGambar.mesin, '-', dataGambar.hasil.length, 'gambar');
            return message.reply({ embeds: buatEmbedGaleri(EmbedBuilder, dataGambar) });
        } catch (e) {
            console.log('Gagal cari gambar:', e.message);
            return message.reply('🖼️ Pencarian gambar lagi tidak terjangkau. Coba lagi sebentar ya.');
        }
    }

    // Pengembang (31 Des 2026): info gempa langsung dari data terbuka BMKG,
    // sebelum klasifikasi maksud. "info gempa tadi pagi di Ponorogo" harus
    // dijawab data gempa, bukan profil pengirim.
    const mintaGempa = intent === 'GEMPA' ? (deteksiPermintaanGempa(actualMessage) || { lokasi: rute.params.kota || '' }) : null;
    if (mintaGempa) {
        try {
            const semua = await daftarGempa();
            if (!semua.length) throw new Error('daftar BMKG kosong');
            const cocok = semua.filter(g => cocokLokasi(g, mintaGempa.lokasi));
            const tampil = (mintaGempa.lokasi && cocok.length ? cocok : semua).slice(0, 3);
            const embedGempa = buatEmbedGempa(tampil, mintaGempa.lokasi, cocok.length > 0);
            return message.reply({ content: 'Cek lengkapnya di: https://www.bmkg.go.id/gempabumi', embeds: [embedGempa] });
        } catch (e) {
            console.log('Gagal info gempa BMKG, fallback cari web:', e.message);
            try {
                const items = await cariWeb('gempa ' + (mintaGempa.lokasi || 'indonesia') + ' hari ini');
                if (items.length) {
                    const embedCari = new EmbedBuilder()
                        .setTitle('🌍 Info Gempa' + (mintaGempa.lokasi ? ' — ' + mintaGempa.lokasi : ''))
                        .setDescription(items.slice(0, 4).map(x => `• [${x.judul}](${x.link})`).join('\n'))
                        .setColor(0xe67e22).setFooter({ text: 'Sumber: pencarian berita (BMKG tidak terjangkau)' }).setTimestamp();
                    return message.reply({ embeds: [embedCari] });
                }
            } catch (e2) { console.log('Gagal cari web gempa:', e2.message); }
            return message.reply('🌍 Maaf, data gempa BMKG lagi tidak terjangkau. Coba lagi sebentar, atau cek https://www.bmkg.go.id/gempabumi');
        }
    }

    // Pengembang (31 Des 2026): peringatan dini cuaca BMKG (feed RSS/CAP resmi).
    const mintaPeringatan = intent === 'PERINGATAN' ? (deteksiPeringatanDini(actualMessage) || { saring: rute.params.kota || '' }) : null;
    if (mintaPeringatan) {
        try {
            const items = await ambilPeringatanDini(mintaPeringatan.saring);
            if (!items.length) return message.reply('⚠️ Tidak ada peringatan dini cuaca aktif' + (mintaPeringatan.saring ? ' untuk ' + mintaPeringatan.saring : '') + ' dari BMKG saat ini. Tetap waspada ya.');
            const embedPeringatan = buatEmbedPeringatan(items, mintaPeringatan.saring);
            return message.reply({ embeds: [embedPeringatan] });
        } catch (e) {
            console.log('Gagal peringatan dini BMKG:', e.message);
            return message.reply('⚠️ Data peringatan dini BMKG lagi tidak terjangkau. Cek https://www.bmkg.go.id/cuaca/peringatan-dini-cuaca');
        }
    }

    // Pengembang (31 Des 2026): embed cuaca lengkap gaya contoh owner —
    // kondisi saat ini BMKG, peluang hujan/per jam/mingguan Open-Meteo,
    // grafik suhu lokal terlampir; sumber dilabeli jujur di footer.
    const mintaCuaca = intent === 'CUACA' ? { kota: rute.params.kota || (deteksiPermintaanCuaca(actualMessage) || {}).kota || 'ponorogo' } : null;
    if (mintaCuaca) {
        try {
            const dataCuaca = await ambilCuacaLengkap(mintaCuaca.kota);
            if (!dataCuaca) return message.reply(`🌦️ Kota "${mintaCuaca.kota}" tidak ketemu. Coba nama kota lain, mis. \`-ai cuaca di Ponorogo\`.`);
            const { embed, files } = await buatEmbedCuacaLengkap(dataCuaca);
            return message.reply({ embeds: [embed], files });
        } catch (e) {
            console.log('Gagal cuaca:', e.message);
            return message.reply('🌦️ Data cuaca lagi tidak terjangkau. Coba lagi sebentar ya.');
        }
    }

    // Pengembang (31 Des 2026): Gemini mengenali maksud pesan bebas,
    // biar fitur jalan tanpa kata kunci persis.
    if (!message.guild && ['LEVEL', 'LEADERBOARD'].includes(intent)) {
        return message.reply('⭐ Level dan leaderboard itu per server, tidak nyampur antar server. Cek di servernya ya, mis. `-ai levelku` atau `-ai leaderboard` di sana.');
    }
    if (message.guild && ['LEVEL', 'LEADERBOARD', 'KUIS', 'KLASEMEN_BOLA', 'KLASEMEN_F1', 'KURS', 'JADWAL_BOLA'].includes(intent)) {
        try {
            const maksud = intent;
            if (maksud.includes('LEVEL')) {
                const saya = komunitas.xpPengguna(message.guild.id, userId);
                const level = komunitas.levelDariXP(saya.xp);
                const embed = new EmbedBuilder().setTitle('⭐ Level Kamu di ' + message.guild.name).setDescription(`<@${userId}> — **Level ${level}** (${saya.xp} XP) di server ini`).setThumbnail(message.author.displayAvatarURL()).setColor(0xfee75c).setTimestamp();
                return message.reply({ embeds: [embed] });
            }
            if (maksud.includes('LEADERBOARD')) {
                const papan = komunitas.leaderboard(message.guild.id);
                if (!papan) return message.reply('Belum ada data XP. Ngobrol dulu yuk!');
                const embed = new EmbedBuilder().setTitle('🏆 Leaderboard Member Aktif').setDescription(papan).setColor(0xfee75c).setFooter({ text: 'XP khusus server ini, tidak nyampur server lain' }).setTimestamp();
                return message.reply({ embeds: [embed] });
            }
            if (maksud.includes('KUIS')) {
                const resp = await ai.models.generateContent({ model: 'gemini-3.5-flash-lite', contents: 'Buat 1 soal kuis pengetahuan umum seru dalam bahasa Indonesia dengan 4 pilihan A B C D. Format: soal, pilihan, lalu baris terakhir persis "JAWABAN: X".', config: { maxOutputTokens: 400 } });
                const teks = resp.text || '';
                const jawaban = (teks.match(/JAWABAN:\s*([A-D])/i) || [])[1];
                const embedKuis = new EmbedBuilder().setTitle('🧠 Kuis!').setDescription(teks.replace(/JAWABAN:.*$/im, '').trim()).setColor(0x5865f2).setFooter({ text: 'Jawab dengan huruf A/B/C/D • 30 detik' }).setTimestamp();
                await message.reply({ embeds: [embedKuis] });
                if (jawaban) {
                    const filter = m => !m.author.bot && /^[A-D]$/i.test(m.content.trim());
                    const terkumpul = await message.channel.awaitMessages({ filter, max: 1, time: 30000 }).catch(() => null);
                    const pertama = terkumpul && terkumpul.first();
                    if (pertama) await message.channel.send(pertama.content.trim().toUpperCase() === jawaban.toUpperCase() ? `🎉 Benar, <@${pertama.author.id}>! Jawabannya **${jawaban.toUpperCase()}**.` : `❌ Salah, <@${pertama.author.id}>. Jawaban benarnya **${jawaban.toUpperCase()}**.`);
                    else await message.channel.send(`⏰ Waktu habis! Jawaban benarnya **${jawaban.toUpperCase()}**.`);
                }
                return;
            }
            if (maksud.includes('KLASEMEN_BOLA') || maksud.includes('KLASEMEN_F1') || maksud.includes('KURS') || maksud.includes('JADWAL_BOLA')) {
                // Teruskan ke handler langsung di bawah dengan menyuntikkan kata pemicu.
                message.content = '-ai ' + ({ KLASEMEN_BOLA: 'klasemen liga ' + (rute.params.liga || 'inggris'), KLASEMEN_F1: 'klasemen f1', KURS: 'kurs dollar sekarang', JADWAL_BOLA: 'jadwal bola liga inggris' })[maksud] || message.content;
            }
        } catch (e) { console.log('Handler intent gagal:', e.message); }
    }

    const isAbsoluteOwner = penjagaOwner.adalahOwner(userId); 
    const isAdmin = !isDM && message.member && message.member.permissions.has(PermissionsBitField.Flags.Administrator);
    const hasGodAccess = isAbsoluteOwner || isAdmin;

    // Fase 1: statistik agregat khusus owner terverifikasi.
    if (/^(statistik|stats|statistik bot)$/i.test(actualMessage.trim())) {
        message.__fitur = 'STATISTIK';
        const teksStatistik = isAbsoluteOwner
            ? fase1.ringkasan().slice(0, 1900)
            : 'Perintah itu khusus owner terverifikasi.';
        // Pengembang (1 Jan 2027): await + log + fallback channel.send,
        // supaya kegagalan kirim tidak diam-diam (dulu reply tanpa
        // await/log, tidak kelihatan di log apakah sampai).
        try {
            await message.reply(teksStatistik);
            console.log('Statistik terkirim ke', message.author.username, isDM ? '(DM)' : '(server)');
        } catch (e) {
            console.log('Reply statistik gagal, coba channel.send:', e.message);
            try {
                await message.channel.send(teksStatistik);
                console.log('Statistik terkirim via channel.send ke', message.author.username);
            } catch (e2) {
                message.__gagal = true;
                console.log('Statistik gagal terkirim total:', e2.message);
            }
        }
        return;
    }
    // Fase 1 batas jujur voice: audio voice tidak bisa jalan dari host
    // ini (UDP terblokir, teruji 30 Des 2026). Tolak terang-terangan
    // untuk putar musik/TTS/adzan di VC; TTS file di channel teks tetap bisa.
    if (/(putar|mainkan|nyanyikan|nyanyi|ngomong|bicara|tts|adzan|musik|lagu)/i.test(actualMessage) && /(\bvc\b|voice|channel suara|di suara)/i.test(actualMessage) && !/cari lagu/i.test(actualMessage)) {
        message.__fitur = 'VOICE_AUDIO_DITOLAK';
        return message.reply('🔇 Maaf, audio di voice channel belum bisa jalan dari host tempatku tinggal sekarang (jalur suaranya terblokir), jadi aku nggak mau pura-pura bisa. Aku tetap bisa ikut nongkrong di VC, dan suara/TTS sebagai file di channel teks tetap bisa: `-ai ngomong: halo`.');
    }

    // Kerahasiaan owner: pertanyaan pencipta/owner bot selalu dialihkan,
    // siapa pun yang bertanya, termasuk owner terverifikasi sendiri.
    if (penjagaOwner.tanyaPencipta(actualMessage)) {
        return message.reply(penjagaOwner.JAWABAN_RAHASIA);
    }



    // Pengembang (31 Des 2026): rapikan channel tanpa kategori, langsung tanpa AI.
    if (!isDM && hasGodAccess && ['AKSI_SERVER', 'SETUP'].includes(intent) && /(sesuaikan|rapikan|beresin|masukkan|pindahkan)/i.test(actualMessage) && /(category|kategori)/i.test(actualMessage) && /(ga|tidak|belum|tanpa|luar)/i.test(actualMessage)) {
        const { ChannelType } = require('discord.js');
        const kategoris = [...message.guild.channels.cache.filter(c => c.type === ChannelType.GuildCategory).values()];
        const tanpa = [...message.guild.channels.cache.filter(c => c.type !== ChannelType.GuildCategory && !c.parentId).values()];
        if (!tanpa.length) return message.reply('✅ Semua channel sudah masuk kategori, nggak ada yang di luar.');
        if (!kategoris.length) return message.reply('Belum ada kategori sama sekali di server ini. Suruh aku setup dulu: `-ai setup server ini`.');
        const pilihKategori = (ch) => {
            const nama = ch.name.toLowerCase();
            const cocok = kategoris.find(k => {
                const kn = k.name.toLowerCase();
                if (ch.type === ChannelType.GuildVoice) return /voice|suara|ngobrol|mabar/.test(kn);
                if (/pengumuman|info|rules|peraturan|welcome|sambutan/.test(nama)) return /info|pengumuman|utama/.test(kn);
                if (/bot|terminal|command/.test(nama)) return /bot|terminal/.test(kn);
                if (/game|mabar|roblox|minecraft/.test(nama)) return /game|mabar/.test(kn);
                return /umum|ngobrol|chat|komunitas|santai/.test(kn);
            });
            return cocok || kategoris[0];
        };
        let pindah = 0; const gagal = [];
        for (const ch of tanpa) {
            try { await ch.setParent(pilihKategori(ch).id, { lockPermissions: false }); pindah++; }
            catch (e) { gagal.push(ch.name + ': ' + e.message); }
        }
        console.log('Rapikan kategori:', pindah, 'dipindah, gagal', gagal.length);
        return message.reply(`🧹 Beres! ${pindah} channel yang tadinya di luar kategori sudah kupindahkan ke kategori yang sesuai.` + (gagal.length ? `\nGagal: ${gagal.slice(0,5).join('; ')}` : ''));
    }

    // Pengembang (31 Des 2026): pasangkan role ke member, langsung tanpa AI.
    if (!isDM && hasGodAccess && ['AKSI_SERVER', 'SETUP'].includes(intent) && /role/i.test(actualMessage) && /(pasang|kasih|berikan|bagikan|sesuai|member|anggota|nya|dong)/i.test(actualMessage) && !/(buat|bikin|hapus|rename|ganti nama)/i.test(actualMessage)) {
        const roles = [...message.guild.roles.cache.values()].filter(r => r.name !== '@everyone' && !r.managed);
        const cariRole = (pola) => roles.find(r => pola.test(r.name.toLowerCase()));
        const roleMember = cariRole(/member|anggota|warga|penduduk/);
        const roleAdmin = cariRole(/admin|moderator|pengurus/);
        if (!roleMember && !roleAdmin) return message.reply('Role Member/Admin belum ada di server ini. Suruh aku buat dulu: `-ai buat role untuk server komunitas`.');
        try { await message.guild.members.fetch(); } catch (_) { /* pakai cache saja */ }
        let dipasang = 0, dilewati = 0;
        for (const member of message.guild.members.cache.values()) {
            if (member.user.bot) { dilewati++; continue; }
            const isAdminMember = member.permissions.has(PermissionsBitField.Flags.Administrator);
            const target = isAdminMember && roleAdmin ? roleAdmin : roleMember;
            if (!target || member.roles.cache.has(target.id)) { dilewati++; continue; }
            try { await member.roles.add(target, 'Pasang role HuezaAI'); dipasang++; await new Promise(r => setTimeout(r, 350)); }
            catch (_) { dilewati++; }
        }
        console.log('Pasang role:', dipasang, 'dipasang,', dilewati, 'dilewati');
        return message.reply(`🎭 Beres! Role sudah kupasangkan ke ${dipasang} member` + (roleAdmin ? ` (admin dapat role **${roleAdmin.name}**, member biasa **${roleMember ? roleMember.name : '-'}**)` : ` (**${roleMember.name}**)`) + `. ${dilewati} dilewati (bot/sudah punya role-nya).`);
    }

    // Pengembang (31 Des 2026): daftar server bot, KHUSUS owner asli.
    if (intent === 'DAFTAR_SERVER') {
        if (!isAbsoluteOwner) return message.reply('Perintah itu khusus owner terverifikasi.');
        const daftar = [...client.guilds.cache.values()].map((g, i) => `${i + 1}. **${g.name}** — ${g.memberCount} member (ID: ${g.id})`).join('\n');
        return message.reply(`🌐 Aku masuk di ${client.guilds.cache.size} server:\n${daftar}`);
    }

    // Pengembang (31 Des 2026): hapus seluruh isi server, KHUSUS owner server tujuan + konfirmasi nama server.
    if (/^(saya|aku|gw|gue) konfirmasi$/i.test(actualMessage.trim()) && konfirmasiHapusServer.has(userId)) {
        const pending = konfirmasiHapusServer.get(userId);
        konfirmasiHapusServer.delete(userId);
        if (Date.now() - pending.waktu > 120000) return message.reply('Konfirmasinya sudah kedaluwarsa. Ulangi perintah hapusnya.');
        const target = client.guilds.cache.get(pending.guildId);
        if (!target) return message.reply('Server tujuan sudah tidak ketemu.');
        if (userId !== target.ownerId) return message.reply('⛔ Khusus owner server itu.');
        let chHapus = 0, roleHapus = 0;
        const gagalHapus = []; for (const ch of [...target.channels.cache.values()]) { try { await ch.delete('Hapus isi server oleh owner'); chHapus++; await new Promise(r => setTimeout(r, 350)); } catch (e) { gagalHapus.push('channel ' + ch.name + ': ' + e.message); } }
        for (const r of [...target.roles.cache.values()]) { if (r.name === '@everyone' || r.managed) continue; try { await r.delete('Hapus isi server oleh owner'); roleHapus++; await new Promise(r => setTimeout(r, 350)); } catch (e) { gagalHapus.push('role ' + r.name + ': ' + e.message); } }
        console.log('Isi server dihapus:', target.name, chHapus, 'channel,', roleHapus, 'role');
        try { await message.author.send(`🧹 Server **${target.name}** sudah dikosongkan: ${chHapus} channel/kategori dan ${roleHapus} role dihapus.` + (gagalHapus.length ? `\n⚠️ ${gagalHapus.length} gagal dihapus (biasanya karena role bot di bawah role itu / kurang permission):\n` + gagalHapus.slice(0, 10).join('\n') : '')); } catch (_) {}
        return;
    }
    const cmdHapusServer = (() => {
        if (!/hapus/i.test(actualMessage) || !/(isi|seluruh|semua)/i.test(actualMessage) || !/server/i.test(actualMessage)) return null;
        const idMatch = actualMessage.match(/(\d{15,20})/);
        const konfMatch = actualMessage.match(/konfirmasi:\s*(.+)$/i);
        const namaMatch = actualMessage.match(/server\s+(?:bernama\s+)?([A-Za-z0-9 _.-]+?)(?:\s+konfirmasi:.*)?$/i);
        return [actualMessage, idMatch ? idMatch[1] : null, konfMatch ? konfMatch[1] : null, namaMatch ? namaMatch[1].trim() : null];
    })();
    if (cmdHapusServer && ['AKSI_SERVER', 'SETUP'].includes(intent)) {
        const target = cmdHapusServer[1] ? client.guilds.cache.get(cmdHapusServer[1])
            : (cmdHapusServer[3] ? [...client.guilds.cache.values()].find(g => g.name.toLowerCase() === cmdHapusServer[3].toLowerCase()) : message.guild);
        if (!target) return message.reply('Server tujuan tidak ketemu. Sebut ID server-nya, atau jalankan perintah ini di server yang mau dikosongkan.');
        if (userId !== target.ownerId) return message.reply('⛔ Perintah hapus isi server khusus owner server itu.');
        const konfirmasi = (cmdHapusServer[2] || '').trim();
        if (konfirmasi !== target.name) {
            konfirmasiHapusServer.set(userId, { guildId: target.id, waktu: Date.now() });
            return message.reply(`⚠️ Ini akan menghapus SEMUA channel, kategori, dan role di server **${target.name}** secara permanen.\nKalau yakin, balas: **saya konfirmasi** (berlaku 2 menit), atau ulangi:\n\`-ai hapus isi server ${target.id} konfirmasi: ${target.name}\``);
        }
        let chHapus = 0, roleHapus = 0; const gagalHapus = [];
        for (const ch of [...target.channels.cache.values()]) {
            try { await ch.delete('Hapus isi server oleh owner'); chHapus++; await new Promise(r => setTimeout(r, 350)); } catch (e) { gagalHapus.push('channel ' + ch.name + ': ' + e.message); }
        }
        for (const r of [...target.roles.cache.values()]) {
            if (r.name === '@everyone' || r.managed) continue;
            try { await r.delete('Hapus isi server oleh owner'); roleHapus++; await new Promise(r => setTimeout(r, 350)); } catch (e) { gagalHapus.push('role ' + r.name + ': ' + e.message); }
        }
        console.log('Isi server dihapus:', target.name, chHapus, 'channel,', roleHapus, 'role');
        try { await message.author.send(`🧹 Server **${target.name}** sudah dikosongkan: ${chHapus} channel/kategori dan ${roleHapus} role dihapus.` + (gagalHapus.length ? `\n⚠️ ${gagalHapus.length} gagal dihapus (biasanya karena role bot di bawah role itu / kurang permission):\n` + gagalHapus.slice(0, 10).join('\n') : '')); } catch (_) {}
        return;
    }

    // Pengembang (31 Des 2026): klasemen liga langsung dari ESPN.
    if (intent === 'KLASEMEN_BOLA') {
        const ligaMatch = rute.params.liga ? [null, rute.params.liga] : (actualMessage + message.content).match(/(inggris|spanyol|italia|jerman|prancis|indonesia)/i);
        try {
            const tabel = await klasemen(ligaMatch ? ligaMatch[1].toLowerCase() : 'inggris');
            const kodeLiga = { inggris: 'eng.1', spanyol: 'esp.1', italia: 'ita.1', jerman: 'ger.1', prancis: 'fra.1', indonesia: 'idn.1' }[ligaMatch ? ligaMatch[1].toLowerCase() : 'inggris'];
            const embed = new EmbedBuilder()
                .setTitle(`⚽ Klasemen Liga ${ligaMatch ? ligaMatch[1] : 'Inggris'}`)
                .setDescription('\`\`\`\n' + tabel + '\n\`\`\`')
                .setColor(0x00b0f4)
                .setFooter({ text: 'Sumber: ESPN' })
                .setTimestamp();
            return message.reply({ content: `Cek lengkapnya di: https://www.espn.com/soccer/table/_/league/${kodeLiga}`, embeds: [embed] });
        } catch (e) { console.log('Gagal klasemen:', e.message); }
    }

    // Pengembang (31 Des 2026): klasemen F1 dari ESPN.
    if (intent === 'KLASEMEN_F1') {
        try {
            const res = await fetch('https://site.api.espn.com/apis/v2/sports/racing/f1/standings', { headers: { 'User-Agent': 'Mozilla/5.0' } });
            const data = await res.json();
            const entries = data.children[0].standings.entries;
            const baris = entries.map((e, i) => {
                const stat = {}; for (const st of e.stats) stat[st.name] = st.displayValue;
                return `${i + 1}. ${e.athlete.displayName} — ${stat.championshipPts || stat.points || 0} poin`;
            }).join('\n');
            const embed = new EmbedBuilder().setTitle('🏎️ Klasemen Pembalap F1').setDescription('\`\`\`\n' + baris + '\n\`\`\`').setColor(0xe10600).setFooter({ text: 'Sumber: ESPN' }).setTimestamp();
            return message.reply({ content: 'Cek lengkapnya di: https://www.espn.com/f1/standings', embeds: [embed] });
        } catch (e) { console.log('Gagal F1:', e.message); }
    }

    // Pengembang (31 Des 2026): kurs mata uang langsung.
    if (intent === 'KURS') {
        try {
            const res = await fetch('https://api.frankfurter.dev/v1/latest?base=USD&symbols=IDR,EUR,SGD,MYR,JPY');
            const d = await res.json();
            const embed = new EmbedBuilder().setTitle('💱 Kurs Mata Uang (1 USD)').setDescription(`🇮🇩 Rupiah: Rp${d.rates.IDR.toLocaleString('id-ID')}\n🇪🇺 Euro: ${d.rates.EUR}\n🇸🇬 Dolar Singapura: ${d.rates.SGD}\n🇲🇾 Ringgit: ${d.rates.MYR}\n🇯🇵 Yen: ${d.rates.JPY}`).setColor(0x2ecc71).setFooter({ text: 'Sumber: Frankfurter • ' + d.date }).setTimestamp();
            return message.reply({ content: 'Cek lengkapnya di: https://www.frankfurter.dev', embeds: [embed] });
        } catch (e) { console.log('Gagal kurs:', e.message); }
    }
    // Jadwal & hasil bola hari ini (Liga Inggris).
    if (intent === 'JADWAL_BOLA') {
        try {
            const res = await fetch('https://site.api.espn.com/apis/site/v2/sports/soccer/eng.1/scoreboard');
            const d = await res.json();
            const baris = (d.events || []).map(ev => {
                const c = ev.competitions[0];
                const tim = c.competitors.map(t => `${t.team.shortDisplayName} ${t.score}`).join(' vs ');
                return `${tim} — ${ev.status.type.description}`;
            }).join('\n') || 'Tidak ada pertandingan hari ini.';
            const embed = new EmbedBuilder().setTitle('⚽ Pertandingan Liga Inggris').setDescription(baris).setColor(0x00b0f4).setFooter({ text: 'Sumber: ESPN' }).setTimestamp();
            return message.reply({ content: 'Cek lengkapnya di: https://www.espn.com/soccer/scoreboard/_/league/eng.1', embeds: [embed] });
        } catch (e) { console.log('Gagal jadwal bola:', e.message); }
    }

    // Pengembang (31 Des 2026): info profil orang lengkap. HANYA permintaan
    // profil eksplisit; kata "info"/"siapa" saja tidak cukup dan mention
    // bot sendiri tidak terhitung ("info gempa..." pernah salah masuk sini
    // lalu menampilkan profil pengirim).
    const disebutProfil = [...message.mentions.users.values()].filter(u => u.id !== client.user.id);
    const mintaProfil = intent === 'PROFIL' ? (deteksiPermintaanProfil(actualMessage, disebutProfil.map(u => u.id)) || { sendiri: disebutProfil.length === 0 }) : null;
    if (mintaProfil) {
        try {
            const targetUser = mintaProfil.sendiri ? message.author : disebutProfil[0];
            const full = await client.users.fetch(targetUser.id, { force: true }).catch(() => targetUser);
            const member = message.guild ? await message.guild.members.fetch(targetUser.id).catch(() => null) : null;
            const tgl = (d) => d ? new Date(d).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' }) : '-';
            const embed = new EmbedBuilder()
                .setTitle(`👤 Profil ${full.username}`)
                .setThumbnail(full.displayAvatarURL({ size: 256 }))
                .setColor(member && member.displayColor ? member.displayColor : 0x5865f2)
                .addFields(
                    { name: 'Nama', value: `${full.username}${full.globalName ? ' (' + full.globalName + ')' : ''}`, inline: true },
                    { name: 'ID', value: full.id, inline: true },
                    { name: 'Bot', value: full.bot ? 'Ya' : 'Bukan', inline: true },
                    { name: 'Daftar Discord', value: tgl(full.createdAt), inline: true },
                    { name: 'Join Server Ini', value: member ? tgl(member.joinedAt) : '-', inline: true },
                    { name: 'Nickname di Server', value: member && member.nickname ? member.nickname : '-', inline: true },
                    { name: 'Role', value: member ? (member.roles.cache.filter(r => r.name !== '@everyone').map(r => r.name).join(', ') || '(tidak ada)') : '-' },
                    { name: 'Level & XP (server ini)', value: message.guild ? (() => { const saya = komunitas.xpPengguna(message.guild.id, targetUser.id); return `Level ${komunitas.levelDariXP(saya.xp)} (${saya.xp} XP)`; })() : 'Level itu per server, cek di servernya ya', inline: true }
                )
                .setTimestamp();
            if (full.bannerURL && full.bannerURL()) embed.setImage(full.bannerURL({ size: 512 }));
            return message.reply({ embeds: [embed] });
        } catch (e) { console.log('Gagal profil:', e.message); }
    }

    // Pengembang (31 Des 2026): info server lengkap.
    if (intent === 'INFO_SERVER' && message.guild) {
        const g = message.guild;
        const owner = await g.fetchOwner().catch(() => null);
        const embed = new EmbedBuilder()
            .setTitle(`🏠 ${g.name}`)
            .setThumbnail(g.iconURL({ size: 256 }) || undefined)
            .setColor(0x5865f2)
            .addFields(
                { name: 'Owner', value: owner ? owner.user.username : '-', inline: true },
                { name: 'Member', value: String(g.memberCount), inline: true },
                { name: 'Channel', value: String(g.channels.cache.size), inline: true },
                { name: 'Role', value: String(g.roles.cache.size), inline: true },
                { name: 'Emoji', value: String(g.emojis.cache.size), inline: true },
                { name: 'Dibuat', value: g.createdAt.toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' }), inline: true },
                { name: 'ID Server', value: g.id }
            )
            .setTimestamp();
        if (g.bannerURL()) embed.setImage(g.bannerURL({ size: 512 }));
        return message.reply({ embeds: [embed] });
    }
    // Stiker dari foto terlampir.
    if (intent === 'STIKER' && message.attachments.size > 0 && message.guild) {
        try {
            const lampiran = message.attachments.first();
            const nama = (actualMessage.match(/stiker\s+(\S+)/i) || [])[1] || 'stiker' + Date.now().toString().slice(-5);
            const stiker = await message.guild.stickers.create({ file: lampiran.url, name: nama.slice(0, 30), tags: '😀' });
            return message.reply(`✅ Stiker **${stiker.name}** berhasil dibuat!`);
        } catch (e) { return message.reply('Gagal bikin stiker: ' + e.message + ' (slot stiker mungkin penuh / gambar terlalu besar, maks 512KB PNG)'); }
    }
    // Anti-spam on/off per server (admin/owner).
    if (intent === 'ANTI_SPAM' && message.guild) {
        if (!hasGodAccess) return message.reply('⛔ Khusus admin/owner server.');
        const fs = require('fs');
        const file = __dirname + '/antispam.json';
        let data = {}; try { data = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (_) {}
        const nyala = /(on|aktif|nyala|hidup)/i.test(actualMessage) && !/(off|mati|nonaktif)/i.test(actualMessage);
        data[message.guild.id] = nyala;
        fs.writeFileSync(file, JSON.stringify(data, null, 2));
        return message.reply(nyala ? '🛡️ Anti-spam **AKTIF** di server ini. Link spam & pesan berulang akan dihapus.' : '🛡️ Anti-spam **MATI** di server ini.');
    }

    // Pengembang (31 Des 2026): purge langsung tanpa AI.
    const cmdPurge = actualMessage.match(/^(?:purge|bersihkan|hapus)\s+(\d+)\s*(?:pesan|chat)?$/i);
    if (cmdPurge && intent === 'PURGE' && message.guild) {
        if (!hasGodAccess) return message.reply('⛔ Khusus admin/owner.');
        const n = Math.min(parseInt(cmdPurge[1]), 100);
        let terhapus = await message.channel.bulkDelete(n, true).catch(() => null);
        if (!terhapus || terhapus.size === 0) {
            const pesan = await message.channel.messages.fetch({ limit: n }).catch(() => null);
            let hitung = 0;
            if (pesan) for (const m of pesan.values()) { if (m.id === message.id) continue; try { await m.delete(); hitung++; await new Promise(r => setTimeout(r, 300)); } catch (_) {} }
            terhapus = { size: hitung };
        }
        const info = await message.channel.send(terhapus ? `🧹 ${terhapus.size} pesan dibersihkan.` : 'Gagal purge (pesan mungkin lebih tua dari 14 hari).');
        setTimeout(() => info.delete().catch(() => {}), 4000);
        return;
    }

    // Pengembang (31 Des 2026): rename + kosongkan semua channel, owner + konfirmasi.
    if (['AKSI_SERVER', 'PERCANTIK', 'PURGE'].includes(intent) && /(rename|ganti nama)/i.test(actualMessage) && /(semua|seluruh|all)/i.test(actualMessage) && /channel/i.test(actualMessage) && /(kosong|hapus isi|bersihkan isi)/i.test(actualMessage) && message.guild) {
        if (userId !== message.guild.ownerId) return message.reply('⛔ Khusus owner server.');
        const namaTujuan = (actualMessage.match(/menjadi\s+(\S+)/i) || actualMessage.match(/jadi\s+(\S+)/i) || [])[1] || null;
        konfirmasiRenameKosong.set(userId, { guildId: message.guild.id, waktu: Date.now(), namaTujuan });
        return message.reply(`⚠️ Ini akan me-rename SEMUA channel di **${message.guild.name}** jadi gaya modern dan MENGOSONGKAN isinya (semua pesan hilang permanen).\nKalau yakin, balas: **saya konfirmasi** (berlaku 2 menit).`);
    }
    if (/^(saya|aku|gw|gue) konfirmasi$/i.test(actualMessage.trim()) && konfirmasiRenameKosong.has(userId)) {
        const pending = konfirmasiRenameKosong.get(userId);
        konfirmasiRenameKosong.delete(userId);
        if (Date.now() - pending.waktu > 120000) return message.reply('Konfirmasinya kedaluwarsa. Ulangi perintahnya.');
        const guild = client.guilds.cache.get(pending.guildId);
        if (!guild || userId !== guild.ownerId) return message.reply('⛔ Khusus owner server itu.');
        let direname = 0, dikosongkan = 0;
        for (const ch of [...guild.channels.cache.values()]) {
            try {
                await ch.setName(pending.namaTujuan ? pending.namaTujuan.toLowerCase().slice(0, 90) : namaModernChannel(ch), 'Rename semua channel oleh owner');
                direname++;
            } catch (_) {}
            if (ch.isTextBased && ch.isTextBased() && ch.messages) {
                try {
                    let sisa = true;
                    while (sisa) {
                        const pesan = await ch.messages.fetch({ limit: 100 }).catch(() => null);
                        if (!pesan || pesan.size === 0) break;
                        const terhapus = await ch.bulkDelete(pesan, true).catch(() => null);
                        if (terhapus && terhapus.size > 0) dikosongkan += terhapus.size;
                        else {
                            for (const m of pesan.values()) { try { await m.delete(); dikosongkan++; await new Promise(r => setTimeout(r, 300)); } catch (_) {} }
                            break;
                        }
                        if (pesan.size < 100) sisa = false;
                    }
                } catch (_) {}
            }
            await new Promise(r => setTimeout(r, 400));
        }
        console.log('Rename+kosongkan:', guild.name, direname, 'channel,', dikosongkan, 'pesan');
        try { await message.author.send(`✅ Server **${guild.name}**: ${direname} channel di-rename gaya modern, ${dikosongkan} pesan dikosongkan.`); } catch (_) {}
        return;
    }

    // Pengembang (31 Des 2026): percantik server = rename semua channel gaya modern.
    if (intent === 'PERCANTIK' && message.guild) {
        if (!hasGodAccess) return message.reply('⛔ Khusus admin/owner.');
        let direname = 0;
        for (const ch of [...message.guild.channels.cache.values()]) {
            try {
                await ch.setName(namaModernChannel(ch), 'Percantik server');
                direname++;
                await new Promise(r => setTimeout(r, 400));
            } catch (_) {}
        }
        return message.reply(`✨ Beres! ${direname} channel sudah dipercantik gaya modern.`);
    }

    // Pengembang (31 Des 2026): tanya nama bot, jawab langsung.
    if (intent === 'NAMA_BOT') {
        const display = message.guild && message.guild.members.me.nickname;
        return message.reply(display && display !== 'HuezaAI' ? `Namaku **HuezaAI**! 🤖 Di server ini aku dipanggil **${display}**, itu cuma display name.` : 'Namaku **HuezaAI**! 🤖');
    }

    // Pengembang (31 Des 2026): siapa owner server -> kartu profil owner.
    if (intent === 'OWNER_SERVER' && message.guild) {
        const owner = await message.guild.fetchOwner().catch(() => null);
        if (owner) {
            const { EmbedBuilder } = require('discord.js');
            const embed = new EmbedBuilder().setColor(0xf1c40f).setTitle('👑 Owner Server')
                .setThumbnail(owner.user.displayAvatarURL({ size: 256 }))
                .addFields(
                    { name: 'Nama', value: owner.user.username, inline: true },
                    { name: 'Display Name', value: owner.displayName, inline: true },
                    { name: 'ID', value: owner.id, inline: true },
                    { name: 'Akun Dibuat', value: `<t:${Math.floor(owner.user.createdTimestamp/1000)}:D>`, inline: true },
                    { name: 'Gabung Server', value: owner.joinedTimestamp ? `<t:${Math.floor(owner.joinedTimestamp/1000)}:D>` : '-', inline: true }
                ).setTimestamp();
            return message.reply({ embeds: [embed] });
        }
    }

    // Pengembang (31 Des 2026): siapa saja admin -> daftar tag dalam embed.
    if (intent === 'DAFTAR_ADMIN' && message.guild) {
        const members = message.guild.members.cache;
        const admin = [...members.values()].filter(m => !m.user.bot && m.permissions.has(PermissionsBitField.Flags.Administrator));
        const { EmbedBuilder } = require('discord.js');
        const embed = new EmbedBuilder().setColor(0xe74c3c).setTitle('🛡️ Admin Server')
            .setDescription(admin.length ? admin.map(m => `• <@${m.id}>${m.id === message.guild.ownerId ? ' 👑' : ''}`).join('\n') : 'Belum ada admin.')
            .setFooter({ text: `${admin.length} admin` }).setTimestamp();
        return message.reply({ embeds: [embed], allowedMentions: { parse: [] } });
    }

    // Pengembang (31 Des 2026): sebutkan semua member -> daftar tag.
    if (intent === 'DAFTAR_MEMBER' && message.guild) {
        const semua = [...message.guild.members.cache.values()];
        const { EmbedBuilder } = require('discord.js');
        const daftar = semua.map(m => `• <@${m.id}>${m.user.bot ? ' 🤖' : ''}${m.id === message.guild.ownerId ? ' 👑' : ''}`).join('\n');
        const embed = new EmbedBuilder().setColor(0x2ecc71).setTitle('👥 Member Server')
            .setDescription(daftar.slice(0, 4000) || 'Belum ada member terbaca.')
            .setFooter({ text: `${semua.length} member` }).setTimestamp();
        return message.reply({ embeds: [embed], allowedMentions: { parse: [] } });
    }

    // Pengembang (31 Des 2026): perintah langsung pantau web + screenshot + klik,
    // tanpa lewat AI supaya pasti jalan. Hanya owner/admin.
    const cmdPantau = actualMessage.match(/^(?:pantau web|pantau|monitor web)\s+(https?:\/\/\S+)$/i);
    const cmdStopPantau = actualMessage.match(/^(?:berhenti pantau|stop pantau|hapus pantauan)\s+(https?:\/\/\S+)$/i);
    const cmdDaftarPantau = /^daftar pantauan(?: web)?$/i.test(actualMessage);
    // Domain telanjang diterima juga ("ss web youtube.com", 1 Jan 2027):
    // dulu wajib https:// sehingga perintahnya jatuh ke AI dan malah
    // dijawab lagu. Normalisasi ke https:// saat dipakai di bawah.
    const cmdSS = actualMessage.match(/^(?:tolong\s+)?(?:ss|screenshot|foto(?:in)?(?: web)?|tangkap layar)\b\s*(?:web\s+)?((?:https?:\/\/)?[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}(?:\/\S*)?)(?:\s+klik\s+(.+))?$/i);
    const cmdKlik = actualMessage.match(/^(?:tolong\s+)?klik\s+(.+?)(?:\s+di\s+|\s+)(https?:\/\/\S+)$/i)
        || (() => { const m = actualMessage.match(/^(?:buka|masuk ke)\s+(https?:\/\/\S+?)\s+(?:lalu|terus|dan)\s+klik\s+(.+)$/i); return m ? [m[0], m[2], m[1]] : null; })();
    if (/(pantau|monitor|screenshot|\bss\b|klik)/i.test(actualMessage)) console.log('Perintah web dari', message.author.username + ':', actualMessage.slice(0, 200));
    const cmdSSTanpaUrl = /^(ss|screenshot|foto web)\b/i.test(actualMessage) && !cmdSS;
    if (cmdSSTanpaUrl) {
        return message.reply('Web yang mana? Kasih URL-nya, contoh: `-ai ss https://contoh.com` atau sekalian klik: `-ai ss https://contoh.com klik Masuk`');
    }
    if ((cmdPantau || cmdStopPantau || cmdDaftarPantau || cmdSS || cmdKlik) && intent === 'AKSI_SERVER') {
        if (!hasGodAccess) return message.reply('Perintah pantau web/screenshot/klik hanya untuk owner dan admin server.');
        try {
            if (cmdPantau) {
                const isi = await pantauWeb.tambah(cmdPantau[1], message.channel.id, userId);
                return message.reply('👀 Siap, mulai kupantau tiap 1 menit: ' + isi.url + (isi.judul ? '\n**' + isi.judul + '**' : '') + '\nKalau isi tampilannya berubah, kukabari di channel ini sekalian screenshot-nya.');
            }
            if (cmdStopPantau) {
                const n = pantauWeb.hapus(cmdStopPantau[1], message.channel.id);
                return message.reply(n ? '🛑 Pantauan dihentikan: ' + cmdStopPantau[1] : 'Web itu tidak sedang kupantau di channel ini.');
            }
            if (cmdDaftarPantau) {
                const list = pantauWeb.daftarChannel(message.channel.id);
                return message.reply(list.length ? '👀 Web yang kupantau di channel ini:\n' + list.map((p, i) => (i + 1) + '. ' + p.url).join('\n') : 'Belum ada web yang kupantau di channel ini. Suruh aku: `-ai pantau web https://contoh.com`');
            }
            const urlMentah = cmdSS ? cmdSS[1] : cmdKlik[2];
            const urlSS = /^https?:\/\//i.test(urlMentah) ? urlMentah : 'https://' + urlMentah;
            const klikTeks = cmdSS ? cmdSS[2] : cmdKlik[1];
            message.__fitur = cmdKlik ? 'KLIK_WEB' : 'SCREENSHOT';
            const hasil = await screenshotWeb(urlSS, klikTeks);
            return message.reply({
                content: '📸 ' + (hasil.judul ? '**' + hasil.judul + '**\n' : '') + hasil.urlAkhir + (hasil.klikBerhasil ? '\n🖱️ Sudah kuklik: "' + hasil.klikBerhasil + '"' : ''),
                files: [new AttachmentBuilder(hasil.buffer, { name: 'screenshot-web.jpg' })]
            });
        } catch (e) {
            message.__gagal = true;
            console.log('Perintah web gagal:', e.message);
            return message.reply('📸 Gagal mengambil tampilan web itu (' + String(e.message).slice(0, 160) + '). Aku tidak mengulang otomatis biar tidak spam; cek URL-nya lalu coba lagi sekali, atau webnya mungkin memblokir bot/login.');
        }
    }

    // Verifikasi identitas berdasarkan user ID dari config, bukan
    // pengakuan. Nama asli owner tidak pernah masuk prompt.
    const mengakuOwner = penjagaOwner.mengakuOwner(actualMessage);
    const systemVerification = penjagaOwner.teksVerifikasi({ userId, username: message.author.username, isAdmin, mengaku: mengakuOwner });

    let attachmentUrl = "";
    let attachmentInfo = "";
    if (message.attachments.size > 0) {
        attachmentUrl = message.attachments.first().url;
        attachmentInfo = `\n[SISTEM]: Pengguna melampirkan file/gambar. URL file: ${attachmentUrl}. Gunakan URL ini di dalam mantra jika meminta ubah foto profil/emoji.`;
        // Pengembang (31 Des 2026, PDF 1 Jan 2027): AI bisa membaca isi
        // file teks + PDF yang dilampirkan, jawab berdasarkan isinya.
        for (const att of message.attachments.values()) {
            const namaFile = att.name || '';
            const hasil = await bacaLampiran({ nama: namaFile, contentType: att.contentType, size: att.size, url: att.url });
            if (hasil.ok) {
                attachmentInfo += `\n[SISTEM]: Isi file "${namaFile}"${hasil.catatan} yang dilampirkan pengguna. Jawab/rangkum berdasarkan isi ini, jangan mengarang di luar isi file:\n---MULAI FILE---\n${hasil.isi}\n---AKHIR FILE---`;
            } else if (/\.(pdf|txt|md|csv|json|docx?|xlsx?|pptx?)$/i.test(namaFile)) {
                attachmentInfo += `\n[SISTEM]: File lampiran tidak bisa dibaca: ${hasil.alasan}. Sampaikan jujur ke pengguna, jangan mengarang isinya.`;
            }
        }
    }

    let tagInfo = "";
    if (message.mentions.users.size > 0) {
        tagInfo = `\n[SISTEM]: Pengguna men-tag/menyebutkan pengguna: ` + message.mentions.users.map(u => 
            `${penjagaOwner.adalahOwner(u.id) ? 'owner terverifikasi' : u.username} (ID: ${u.id})`
        ).join(', ');
    }

    let adminGuidance = "";
    let currentGuildId = isDM ? "TENTUKAN_DARI_DAFTAR" : message.guild.id;

    // Pengembang (30 Des 2026): percepat jawaban. Peta server + mantra hanya
    // dikirim kalau pesannya benar-benar perintah aksi; chat biasa pakai
    // prompt ringan supaya model tidak membaca ribuan token percuma.
    const kataAksi = /\b(buat|bikin|hapus|ganti|rename|ubah|kunci|lock|unlock|buka|timeout|ban|kick|purge|bersihkan|slowmode|topik|channel|kategori|role|server|voice|masuk vc|keluar vc|pindah|nsfw|mute|deafen|nickname|emoji|ikon|icon|spam|dm|avatar|profil|profile|display|banner|bio|username|lagu|video|file|foto|gambar|lukis|background|transparan|pantau|monitor|screenshot|klik|kirim|umumkan|pengumuman|broadcast|ngomong|bersuara|tts|ingatkan|pengingat|setup|bangun|sesuaikan|rapikan|restyle|terjemah|translate|artinya|bahasa|profil|profile|level|leaderboard|kuis|klasemen|kurs|jadwal|welcome|sambutan|stiker|polling|voting|hitung|kalkulator|cuaca|gempa|berita|lagu|musik|nyanyi|gambar|lukis|foto|video|suara|ngomong|ingatkan|pengingat|alarm|timer|stopwatch|acak|random|dadu|koin|pilih|tebak|joke|lelucon|pantun|puisi|cerita|dongeng|resep|masak|olahraga|bola|f1|motogp|game|anime|film|buku|sejarah|geografi|matematika|fisika|kimia|biologi|bahasa inggris|grammar|vocab)\b/i;
    // Jalan tengah (31 Des 2026): lampiran atau kata perintah umum juga
    // dianggap mode suruh-suruh, biar mantra tidak kelewat.
    const kataPerintahUmum = /\b(tolong|suruh|buatkan|bikinkan|jadikan|pasang|tampilkan|putarkan|carikan|kirimkan|lanjut|gas)\b/i;
    const modeSuruh = hasGodAccess && (['AKSI_SERVER', 'SETUP', 'GAMBAR'].includes(intent) || adaPesanSuara); // intent router, bukan kata kunci nyantol

    if (hasGodAccess && !modeSuruh) {
        adminGuidance = `Pengguna ini terverifikasi punya otoritas, tapi pesannya obrolan biasa. Jawab santai dan singkat, tanpa mantra eksekusi apa pun.`;
    } else if (hasGodAccess) {
        let serverInfo = "";
        
        if (isDM) {
            const listServers = client.guilds.cache.map(g => `- ${g.name} (ID: ${g.id}) | Total: ${g.memberCount} akun`).join('\n') || "Tidak ada server.";
            serverInfo = `Kamu sedang berada di DIRECT MESSAGE (DM) pribadi bersama owner terverifikasi.
Berikut daftar Server yang kamu tempati saat ini (Gunakan ID Server ini pada mantramu):
${listServers}

**MANTRA EKSEKUSI KHUSUS DM:**
Ganti parameter dengan ID Server target.
1. Channel: \`[CREATE_CATEGORY:id_server:nama]\`, \`[CREATE_CHANNEL:id_server:nama:id_kat]\`, \`[CREATE_VOICE:id_server:nama:id_kat]\`, \`[DELETE_CHANNEL:id_channel]\`, \`[RENAME_CHANNEL:id_channel:nama_baru]\`, \`[MOVE_CHANNEL:id_channel:id_kategori]\` (pindahkan channel ke kategori; id_kategori kosongkan untuk mengeluarkan dari kategori), \`[RESET_CHANNEL_PERMISSIONS:id_channel]\` (hapus semua permission overwrite di satu channel, balik normal), \`[RESET_ALL_CHANNEL_PERMISSIONS:id_server]\` (hapus semua permission overwrite di SEMUA channel server itu, balik normal awal — pakai ini kalau pengguna suruh reset/hapus permission channel-channel)
2. Server: \`[RENAME_SERVER:id_server:nama_baru]\`, \`[CHANGE_SERVER_ICON:id_server:url_gambar]\`
2b. Emoji: \`[CREATE_EMOJI:id_server:nama_emoji:url_gambar]\`, \`[DELETE_EMOJI:id_server:nama_emoji]\` (hapus emoji berdasarkan nama) — pakai mantra ini kalau pengguna minta gambar dijadikan EMOJI server. JANGAN pakai CHANGE_SERVER_ICON untuk emoji; CHANGE_SERVER_ICON hanya kalau pengguna eksplisit minta ganti ikon/foto profil server.
3. Role: \`[CREATE_ROLE:id_server:nama:#hexcolor]\`, \`[DELETE_ROLE:id_server:id_role]\` (hapus role dari server, permanen), \`[RENAME_ROLE:id_server:id_role:nama_baru]\`, \`[ADD_ROLE_USER:id_server:id_user:id_role]\` (kasih role ke user), \`[REMOVE_ROLE_USER:id_server:id_user:id_role]\` (copot satu role dari user), \`[REMOVE_ALL_ROLES_USER:id_server:id_user]\` (copot SEMUA role dari user itu saja, role di server tetap ada — pakai mantra ini kalau pengguna suruh menghapus/mencopot role orang yang di-tag, JANGAN pakai DELETE_ROLE untuk itu)
4. Moderasi: \`[KICK:id_server:id_user:alasan]\`, \`[BAN:id_server:id_user:alasan]\`, \`[TIMEOUT:id_server:id_user:menit:alasan]\`
5. Atur User: \`[RENAME_USER:id_server:id_user:nickname]\`, \`[MUTE:id_server:id_user]\`, \`[DEAFEN:id_server:id_user]\`, \`[SET_MY_NICKNAME:id_server:nickname_baru]\` (ganti display name bot HANYA di server itu; kosongkan nickname untuk reset), \`[SET_MY_AVATAR:id_server:url_gambar]\` (ganti foto profil display bot HANYA di server itu), \`[SET_MY_BANNER:id_server:url_gambar]\` (ganti banner display bot HANYA di server itu), \`[SET_MY_BIO:id_server:teks]\` (ganti bio display bot HANYA di server itu). ATURAN PROFIL: kalau pengguna suruh ganti nama/profil/avatar/banner/bio bot, SELALU pakai mantra display per-server ini untuk server tempat perintah diberikan. JANGAN PERNAH mengubah username/profil global bot dan jangan terapkan ke server lain. PENGECUALIAN KHUSUS OWNER TERVERIFIKASI: kalau owner terverifikasi menyuruh ubah bio akun/global/discord bot (termasuk dari DM), pakai mantra [SET_GLOBAL_BIO:teks bio]. Orang lain tidak boleh
6. Chat: \`[PURGE:id_channel:jumlah]\`, \`[SUDO:id_channel:pesan], \`[KIRIM:nama_atau_id_channel|pesan]\` (kirim pesan ke channel tertentu, pakai ini kalau disuruh kirim/umumkan ke channel lain)\`, \`[SUDO_SPAM:id_channel:jumlah:pesan]\`, \`[DM:id_user:pesan]\`
7. Voice: \`[JOIN_VC:id_channel]\`, \`[LEAVE_VC:id_server]\`
8. Info Data: \`[SHOW_MEMBERS:id_server:tipe]\`, \`[SHOW_ICON:id_server]\`\nPantau Web: \`[WATCH_WEB:url]\` (pantau isi web, kabari channel ini kalau berubah), \`[UNWATCH_WEB:url]\` (berhenti pantau), \`[SCREENSHOT_WEB:url]\` (screenshot tampilan web), \`[CLICK_WEB:url|teks_tombol]\` (buka web, klik tombol/link bertuliskan teks itu, lalu screenshot hasilnya)
9. PROTOKOL KIAMAT: \`[DESTROY_SERVER:id_server]\` (Menghapus seluruh channel/kategori tanpa sisa).`;
            
            adminGuidance = `✨ PENGGUNA INI OWNER TERVERIFIKASI (berdasarkan user ID) ✨
Jalankan perintahnya tanpa keraguan melalui Mantra Eksekusi.
PENTING: Jika pengguna menyuruh mengubah ATAU menghapus SELURUH channel/role di sebuah server, kamu WAJIB merender mantra \`[RENAME_CHANNEL]\` atau \`[DELETE_CHANNEL]\` BERULANG KALI untuk setiap ID yang ada.
\n${serverInfo}`;
            
        } else {
            const guild = message.guild;
            const botsCount = guild.members.cache.filter(m => m.user.bot).size;
            const mapCh = (type) => guild.channels.cache.filter(c => c.type === type).map(c => `- ${c.name} (ID Channel: ${c.id}) [Kategori: ${c.parent ? c.parent.name + ' (' + c.parent.id + ')' : 'TANPA KATEGORI'}]`).join('\n') || "-";
            serverInfo = `Kamu sedang berada di SERVER "${guild.name}" (ID Server: ${guild.id}), di CHANNEL "${message.channel.name}" (ID Channel: ${message.channel.id}). Perintah tanpa menyebut channel lain selalu berarti channel ini.${isAbsoluteOwner ? "\nDaftar semua server tempat kamu berada (khusus owner):\n" + [...client.guilds.cache.values()].map(g => "- " + g.name + " (ID: " + g.id + ", " + g.memberCount + " member)").join("\n") : ""}
Info Server: Total ${guild.memberCount} Akun (Manusia: ${guild.memberCount - botsCount}, Bot: ${botsCount}).
Peta Server:
*KATEGORI:*
${mapCh(ChannelType.GuildCategory)}
*TEXT CHANNEL:*
${mapCh(ChannelType.GuildText)}
*VOICE CHANNEL:*
${mapCh(ChannelType.GuildVoice)}
*ROLE:*
${guild.roles.cache.filter(r => r.id !== guild.id).sort((a, b) => b.position - a.position).map(r => `- ${r.name} (ID Role: ${r.id})`).join('\n') || "-"}`;

            adminGuidance = `✨ PENGGUNA INI MEMILIKI OTORITAS ✨
Jalankan perintahnya tanpa keraguan melalui Mantra Eksekusi.

${serverInfo}

**MANTRA EKSEKUSI (ACTION TRIGGERS):**
Gunakan mantra ini di akhir jawabanmu. Ganti parameter dengan ID yang tepat (Gunakan ID Server ${currentGuildId} jika diminta untuk server ini).
1. Channel: \`[CREATE_CATEGORY:id_server:nama]\`, \`[CREATE_CHANNEL:id_server:nama:id_kat]\`, \`[CREATE_VOICE:id_server:nama:id_kat]\`, \`[DELETE_CHANNEL:id_channel]\`, \`[RENAME_CHANNEL:id_channel:nama_baru]\`, \`[MOVE_CHANNEL:id_channel:id_kategori]\` (pindahkan channel ke kategori; id_kategori kosongkan untuk mengeluarkan dari kategori), \`[RESET_CHANNEL_PERMISSIONS:id_channel]\` (hapus semua permission overwrite di satu channel, balik normal), \`[RESET_ALL_CHANNEL_PERMISSIONS:id_server]\` (hapus semua permission overwrite di SEMUA channel server itu, balik normal awal — pakai ini kalau pengguna suruh reset/hapus permission channel-channel)
2. Server: \`[RENAME_SERVER:id_server:nama_baru]\`, \`[CHANGE_SERVER_ICON:id_server:url_gambar]\`
2b. Emoji: \`[CREATE_EMOJI:id_server:nama_emoji:url_gambar]\`, \`[DELETE_EMOJI:id_server:nama_emoji]\` (hapus emoji berdasarkan nama) — pakai mantra ini kalau pengguna minta gambar dijadikan EMOJI server. JANGAN pakai CHANGE_SERVER_ICON untuk emoji; CHANGE_SERVER_ICON hanya kalau pengguna eksplisit minta ganti ikon/foto profil server.
3. Role: \`[CREATE_ROLE:id_server:nama:#hexcolor]\`, \`[DELETE_ROLE:id_server:id_role]\` (hapus role dari server, permanen), \`[RENAME_ROLE:id_server:id_role:nama_baru]\`, \`[ADD_ROLE_USER:id_server:id_user:id_role]\` (kasih role ke user), \`[REMOVE_ROLE_USER:id_server:id_user:id_role]\` (copot satu role dari user), \`[REMOVE_ALL_ROLES_USER:id_server:id_user]\` (copot SEMUA role dari user itu saja, role di server tetap ada — pakai mantra ini kalau pengguna suruh menghapus/mencopot role orang yang di-tag, JANGAN pakai DELETE_ROLE untuk itu)
4. Moderasi: \`[KICK:id_server:id_user:alasan]\`, \`[BAN:id_server:id_user:alasan]\`, \`[TIMEOUT:id_server:id_user:menit:alasan]\`
5. Atur User: \`[RENAME_USER:id_server:id_user:nickname]\`, \`[MUTE:id_server:id_user]\`, \`[DEAFEN:id_server:id_user]\`, \`[SET_MY_NICKNAME:id_server:nickname_baru]\` (ganti display name bot HANYA di server itu; kosongkan nickname untuk reset), \`[SET_MY_AVATAR:id_server:url_gambar]\` (ganti foto profil display bot HANYA di server itu), \`[SET_MY_BANNER:id_server:url_gambar]\` (ganti banner display bot HANYA di server itu), \`[SET_MY_BIO:id_server:teks]\` (ganti bio display bot HANYA di server itu). ATURAN PROFIL: kalau pengguna suruh ganti nama/profil/avatar/banner/bio bot, SELALU pakai mantra display per-server ini untuk server tempat perintah diberikan. JANGAN PERNAH mengubah username/profil global bot dan jangan terapkan ke server lain. PENGECUALIAN KHUSUS OWNER TERVERIFIKASI: kalau owner terverifikasi menyuruh ubah bio akun/global/discord bot (termasuk dari DM), pakai mantra [SET_GLOBAL_BIO:teks bio]. Orang lain tidak boleh
6. Chat: \`[PURGE:id_channel:jumlah]\`, \`[SUDO:id_channel:pesan], \`[KIRIM:nama_atau_id_channel|pesan]\` (kirim pesan ke channel tertentu, pakai ini kalau disuruh kirim/umumkan ke channel lain)\`, \`[SUDO_SPAM:id_channel:jumlah:pesan]\`, \`[DM:id_user:pesan]\`
7. Voice: \`[JOIN_VC:id_channel]\`, \`[LEAVE_VC:id_server]\`
8. Info Data: \`[SHOW_MEMBERS:id_server:tipe]\`, \`[SHOW_ICON:id_server]\`\nPantau Web: \`[WATCH_WEB:url]\` (pantau isi web, kabari channel ini kalau berubah), \`[UNWATCH_WEB:url]\` (berhenti pantau), \`[SCREENSHOT_WEB:url]\` (screenshot tampilan web), \`[CLICK_WEB:url|teks_tombol]\` (buka web, klik tombol/link bertuliskan teks itu, lalu screenshot hasilnya)

PENTING UNTUK BULK ACTION: Jika pengguna meminta mengubah/menghapus SELURUH/SEMUA channel, jangan hanya menulis 1 mantra. Kamu HARUS memanggil \`[RENAME_CHANNEL:id:nama]\` berulang-ulang untuk SETIAP ID channel yang ada di Peta Server.`;
        }

    } else {
        let serverContext = isDM ? "DIRECT MESSAGE (DM) pribadi." : `SERVER "${message.guild.name}".`;
        
        adminGuidance = `Saat ini kamu berbicara di: ${serverContext}
PENTING:
Jika pengguna ini meminta tindakan sensitif yang berkaitan dengan manajemen server, pengaturan role/channel, sudo, atau tindakan moderasi (kick/ban/mute), **TOLAK DENGAN HALUS**. Beritahu mereka secara elegan bahwa permintaan tersebut bersifat sensitif dan otoritasnya HANYA boleh dilakukan oleh owner bot terverifikasi. JANGAN gunakan mantra eksekusi apa pun untuk pengguna ini.`;
    }

    // Prompt sistem ramping per intent (prompt.js): aturan fitur yang
    // tidak relevan tidak dikirim, obrolan biasa jauh lebih ringan.
    const teksTugas = tugasBertahap.teksUntukPrompt(message.channel.id);
    // Mode unc (solusi Pengembang + Pengembang lain, 1 Jan 2027): rahasia
    // owner tidak dimuat ke konteks model unc. Panduan otoritas
    // diganti netral (mantra aksi tetap jalan bila modeSuruh, hanya
    // sebutan owner dibuang), profil user dan teks verifikasi owner
    // tidak ikut, label pengirim username biasa.
    if (mintaUnc) {
        adminGuidance = modeSuruh
            ? String(adminGuidance || '').replace(/OWNER TERVERIFIKASI/g, 'PENGGUNA BEROTORITAS').replace(/owner terverifikasi/g, 'pengguna berotoritas').replace(/PENGECUALIAN KHUSUS OWNER TERVERIFIKASI: kalau owner terverifikasi menyuruh ubah bio akun\/global\/discord bot \(termasuk dari DM\), pakai mantra \[SET_GLOBAL_BIO:teks bio\]\. Orang lain tidak boleh/g, 'Bio global tidak diubah dari jalur ini.')
            : `Saat ini kamu berbicara di: ${isDM ? 'DIRECT MESSAGE (DM) pribadi.' : `SERVER "${message.guild.name}", CHANNEL "${message.channel.name}".`}`;
    }
    const sifatBot = buatPromptSistem({
        intent, modeSuruh, isDM, isAbsoluteOwner,
        modeUnc: mintaUnc,
        channelDewasa: !!(message.channel && message.channel.nsfw),
        pesan: actualMessage,
        adaLampiran: message.attachments.size > 0,
        adaPesanSuara,
        adminGuidance,
        waktu: new Date().toLocaleString('id-ID', { timeZone: 'Asia/Jakarta', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' }) + ' WIB',
    });
    // Ringkasan berjalan: diperbarui model ringan HANYA bila sudah
    // >=12 pesan baru sejak ringkasan terakhir (hemat kuota). Gagal
    // ringkas = pakai ringkasan lama, obrolan tetap jalan.
    let ringkasanKonteks = ringkasanTersimpan && ringkasanTersimpan.ringkasan;
    if (penyimpanKonteks.perluRingkas(kunciKonteks, transkrip.lama, semuaIdKonteks)) {
        // Perbarui ringkasan di LATAR: jawaban pesan ini memakai ringkasan
        // lama, tidak menunggu model ringkas (penyebab jeda terukur).
        (async () => { try {
            const hasilRingkas = await Promise.race([
                ai.models.generateContent({
                    model: 'gemini-3.5-flash-lite',
                    contents: konteksModul.promptRingkas(ringkasanKonteks, transkrip.lama),
                    config: { maxOutputTokens: 250 },
                }),
                new Promise((_, tolak) => setTimeout(() => tolak(new Error('timeout ringkas konteks')), 6000)),
            ]);
            if (hasilRingkas.text && hasilRingkas.text.trim()) {
                penyimpanKonteks.simpan(kunciKonteks, penjagaOwner.saringTeks(hasilRingkas.text.trim()), transkrip.lama[transkrip.lama.length - 1].id);
                console.log('🧠 Ringkasan konteks diperbarui untuk', kunciKonteks);
            }
        } catch (e) { console.log('Ringkas konteks gagal, pakai yang lama:', e.message); } })();
    }

    // Pengembang (31 Des 2026): pesan suara didengarkan Gemini langsung.
    let bagianAudio = null;
    if (adaPesanSuara) {
        const attAudio = message.attachments.find(a => (a.contentType || '').startsWith('audio/') || /\.(ogg|mp3|wav|m4a|opus)$/i.test(a.name || ''));
        try {
            const resAudio = await fetch(attAudio.url);
            if (resAudio.ok) {
                const bufAudio = Buffer.from(await resAudio.arrayBuffer());
                if (bufAudio.length <= 10 * 1024 * 1024) {
                    bagianAudio = { inlineData: { mimeType: attAudio.contentType || 'audio/ogg', data: bufAudio.toString('base64') } };
                }
            }
        } catch (e) { console.log('Gagal unduh pesan suara:', e.message); }
    }
    // Rantai reply diikuti sampai 5 tingkat ke atas, bukan cuma pesan
    // yang langsung dibalas, supaya "yang itu" tetap nyambung.
    const rantaiReply = [];
    if (pesanDibalas) {
        const rantai = [pesanDibalas];
        let kini = pesanDibalas;
        for (let i = 0; i < 4 && kini.reference && kini.reference.messageId; i++) {
            try {
                kini = await message.channel.messages.fetch(kini.reference.messageId);
                rantai.unshift(kini);
            } catch (_) { break; }
        }
        const petaRantai = new Map(rantai.map(m => [m.id, m]));
        for (const m of rantai) {
            const baris = konteksModul.formatPesan(m, { botId: client.user.id, penjaga: penjagaOwner, petaPesan: petaRantai });
            if (baris) rantaiReply.push(baris);
        }
    }
    const konteksReply = rantaiReply.length
        ? '\n[SISTEM]: Pengguna membalas (reply) dalam rantai di blok konteks. Tanggapi dalam konteks rantai itu.'
        : '';
    tugasBertahap.catatPerintah(message.channel.id, userId, actualMessage);
    let hasilCari = '';
    if (intent === 'BERITA' && actualMessage.length > 8) {
        try {
            const kueri = (rute.params.kueri || actualMessage.replace(/\b(coba|kasih|aku|tolong|dong|ya|nih|lengkap|beri|berikan|tampilkan|carikan|cariin|browsing|googling|search|cari)\b/gi, '').replace(/\b(di|ke|pakai|lewat)\s+(google|internet|web)\b/gi, '').replace(/\s+/g, ' ').trim());
            const jelajah = await jelajahWeb(kueri || actualMessage);
            // Pertanyaan pembuat aplikasi: kalau hasil teratas repo GitHub
            // pemilik/<nama aplikasi>, jawab langsung dari sumber itu.
            // AI terbukti ketuker konteks (pembuat Soniv dijawab untuk
            // Aeri, 1 Jan 2027) walau sumbernya sudah benar.
            const cocokPembuat = kueri.match(/^(\S+) app developer creator github$/i);
            if (cocokPembuat) {
                const namaApp = cocokPembuat[1].toLowerCase();
                const repo = jelajah.sumber.find(x => {
                    const m = String(x.link).match(/^https:\/\/github\.com\/([^/]+)\/([^/?#]+)/i);
                    return m && m[2].toLowerCase() === namaApp;
                });
                if (repo) {
                    const pemilik = repo.link.match(/^https:\/\/github\.com\/([^/]+)\//i)[1];
                    console.log('🌐 Browsing:', kueri, '- pembuat dari repo:', pemilik);
                    return message.reply(`Pembuat **${cocokPembuat[1]}** adalah **${pemilik}**, dari repo resminya: ${repo.link} [1]`);
                }
                // Sudah dicari tapi tidak ketemu repo resminya (aplikasi
                // kecil/belum terindeks, mis. Soniv): jujur tidak ketemu,
                // jangan biarkan AI mengarang dari sumber tak relevan.
                console.log('🌐 Browsing:', kueri, '- repo resmi tidak ketemu');
                return message.reply(`Sudah kucari, tapi pembuat **${cocokPembuat[1]}** nggak ketemu di hasil pencarian — kemungkinan aplikasinya masih kecil/belum terindeks. Kasih link resmi/GitHub-nya, nanti kubaca langsung. 🔍`);
            }
            if (jelajah.sumber.length) hasilCari = formatSumber(jelajah);
            console.log('🌐 Browsing:', kueri, 'via', jelajah.mesin, '-', jelajah.sumber.length, 'sumber,', jelajah.sumber.filter(x => x.isi).length, 'terbaca');
        } catch (e) { console.log('Gagal cari web:', e.message); }
    }
    const blokKonteks = konteksModul.teksUntukPrompt({
        ringkasan: ringkasanKonteks,
        peserta: transkrip.peserta,
        terbaru: transkrip.terbaru,
        rantaiReply,
    });
    const promptFinal = `${sifatBot}${mintaUnc ? '' : penjagaOwner.saringProfil(profilUser.teksProfil(userId, message.guild ? message.guild.id : 'dm'))}${teksTugas}${blokKonteks}\n\n--- PESAN BARU ---${mintaUnc ? '' : systemVerification}\n[${(!mintaUnc && isAbsoluteOwner) ? 'owner terverifikasi' : message.author.username}]: ${penjagaOwner.saringTeks(actualMessage || '(mengirim pesan suara, dengarkan audionya dan tanggapi/eksekusi isinya)')}${tagInfo}${attachmentInfo}${rencanaInfo}${konteksReply}${hasilCari}\nAI:`;

    let pengalir = null;
    try {
        // Mode hybrid dengan batas tunggu: Flash maksimal 8 detik, lewat
        // itu langsung jatuh ke Flash-Lite tanpa menunggu error.
        const mulaiAI = Date.now();
        let response, modelDipakai = 'gemini-3.5-flash-lite';
        // Mengalir hanya untuk obrolan teks biasa: mode aksi (mantra
        // server) dan pesan suara perilakunya tidak diubah sama sekali.
        pengalir = (!modeSuruh && !bagianAudio) ? buatPengalir(message) : null;
        const onParsial = pengalir ? (teks) => pengalir.terima(teks) : null;
        // Hueza Ultra juga untuk perintah aksi/setup (1 Jan 2027):
        // dulu flagship dimatikan di modeSuruh dan, saat intent setup
        // lanjutan salah rute ke NGOBROL, fallback Flash menjawab
        // rencana tanpa mantra. Sekarang prompt yang sama (termasuk
        // mantra setup) dipakai Ultra maupun fallback-nya. Bukan
        // pesan suara. Owner tanpa batas.
        let pakaiFlagship = mintaFlagship && !bagianAudio;
        let catatanFlagship = '';
        if (pakaiFlagship && !isAbsoluteOwner && jatahFlagship.sisa(userId) <= 0) {
            pakaiFlagship = false;
            catatanFlagship = flagshipModul.teksJatahHabis();
        }
        if (pakaiFlagship && !isAbsoluteOwner && jatahFlagship.globalPenuh()) {
            pakaiFlagship = false;
            catatanFlagship = `${flagshipModul.NAMA_FLAGSHIP} lagi kena rem global harian, kujawab pakai ${flagshipModul.NAMA_BIASA} dulu ya. Jatahmu nggak kepakai, reset tengah malam WIB.`;
        }
        if (pakaiFlagship && ultraBerjalan >= 2) {
            pakaiFlagship = false;
            catatanFlagship = `${flagshipModul.NAMA_FLAGSHIP} lagi penuh (maks 2 bersamaan), kujawab pakai ${flagshipModul.NAMA_BIASA} dulu ya. Jatahmu nggak kepakai.`;
        }
        if (pakaiFlagship) message.__fitur = 'FLAGSHIP';
        message.__flagshipTerjawab = false;
        message.__catatanFlagship = catatanFlagship;
        // Hueza Unc: jatah + rem global + maks 2 bersamaan. Beda dari
        // Ultra: unc TIDAK turun ke Flash diam-diam. Jatah habis/rem/
        // penuh/gagal = jujur mode unc tidak bisa menjawab pesan ini
        // dan menawarkan Flash; mode tetap nyala sampai dimatikan.
        let pakaiUnc = mintaUnc && !bagianAudio && !pakaiFlagship;
        let gagalUnc = '';
        if (pakaiUnc && !isAbsoluteOwner && jatahUnc.sisa(userId) <= 0) {
            gagalUnc = uncModul.teksJatahHabis();
        } else if (pakaiUnc && !isAbsoluteOwner && jatahUnc.globalPenuh()) {
            gagalUnc = uncModul.teksGagal('rem global harian kena, reset tengah malam WIB');
        } else if (pakaiUnc && uncBerjalan >= 2) {
            gagalUnc = uncModul.teksGagal('lagi penuh, maks 2 bersamaan');
        }
        if (pakaiUnc) message.__fitur = 'UNC';
        message.__uncTerjawab = false;
        message.__uncGagal = false;
        message.__uncModel = '';
        if (gagalUnc) {
            response = { text: gagalUnc };
            modelDipakai = 'inferway-unc-gagal';
            message.__uncGagal = true;
        }
        if (!bagianAudio && !response) {
            const mulaiUltra = Date.now();
            if (pakaiFlagship) ultraBerjalan++;
            if (pakaiUnc) uncBerjalan++;
            try {
                const hasilOtak = await tanyaOtakTeks(promptFinal, modeSuruh ? 3000 : ((pakaiFlagship || pakaiUnc) ? 2000 : 1000), modeSuruh, onParsial, pakaiFlagship, pakaiUnc);
                if (pakaiFlagship) jatahFlagship.catatStatistik({ sukses: !!hasilOtak.flagship, ms: Date.now() - mulaiUltra });
                if (pakaiUnc) jatahUnc.catatStatistik({ sukses: !!hasilOtak.unc, ms: Date.now() - mulaiUltra });
                response = { text: hasilOtak.text };
                modelDipakai = hasilOtak.model;
                if (hasilOtak.flagship) {
                    message.__flagshipTerjawab = true;
                    if (!isAbsoluteOwner) {
                        const sisaJatah = jatahFlagship.catat(userId);
                        console.log('🚀 Hueza Ultra dipakai, sisa jatah user hari ini:', sisaJatah);
                    }
                } else if (hasilOtak.unc) {
                    message.__uncTerjawab = true;
                    message.__uncModel = hasilOtak.uncModel || '';
                    if (!isAbsoluteOwner) {
                        const sisaJatah = jatahUnc.catat(userId);
                        console.log('🔓 Hueza Unc dipakai, sisa jatah user hari ini:', sisaJatah);
                    }
                } else if (pakaiFlagship) {
                    message.__catatanFlagship = `${flagshipModul.NAMA_FLAGSHIP} lagi nggak bisa dihubungi, kujawab pakai ${flagshipModul.NAMA_BIASA} dulu ya. Jatahmu nggak kepakai.`;
                }
            } catch (e) {
                if (pakaiUnc) {
                    // Mode unc gagal: jujur + tawarkan Flash. TIDAK
                    // jatuh ke NVIDIA/Groq/Gemini diam-diam.
                    console.log('Hueza Unc gagal, tidak diganti model lain:', e.message);
                    response = { text: uncModul.teksGagal() };
                    modelDipakai = 'inferway-unc-gagal';
                    message.__uncGagal = true;
                } else {
                    console.log('NVIDIA/Groq gagal, jatuh ke Gemini:', e.message);
                }
                if (pakaiFlagship) message.__catatanFlagship = `${flagshipModul.NAMA_FLAGSHIP} lagi nggak bisa dihubungi, kujawab pakai ${flagshipModul.NAMA_BIASA} dulu ya. Jatahmu nggak kepakai.`;
                if (pakaiFlagship) jatahFlagship.catatStatistik({ sukses: false, timeout: /timeout/i.test(e.message || ''), ms: Date.now() - mulaiUltra });
                if (pakaiUnc) jatahUnc.catatStatistik({ sukses: false, timeout: /timeout/i.test(e.message || ''), ms: Date.now() - mulaiUltra });
            } finally {
                if (pakaiFlagship) ultraBerjalan = Math.max(0, ultraBerjalan - 1);
                if (pakaiUnc) uncBerjalan = Math.max(0, uncBerjalan - 1);
            }
        }
        if (!response && modeSuruh && Date.now() >= (global.__flashKuotaSampai || 0)) {
            try {
                response = await Promise.race([
                    ai.models.generateContent({ model: 'gemini-3.8-flash', contents: bagianAudio ? [{ text: promptFinal }, bagianAudio] : promptFinal, config: { maxOutputTokens: modeSuruh ? 3000 : 1000 } }),
                    new Promise((_, tolak) => setTimeout(() => tolak(new Error('timeout 8 detik')), 8000))
                ]);
                modelDipakai = 'gemini-3.8-flash';
            } catch (e) {
                // Kuota Flash habis (429): jangan coba lagi tiap pesan
                // (log lama penuh error kuota berulang), jeda 1 jam.
                if (/429|RESOURCE_EXHAUSTED|quota/i.test(e.message || '')) {
                    global.__flashKuotaSampai = Date.now() + 60 * 60 * 1000;
                    console.log('Kuota Gemini Flash habis, diskip 1 jam, pakai Flash-Lite.');
                } else console.log('Model Flash gagal/lambat, jatuh ke Flash-Lite:', e.message);
                kesehatan.catatError('gemini-flash', e);
            }
        }
        if (!response) response = await ai.models.generateContent({ model: 'gemini-3.5-flash-lite', contents: bagianAudio ? [{ text: promptFinal }, bagianAudio] : promptFinal, config: { maxOutputTokens: modeSuruh ? 3000 : 1000 } });
        // AI minta cari internet sendiri: cari lalu tanya ulang sekali.
        const mintaCari = response.text && response.text.match(/\[CARI:([^\]]+)\]/);
        if (mintaCari && !hasilCari) {
            try {
                const jelajah = await jelajahWeb(mintaCari[1].trim());
                if (jelajah.sumber.length) {
                    console.log('🌐 Browsing atas permintaan AI:', mintaCari[1].trim(), 'via', jelajah.mesin, '-', jelajah.sumber.length, 'sumber');
                    // Prompt jawab-dari-sumber dibuat ringkas, tidak
                    // mengulang seluruh prompt sistem + konteks.
                    const prompt2 = 'Kamu HuezaAI. Jawab pertanyaan pengguna HANYA dari sumber browsing ini, bahasa Indonesia santai dan singkat, sebutkan nomor sumber [1] dan linknya. Kalau sumber tidak membuktikan, katakan tidak tahu. JANGAN keluarkan mantra CARI lagi.\n\nPertanyaan: ' + actualMessage + formatSumber(jelajah);
                    try { const hasilCari2 = await tanyaOtakTeks(prompt2, modeSuruh ? 3000 : ((message.__flagshipTerjawab || message.__uncTerjawab) ? 2000 : 1000), modeSuruh, onParsial, !!message.__flagshipTerjawab, !!message.__uncTerjawab); response = { text: hasilCari2.text }; modelDipakai = hasilCari2.model + '+cari'; if (hasilCari2.uncModel) message.__uncModel = hasilCari2.uncModel; }
                    catch (_) {
                        if (message.__uncTerjawab) { response = { text: uncModul.teksGagal() }; modelDipakai = 'inferway-unc-gagal'; message.__uncTerjawab = false; message.__uncGagal = true; }
                        else response = await ai.models.generateContent({ model: 'gemini-3.5-flash-lite', contents: prompt2, config: { maxOutputTokens: modeSuruh ? 3000 : 1000 } });
                    }
                }
            } catch (e) { console.log('Cari atas permintaan AI gagal:', e.message); }
        }
        console.log(`🤖 AI menjawab pakai ${modelDipakai}${modeSuruh ? ' (mode suruh-suruh)' : ''} dalam ${((Date.now() - mulaiAI) / 1000).toFixed(1)} detik, prompt ${promptFinal.length} karakter`);
        kesehatan.catatJawaban({ model: modelDipakai, ms: Date.now() - mulaiAI, promptChars: promptFinal.length });
        let ans = response.text || "Saya tidak dapat memproses permintaan tersebut.";
        // Jaga eksekusi setup (1 Jan 2027): intent SETUP dari pengguna
        // berotoritas WAJIB berakhir mantra yang dieksekusi sistem.
        // Model yang cuma memberi rencana/copy-paste diulang sekali
        // dengan koreksi tegas; tetap tanpa mantra = jujur belum jalan.
        if (intent === 'SETUP' && hasGodAccess && !bagianAudio
            && !/\[(SETUP_SERVER|SESUAIKAN_SERVER)\]/.test(ans)) {
            console.log('Setup tanpa mantra, mengulang sekali dengan koreksi eksekusi.');
            try {
                const koreksi = promptFinal + '\n\n[SISTEM]: Jawabanmu barusan TIDAK mengeksekusi apa pun. Pengguna menyuruh setup/terapkan SEKARANG dan kamu bisa mengeksekusi sendiri lewat mantra. Balas ulang: penjelasan singkat maksimal 3 kalimat lalu mantra JSON lengkap [SESUAIKAN_SERVER]...[/SESUAIKAN_SERVER] untuk server yang sudah ada (atau [SETUP_SERVER] hanya bila diminta dari nol/hapus semua), sesuai tema/gambaran di latar obrolan. DILARANG rencana copy-paste, DILARANG mengaku tidak bisa eksekusi.\nAI:';
                const ulang = await tanyaOtakTeks(koreksi, 3000, true, null, false, !!message.__uncTerjawab);
                if (ulang && /\[(SETUP_SERVER|SESUAIKAN_SERVER)\]/.test(ulang.text || '')) ans = ulang.text;
                else ans += '\n\n⚠️ Setupnya belum tereksekusi, mantranya tidak keluar. Coba suruh lagi: `-ai setup server ini tema ...`.';
            } catch (e) {
                console.log('Ulang setup tanpa mantra gagal:', e.message);
                ans += '\n\n⚠️ Setupnya belum tereksekusi. Coba suruh lagi: `-ai setup server ini tema ...`.';
            }
        }
        // Patuh eksekusi umum (1 Jan 2027): perintah aksi dari yang
        // berotoritas yang dijawab alasan/rencana tanpa mantra apa pun
        // diulang sekali dengan koreksi; tetap gagal = jujur belum jalan.
        if (intent === 'AKSI_SERVER' && hasGodAccess && !bagianAudio
            && !/\[[A-Z][A-Z_]+[:\]]/.test(ans)
            && /(tidak|nggak|gak) (bisa|dapat) (mengeksekusi|melakukan|menjalankan)|copy-?paste|jalankan (sendiri|perintah ini)|cukup (copy|salin)/i.test(ans)) {
            console.log('Aksi tanpa mantra (alasan/rencana), mengulang sekali.');
            try {
                const koreksi = promptFinal + '\n\n[SISTEM]: Jawabanmu barusan tidak mengeksekusi apa pun. Pengguna berotoritas menyuruh eksekusi dan itu dalam kewenanganmu sebagai bot Discord. Balas ulang singkat lalu mantra eksekusi yang tepat dari daftar mantra di prompt ini. DILARANG rencana copy-paste dan DILARANG mengaku tidak bisa, kecuali batas keras hukum/Discord ToS/token/rahasia owner.\nAI:';
                const ulang = await tanyaOtakTeks(koreksi, 3000, true, null, false, !!message.__uncTerjawab);
                if (ulang && /\[[A-Z][A-Z_]+[:\]]/.test(ulang.text || '')) ans = ulang.text;
                else ans += '\n\n⚠️ Perintahnya belum tereksekusi. Coba sebutkan aksinya lebih spesifik.';
            } catch (e) {
                console.log('Ulang aksi tanpa mantra gagal:', e.message);
                ans += '\n\n⚠️ Perintahnya belum tereksekusi. Coba sebutkan aksinya lebih spesifik.';
            }
        }
        // Perintah copy-paste palsu tidak pernah jadi eksekusi: buang
        // barisnya dari jawaban setup supaya tidak menyesatkan.
        if (intent === 'SETUP') ans = ans.split('\n').filter(b => !/^\s*!(createcategory|createchannel|createrole|addperm|setrules|announce|antispam|joinrole)\b/i.test(b)).join('\n').trim();
        if (message.__catatanFlagship) ans = message.__catatanFlagship + '\n\n' + ans;

        let showIcon = false;
        if (ans.includes('[TAMPILKAN_ICON]')) {
            showIcon = true;
            ans = ans.replace(/\[TAMPILKAN_ICON\]/g, '').trim(); 
        }

        ans = ans.replace(/\[TAHAP_SELESAI:(\d+)\]/g, (m, n) => { tugasBertahap.tandaiSelesai(message.channel.id, parseInt(n)); return ''; }).trim();
        ans = ans.replace(/\[INGAT:([^\]]+)\]/g, (m, fakta) => { if (penjagaOwner.faktaBolehDisimpan(fakta)) profilUser.tambahFakta(userId, isAbsoluteOwner ? '' : message.author.username, fakta, message.guild ? message.guild.id : 'dm'); return ''; }).trim();

        const parseId = s => s ? s.replace(/[^0-9]/g, '') : '';
        const getG = async (id) => { return await client.guilds.fetch(id).catch(()=>null); };
        const getC = async (id) => { return await client.channels.fetch(id).catch(()=>null); };
        
        const runTrigger = async (regex, handler) => {
            let m; while ((m = regex.exec(ans)) !== null) { try { await handler(m); } catch(e){ console.log('Mantra gagal:', regex.source.slice(0,40), '-', e.message); } }
            ans = ans.replace(regex, '').trim();
        };

        if (hasGodAccess) {
            await runTrigger(/\[CREATE_CATEGORY:(.+?):(.*?)\]/g, async m => { const g = await getG(parseId(m[1])); if(g) await g.channels.create({ name: m[2].trim(), type: ChannelType.GuildCategory }); });
            await runTrigger(/\[CREATE_CHANNEL:(.+?):(.+?):(.*?)\]/g, async m => { const g = await getG(parseId(m[1])); if(g) await g.channels.create({ name: m[2].trim(), type: ChannelType.GuildText, parent: parseId(m[3]) || null }); });
            await runTrigger(/\[CREATE_VOICE:(.+?):(.+?):(.*?)\]/g, async m => { const g = await getG(parseId(m[1])); if(g) await g.channels.create({ name: m[2].trim(), type: ChannelType.GuildVoice, parent: parseId(m[3]) || null }); });
            
            await runTrigger(/\[DELETE_CHANNEL:(.+?)\]/g, async m => { const c = await getC(parseId(m[1])); if(c) await c.delete(); });
            await runTrigger(/\[RENAME_CHANNEL:(.+?):(.*?)\]/g, async m => { const c = await getC(parseId(m[1])); if(c) await c.edit({ name: m[2].trim() }); });
            await runTrigger(/\[MOVE_CHANNEL:(.+?):(.*?)\]/g, async m => { const c = await getC(parseId(m[1])); if(c) { await c.setParent(parseId(m[2]) || null, { lockPermissions: false }); console.log('Channel dipindah:', c.name, '-> kategori', parseId(m[2]) || '(tanpa kategori)'); } });
            // Pengembang (31 Des 2026): reset permission overwrite channel ke normal
            // awal. Hanya jalan kalau pengguna memang menyebut permission/izin,
            // supaya mantra nyasar tidak membuka channel privat.
            const mintaResetPermission = /(permission|permis|izin)/i.test(actualMessage || '');
            await runTrigger(/\[RESET_CHANNEL_PERMISSIONS:(.*?)\]/g, async m => { if(!mintaResetPermission){ console.log('Mantra RESET_CHANNEL_PERMISSIONS diabaikan: pengguna tidak menyebut permission'); return; } const c = await getC(parseId(m[1])); if(c && c.permissionOverwrites){ await c.permissionOverwrites.set([]); console.log('Permission channel direset:', c.name); } });
            await runTrigger(/\[RESET_ALL_CHANNEL_PERMISSIONS:(.*?)\]/g, async m => { if(!mintaResetPermission){ console.log('Mantra RESET_ALL_CHANNEL_PERMISSIONS diabaikan: pengguna tidak menyebut permission'); return; } const g = await getG(parseId(m[1])); if(g){ let ok = 0, gagal = 0; for(const c of g.channels.cache.values()){ if(!c.permissionOverwrites) continue; try { if(c.permissionOverwrites.cache.size) await c.permissionOverwrites.set([]); ok++; } catch(e){ gagal++; console.log('Reset permission gagal di', c.name, '-', e.message); } } console.log('Permission semua channel direset di', g.name + ':', ok, 'channel ok,', gagal, 'gagal'); } });
            
            await runTrigger(/\[RENAME_SERVER:(.+?):(.*?)\]/g, async m => { const g = await getG(parseId(m[1])); if(g) await g.setName(m[2].trim()); });
            await runTrigger(/\[CHANGE_SERVER_ICON:(.+?):(.*?)\]/g, async m => { const g = await getG(parseId(m[1])); if(g) await g.setIcon(m[2].trim()); });
            
            await runTrigger(/\[CREATE_ROLE:(.+?):(.+?):(.*?)\]/g, async m => { const g = await getG(parseId(m[1])); let col = m[3].trim(); if(col&&!col.startsWith('#')) col='#'+col; if(g) await g.roles.create({ name: m[2].trim(), color: col||null }); });
            await runTrigger(/\[RENAME_ROLE:(.+?):(.+?):(.*?)\]/g, async m => { const g = await getG(parseId(m[1])); if(g){ const r = await g.roles.fetch(parseId(m[2])); if(r) await r.edit({ name: m[3].trim() }); } });
            await runTrigger(/\[DELETE_ROLE:(.+?):(.*?)\]/g, async m => { const g = await getG(parseId(m[1])); if(g){ const r = await g.roles.fetch(parseId(m[2])); if(r) await r.delete(); } });
            // Pengembang (31 Des 2026): copot/kasih role per-user. Dulu AI tidak bisa
            // mencopot role orang yang di-tag karena hanya ada DELETE_ROLE server.
            await runTrigger(/\[ADD_ROLE_USER:(.+?):(.+?):(.*?)\]/g, async m => { const g = await getG(parseId(m[1])); if(g){ const u = await g.members.fetch(parseId(m[2])); const r = await g.roles.fetch(parseId(m[3])); if(u && r){ await u.roles.add(r); console.log('Role', r.name, 'dikasih ke', u.user.username); } } });
            await runTrigger(/\[REMOVE_ROLE_USER:(.+?):(.+?):(.*?)\]/g, async m => { const g = await getG(parseId(m[1])); if(g){ const u = await g.members.fetch(parseId(m[2])); const r = await g.roles.fetch(parseId(m[3])); if(u && r){ await u.roles.remove(r); console.log('Role', r.name, 'dicopot dari', u.user.username); } } });
            await runTrigger(/\[REMOVE_ALL_ROLES_USER:(.+?):(.*?)\]/g, async m => { const g = await getG(parseId(m[1])); if(g){ const u = await g.members.fetch(parseId(m[2])); if(u){ const me = g.members.me || await g.members.fetch(client.user.id); const batas = me.roles.highest.position; const copot = u.roles.cache.filter(r => r.id !== g.id && !r.managed && r.position < batas); const sisa = u.roles.cache.filter(r => r.id !== g.id && !copot.has(r.id)); if(copot.size) await u.roles.remove([...copot.values()]); console.log('Semua role dicopot dari', u.user.username + ':', [...copot.values()].map(r => r.name).join(', ') || '(tidak ada)'); if(sisa.size) console.log('Role yang tidak bisa dicopot (managed/di atas bot):', [...sisa.values()].map(r => r.name).join(', ')); } } });
            
            // Pengembang (31 Des 2026): penjaga niat. AI pernah ikut mengeluarkan
            // mantra KICK padahal pengguna cuma suruh copot role, dan orangnya
            // beneran ke-kick. Mantra moderasi berat hanya jalan kalau kata
            // perintahnya memang ada di pesan pengguna.
            const perintahUser = (actualMessage || '').toLowerCase();
            const mintaKick = /\b(kick|tendang|usir)\b/.test(perintahUser) || /keluarkan[^.]*dari server/.test(perintahUser);
            const mintaBan = /\b(ban|banned)\b/.test(perintahUser);
            const mintaTimeout = /\b(timeout|time out)\b/.test(perintahUser);
            await runTrigger(/\[KICK:(.+?):(.+?):(.*?)\]/g, async m => { if(!mintaKick){ console.log('Mantra KICK diabaikan: pengguna tidak minta kick'); return; } const g = await getG(parseId(m[1])); if(g){ const u = await g.members.fetch(parseId(m[2])); if(u){ await u.kick(m[3].trim()); console.log('User di-kick:', u.user.username); } } });
            await runTrigger(/\[BAN:(.+?):(.+?):(.*?)\]/g, async m => { if(!mintaBan){ console.log('Mantra BAN diabaikan: pengguna tidak minta ban'); return; } const g = await getG(parseId(m[1])); if(g){ await g.members.ban(parseId(m[2]), { reason: m[3].trim() }); console.log('User di-ban:', parseId(m[2])); } });
            await runTrigger(/\[TIMEOUT:(.+?):(.+?):(.+?):(.*?)\]/g, async m => { if(!mintaTimeout){ console.log('Mantra TIMEOUT diabaikan: pengguna tidak minta timeout'); return; } const g = await getG(parseId(m[1])); if(g){ const u = await g.members.fetch(parseId(m[2])); if(u){ await u.timeout((parseInt(m[3].trim())||10)*60000, m[4].trim()); console.log('User di-timeout:', u.user.username); } } });
            
            await runTrigger(/\[RENAME_USER:(.+?):(.+?):(.*?)\]/g, async m => { const g = await getG(parseId(m[1])); if(g){ const u = await g.members.fetch(parseId(m[2])); if(u) await u.setNickname(m[3].trim()); } });
            // Pengembang (31 Des 2026): profil bot yang diubah pengguna HANYA display
            // per-server (nick/avatar/banner/bio di server itu), TIDAK PERNAH profil
            // global. Mantra lama tanpa id_server jatuh ke server pesan ini; di DM
            // diabaikan supaya tidak menyentuh profil asli.
            const guildDisplay = async (idServer) => idServer ? await getG(parseId(idServer)) : message.guild;
            await runTrigger(/\[SET_MY_NICKNAME:(.+?):(.*?)\]/g, async m => { const g = await getG(parseId(m[1])); if(g){ await g.members.editMe({ nick: m[2].trim() || null }); console.log('Display name bot di server', g.name, 'diganti jadi:', m[2].trim() || '(reset)'); } });
            await runTrigger(/\[SET_MY_USERNAME:(.*?)\]/g, async m => { if(message.guild){ await message.guild.members.editMe({ nick: m[1].trim() || null }); console.log('Display name bot di server', message.guild.name, 'diganti jadi:', m[1].trim()); } else console.log('SET_MY_USERNAME di DM diabaikan: profil global tidak diubah'); });
            await runTrigger(/\[SET_MY_AVATAR:(?:(\d{17,20}):)?(.*?)\]/g, async m => { const g = await guildDisplay(m[1]); if(g){ await g.members.editMe({ avatar: m[2].trim() }); console.log('Avatar display bot diganti di server', g.name); } else console.log('SET_MY_AVATAR tanpa server diabaikan: profil global tidak diubah'); });
            await runTrigger(/\[SET_MY_BANNER:(?:(\d{17,20}):)?(.*?)\]/g, async m => { const g = await guildDisplay(m[1]); if(g){ await g.members.editMe({ banner: m[2].trim() }); console.log('Banner display bot diganti di server', g.name); } else console.log('SET_MY_BANNER tanpa server diabaikan: profil global tidak diubah'); });
            await runTrigger(/\[SET_GLOBAL_BIO:([\s\S]*?)\]/g, async m => { if (isAbsoluteOwner) { const teksBio = m[1].trim().slice(0, 190); try { await client.rest.patch('/users/@me', { body: { bio: teksBio } }); } catch (e) { console.log('Bio user gagal:', e.message); } await client.rest.patch('/applications/@me', { body: { description: teksBio } }); console.log('Bio global bot diganti oleh owner'); } else console.log('SET_GLOBAL_BIO ditolak: bukan owner'); });
            await runTrigger(/\[SET_MY_BIO:(?:(\d{17,20}):)?([\s\S]*?)\]/g, async m => { const g = await guildDisplay(m[1]); if(g){ await g.members.editMe({ bio: m[2].trim().slice(0, 190) }); console.log('Bio display bot diganti di server', g.name); } else console.log('SET_MY_BIO tanpa server diabaikan: profil global tidak diubah'); });
            await runTrigger(/\[MUTE:(.+?):(.*?)\]/g, async m => { const g = await getG(parseId(m[1])); if(g){ const u = await g.members.fetch(parseId(m[2])); if(u && u.voice) await u.voice.setMute(true); } });
            await runTrigger(/\[DEAFEN:(.+?):(.*?)\]/g, async m => { const g = await getG(parseId(m[1])); if(g){ const u = await g.members.fetch(parseId(m[2])); if(u && u.voice) await u.voice.setDeaf(true); } });

            await runTrigger(/\[CREATE_EMOJI:(.+?):(.+?):(.*?)\]/g, async m => { const g = await getG(parseId(m[1])); if(!g) return; const url = m[3].trim(); const res = await fetch(url); if(!res.ok) throw new Error('unduh gambar HTTP '+res.status); let buf = Buffer.from(await res.arrayBuffer()); buf = await sharp(buf, { animated: true }).resize(128,128,{fit:'cover',position:'center'}).png().toBuffer(); const em = await g.emojis.create({ attachment: buf, name: m[2].trim().replace(/\s+/g,'_').slice(0,32) }); console.log('Emoji dibuat:', em.name, em.id); });
            await runTrigger(/\[DELETE_EMOJI:(.+?):(.*?)\]/g, async m => { const g = await getG(parseId(m[1])); if(!g) return; const target = m[2].trim().toLowerCase(); const em = g.emojis.cache.find(e => e.name.toLowerCase() === target) || g.emojis.cache.get(parseId(m[2])); if(!em) throw new Error('emoji "'+target+'" tidak ditemukan'); await em.delete(); console.log('Emoji dihapus:', em.name); });

            await runTrigger(/\[PURGE:(.+?):(.*?)\]/g, async m => { const c = await getC(parseId(m[1])) || message.channel; if(c && c.bulkDelete) { const n = parseInt(m[2]) || 10; const jumlah = Math.min(Math.max(n,1),100);
                let terhapus = await c.bulkDelete(jumlah, true).catch(() => null);
                if (!terhapus || terhapus.size === 0) {
                    const pesan = await c.messages.fetch({ limit: jumlah }).catch(() => null);
                    let hitung = 0;
                    if (pesan) for (const m of pesan.values()) { try { await m.delete(); hitung++; await new Promise(r => setTimeout(r, 300)); } catch (_) {} }
                    terhapus = { size: hitung };
                }
                console.log('Purge:', terhapus.size, 'pesan di', c.name); } });
            await runTrigger(/\[SUDO:(.+?):(.*?)\]/g, async m => { const c = await getC(parseId(m[1])); if(c) await c.send(m[2].trim()); });
            await runTrigger(/\[KIRIM:([^|\]]+)\|([\s\S]*?)\]/g, async m => {
                const target = m[1].trim().replace(/^#/, '');
                let c = await getC(parseId(target));
                if (!c && message.guild) {
                    c = message.guild.channels.cache.find(ch => ch.isTextBased() && ch.name.toLowerCase().includes(target.toLowerCase()));
                }
                if (!c) throw new Error('Channel tidak ketemu: ' + target);
                // Ubah @id dan #id mentah jadi mention beneran yang nge-ping.
                const isiPesan = m[2].trim()
                    .replace(/(?<![<@#\w])@(\d{15,20})/g, '<@$1>')
                    .replace(/(?<![<@#\w])#(\d{15,20})/g, '<#$1>');
                await c.send(isiPesan);
                console.log('Pesan dikirim ke channel:', c.name);
            });
            await runTrigger(/\[SUDO_SPAM:(.+?):(.+?):(.*?)\]/g, async m => { 
                const c = await getC(parseId(m[1])); 
                let count = parseInt(m[2]); count = count > 20 ? 20 : count; 
                if(c) { for (let i=0; i<count; i++) { await c.send(m[3].trim()); } }
            });
            await runTrigger(/\[DM:(.+?):(.*?)\]/g, async m => { const u = await client.users.fetch(parseId(m[1])); if(u) await u.send(m[2].trim()); });

            await runTrigger(/\[JOIN_VC:(.+?)\]/g, async m => { const c = await getC(parseId(m[1])); if(c&&c.isVoiceBased()) { client.voicePersist.catat(c.guild.id, c.id, joinVoiceChannel({ channelId: c.id, guildId: c.guild.id, adapterCreator: c.guild.voiceAdapterCreator, selfDeaf: false })); await message.channel.send('🔊 Aku masuk VC buat nongkrong ya. Catatan jujur: audio voice (musik/TTS/adzan) belum bisa jalan dari hostku sekarang, jadi jangan heran kalau aku diam di sana.').catch(() => {}); } });
            await runTrigger(/\[LEAVE_VC:(.+?)\]/g, async m => { client.voicePersist.lupa(parseId(m[1])); try { const con = getVoiceConnection(parseId(m[1])); if(con) con.destroy(); } catch(e){} });

            // Pengembang (31 Des 2026): mantra pantau web/screenshot/klik, hanya
            // jalan kalau pengguna memang menyebut pantau/ss/screenshot/klik.
            const mintaWeb = /(pantau|monitor|screenshot|\bss\b|klik)/i.test(actualMessage || '');
            await runTrigger(/\[WATCH_WEB:(https?:\/\/[^\]]+)\]/g, async m => { if(!mintaWeb) return; const isi = await pantauWeb.tambah(m[1].trim(), message.channel.id, userId); await message.channel.send('👀 Mulai kupantau tiap 1 menit: ' + isi.url); });
            await runTrigger(/\[UNWATCH_WEB:(https?:\/\/[^\]]+)\]/g, async m => { if(!mintaWeb) return; pantauWeb.hapus(m[1].trim(), message.channel.id); });
            const ssMantra = async (url, klik) => { try { const hasil = await screenshotWeb(url, klik); await message.channel.send({ content: '📸 ' + hasil.urlAkhir + (hasil.klikBerhasil ? '\n🖱️ Sudah kuklik: "' + hasil.klikBerhasil + '"' : ''), files: [new AttachmentBuilder(hasil.buffer, { name: 'screenshot-web.jpg' })] }); } catch (e) { message.__gagal = true; console.log('Screenshot mantra gagal:', e.message); await message.channel.send('📸 Screenshot gagal (' + String(e.message).slice(0, 160) + '). Tidak kuulang otomatis; cek URL-nya lalu coba lagi sekali ya.').catch(() => {}); } };
            await runTrigger(/\[SCREENSHOT_WEB:(https?:\/\/[^\]]+)\]/g, async m => { if(!mintaWeb) return; message.__fitur = 'SCREENSHOT'; await ssMantra(m[1].trim()); });
            await runTrigger(/\[CLICK_WEB:(https?:\/\/[^|\]]+)\|([^\]]+)\]/g, async m => { if(!mintaWeb) return; message.__fitur = 'KLIK_WEB'; await ssMantra(m[1].trim(), m[2].trim()); });

            await runTrigger(/\[SHOW_MEMBERS:(.+?):(.*?)\]/g, async m => { 
                const g = await getG(parseId(m[1])); 
                const tipeFilter = m[2].trim().toUpperCase();
                if (g) {
                    let filteredMembers = g.members.cache;
                    let titleEmbed = "👥 Daftar Member";

                    if (tipeFilter === 'ADMIN') {
                        filteredMembers = filteredMembers.filter(mem => !mem.user.bot && mem.permissions.has(PermissionsBitField.Flags.Administrator));
                        titleEmbed = "🛡️ Daftar Admin Server";
                    } else if (tipeFilter === 'BOT') {
                        filteredMembers = filteredMembers.filter(mem => mem.user.bot);
                        titleEmbed = "🤖 Daftar Bot Server";
                    } else {
                        filteredMembers = filteredMembers.filter(mem => !mem.user.bot);
                        titleEmbed = "👥 Daftar Anggota (Manusia)";
                    }

                    let memberList = filteredMembers.map(mem => `- ${mem.user.username} (ID: ${mem.id})`).join('\n');
                    
                    if (!memberList) memberList = "Tidak ada member terdeteksi untuk kategori ini.";
                    if (memberList.length > 4000) memberList = memberList.substring(0, 3950) + "...\n*(Terpotong Limit Discord)*";
                    
                    const embedList = new EmbedBuilder().setTitle(`${titleEmbed}: ${g.name}`).setDescription(memberList).setColor('#2b2d31');
                    await message.channel.send({ embeds: [embedList] });
                }
            });

            await runTrigger(/\[SHOW_ICON:(.+?)\]/g, async m => { 
                const g = await getG(parseId(m[1])); 
                if (g && g.iconURL()) {
                    const embedIcon = new EmbedBuilder().setTitle(`🖼️ Ikon Server: ${g.name}`).setImage(g.iconURL({ size: 1024, dynamic: true })).setColor('#2b2d31');
                    await message.channel.send({ embeds: [embedIcon] });
                }
            });

            await runTrigger(/\[DESTROY_SERVER:(.+?)\]/g, async m => { 
                if (isDM && isAbsoluteOwner) {
                    const g = await getG(parseId(m[1])); 
                    if (g) {
                        const channels = g.channels.cache.values();
                        for (const c of channels) {
                            try { await c.delete(); } catch(e) {}
                        }
                    }
                }
            });
        }

        // Sapaan nama di awal jawaban dibuang (kecuali pengguna menyapa duluan):
        // keluhan 31 Des 2026, bot membuka dengan "Hai huezza!" lalu menumpahkan ringkasan.
        if (!/^\s*(hai|halo|hei|hello|pagi|siang|sore|malam)\b/i.test(actualMessage || '')) {
            ans = ans.replace(/^\s*(hai|halo|hei|hello)\b[^.!?\n]{0,40}[.!]\s*/i, '');
        }
        ans = penjagaOwner.saringTeks(ans);
        if (ans.length > 4096) ans = ans.substring(0, 4000) + "...\n*(Pesan melebihi batas)*";
        if (!ans || ans.trim() === "") ans = "Tugas dilaksanakan.";

        // =================================================================
        // RADAR DM (MEMANTAU OUTPUT AI KE CONSOLE WISPBYTE)
        // =================================================================
        if (isDM) {
            let logAns = ans.replace(/\n/g, ' '); 
            if (logAns.length > 300) logAns = logAns.substring(0, 300) + "..."; 
            console.log(`📤 [DM KELUAR] Untuk: ${message.author.username}`);
            console.log(`🤖 Balasan AI: ${logAns}\n`);
        }

        // Lencana Hueza Ultra: embed emas + footer khusus, biar jawaban
        // flagship kerasa spesial dan gampang dikenali.
        const embedAI = new EmbedBuilder().setColor((message.__uncTerjawab || message.__uncGagal) ? '#c0392b' : (message.__flagshipTerjawab ? '#f5c518' : '#2b2d31')).setAuthor({ name: "Hueza AI", iconURL: client.user.displayAvatarURL() })
            .setDescription(ans).setFooter({ text: message.__uncTerjawab ? `🔓 ${uncModul.NAMA_UNC} • ${uncModul.namaModelSingkat(message.__uncModel)}` : (message.__uncGagal ? `🔓 ${uncModul.NAMA_UNC} • lagi gagal` : (message.__flagshipTerjawab ? `🚀 ${flagshipModul.NAMA_FLAGSHIP} • mikir lebih lama` : 'AI Mode')) }).setTimestamp();

        if (showIcon && !isDM && message.guild && message.guild.iconURL()) {
            embedAI.setImage(message.guild.iconURL({ size: 1024, dynamic: true }));
        }

        // Pengembang (31 Des 2026): blok [FILE:nama]...[/FILE] jadi lampiran.
        const lampiranFile = [];
        ans = ans.replace(/\[FILE:([^\]]+)\]([\s\S]*?)\[\/FILE\]/g, (m, nama, isi) => {
            const namaBersih = nama.trim().replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 80) || 'file.txt';
            lampiranFile.push(new AttachmentBuilder(Buffer.from(isi.replace(/^\n|\n$/g, ''), 'utf8'), { name: namaBersih }));
            return `📎 File **${namaBersih}** terlampir di bawah.`;
        });
        const blokVideo = ans.match(/\[VIDEO(?::([a-z]+))?\]([\s\S]*?)\[\/VIDEO\]/i);
        if (blokVideo) {
            ans = ans.replace(blokVideo[0], '🎬 Video terlampir di bawah.').trim();
            try {
                const bufVideo = await buatVideo(blokVideo[2].split('\n'), blokVideo[1]);
                lampiranFile.push(new AttachmentBuilder(bufVideo, { name: 'hueza-video.mp4' }));
            } catch (e) { console.log('Gagal buat video:', e.message); ans += '\n(Maaf, videonya gagal dibuat.)'; }
        }
        const blokLagu = ans.match(/\[LAGU:([^\]]+)\]/);
        if (blokLagu) {
            ans = ans.replace(blokLagu[0], '').trim();
            try {
                const lagu = await cariLagu(blokLagu[1].trim());
                const menit = Math.floor(lagu.durasiMs / 60000), detik = String(Math.floor(lagu.durasiMs % 60000 / 1000)).padStart(2, '0');
                let linkYoutube = '';
                try { linkYoutube = `\nDengar full di YouTube: ${await cariYoutube(lagu.judul, lagu.artis)}`; }
                catch (e) { console.log('Gagal cari youtube:', e.message); }
                ans += `\n\n🎵 **${lagu.judul}** — ${lagu.artis}\nAlbum: ${lagu.album} • Durasi: ${menit}:${detik}\nDengar full: ${lagu.url}${linkYoutube}\nPreview 30 detik terlampir di bawah.`;
                if (lagu.cover) embedAI.setImage(lagu.cover);
                if (lagu.preview) {
                    const resPrev = await fetch(lagu.preview);
                    if (resPrev.ok) lampiranFile.push(new AttachmentBuilder(Buffer.from(await resPrev.arrayBuffer()), { name: 'preview.mp3' }));
                }
            } catch (e) { console.log('Gagal cari lagu:', e.message); ans += '\n(Maaf, lagunya tidak ketemu.)'; }
        }
        const blokGambar = ans.match(/\[GAMBAR:([^\]]+)\]/);
        if (blokGambar) {
            ans = ans.replace(blokGambar[0], '🎨 Gambar terlampir di bawah.').trim();
            try {
                // Pollinations kadang balas 402/429 saat sibuk: coba ulang 3x.
                let berhasilGambar = false;
                for (let coba = 0; coba < 3 && !berhasilGambar; coba++) {
                    const urlGambar = 'https://image.pollinations.ai/prompt/' + encodeURIComponent(blokGambar[1].trim()) + '?width=1024&height=1024&nologo=true&seed=' + Math.floor(Math.random() * 999999);
                    const resGambar = await fetch(urlGambar);
                    if (resGambar.ok) { const g = await kompresGambar(Buffer.from(await resGambar.arrayBuffer()), 'hueza-gambar.jpg'); lampiranFile.push(new AttachmentBuilder(g.buffer, { name: g.nama })); berhasilGambar = true; }
                    else { console.log('Pollinations HTTP ' + resGambar.status + ', coba lagi...'); await new Promise(r => setTimeout(r, 4000)); }
                }
                if (!berhasilGambar) throw new Error('Pollinations sibuk');
            } catch (e) { console.log('Gagal buat gambar:', e.message); ans += '\n(Maaf, gambarnya gagal dibuat.)'; }
        }
        const blokSetup = ans.match(/\[SETUP_SERVER\]([\s\S]*?)\[\/SETUP_SERVER\]/);
        if (blokSetup && hasGodAccess) {
            ans = ans.replace(blokSetup[0], '').trim();
            try {
                const rencana = parseRencana(blokSetup[1]);
                const guildTarget = (rencana.server_id && /^\d+$/.test(String(rencana.server_id)) ? client.guilds.cache.get(String(rencana.server_id)) : [...client.guilds.cache.values()].find(g => g.name.toLowerCase() === String(rencana.server_id || rencana.nama_server || '').toLowerCase())) || message.guild;
                const hasil = await setupServer(guildTarget, rencana);
                ans += `\n\n🏗️ Setup selesai: ${hasil.kategori} kategori, ${hasil.channel} channel, ${hasil.role} role dibuat.` + (hasil.gagal.length ? `\nGagal sebagian: ${hasil.gagal.slice(0,5).join('; ')}` : '');
                console.log('Setup server di', guildTarget && guildTarget.name, JSON.stringify(hasil));
            } catch (e) { console.log('Gagal setup server:', e.message); ans += '\n(Maaf, setup servernya gagal: ' + e.message + ')'; }
        }
        const blokSesuaikan = ans.match(/\[SESUAIKAN_SERVER\]([\s\S]*?)\[\/SESUAIKAN_SERVER\]/);
        if (blokSesuaikan && hasGodAccess) {
            ans = ans.replace(blokSesuaikan[0], '').trim();
            try {
                const rencana = parseRencana(blokSesuaikan[1]);
                const guildTarget2 = (rencana.server_id && /^\d+$/.test(String(rencana.server_id)) ? client.guilds.cache.get(String(rencana.server_id)) : [...client.guilds.cache.values()].find(g => g.name.toLowerCase() === String(rencana.server_id || rencana.nama_server || '').toLowerCase())) || message.guild;
                const hasil = await sesuaikanServer(guildTarget2, rencana);
                ans += `\n\n🛠️ Penyesuaian selesai: ${hasil.rename} rename, ${hasil.pindah} channel dipindah, ${hasil.kategori} kategori baru, ${hasil.channel} channel baru, ${hasil.role} role baru.` + (hasil.gagal.length ? `\nGagal sebagian: ${hasil.gagal.slice(0,5).join('; ')}` : '');
                console.log('Sesuaikan server:', JSON.stringify(hasil));
            } catch (e) { console.log('Gagal sesuaikan server:', e.message); ans += '\n(Maaf, penyesuaiannya gagal: ' + e.message + ')'; }
        }
        // Blok rencana yang kepotong (tidak ada penutup) jangan bocor ke chat.
        ans = ans.replace(/\[(SETUP_SERVER|SESUAIKAN_SERVER)\][\s\S]*$/, '').trim();
        const blokNgomong = ans.match(/\[NGOMONG:([^\]]+)\]/);
        if (blokNgomong) {
            ans = ans.replace(blokNgomong[0], '🔊 Suaraku terlampir di bawah.').trim();
            try {
                const audio = await buatSuara(blokNgomong[1].trim());
                lampiranFile.push(new AttachmentBuilder(audio, { name: 'hueza-suara.mp3' }));
            } catch (e) { console.log('Gagal TTS:', e.message); ans += '\n(Suaranya gagal dibuat.)'; }
        }
        const blokIngatkan = ans.match(/\[INGATKAN:([^|\]]+)\|([^\]]+)\]/);
        if (blokIngatkan) {
            ans = ans.replace(blokIngatkan[0], '').trim();
            let w;
            const rel = blokIngatkan[1].trim().match(/^\+(\d+)\s*(detik|menit|jam)$/i);
            if (rel) {
                const mult = { detik: 1000, menit: 60000, jam: 3600000 }[rel[2].toLowerCase()];
                w = new Date(Date.now() + parseInt(rel[1], 10) * mult);
            } else w = new Date(blokIngatkan[1].trim());
            if (!isNaN(w) && w.getTime() > Date.now()) {
                pengingat.tambah({ waktu: w.toISOString(), teks: blokIngatkan[2].trim(), userId, channelId: message.channel.id });
                console.log('Pengingat dijadwalkan:', w.toISOString(), blokIngatkan[2].trim());
            } else ans += '\n(Waktu pengingatnya nggak valid, coba sebut jamnya lebih jelas.)';
        }
        const blokReact = ans.match(/\[REACT:([^\]]+)\]/);
        if (blokReact) {
            ans = ans.replace(blokReact[0], '').trim();
            try { await message.react(blokReact[1].trim()); } catch (e) { console.log('Gagal react:', e.message); }
        }
        const blokBg = ans.match(/\[HAPUS_BG:([^\]]+)\]/);
        if (blokBg) {
            ans = ans.replace(blokBg[0], '✂️ Background sudah dihapus, PNG transparan terlampir di bawah.').trim();
            try {
                const { removeBackground } = require('@imgly/background-removal-node');
                const blobBg = await removeBackground(blokBg[1].trim());
                lampiranFile.push(new AttachmentBuilder(Buffer.from(await blobBg.arrayBuffer()), { name: 'tanpa-background.png' }));
            } catch (e) { console.log('Gagal hapus background:', e.message); ans += '\n(Maaf, background-nya gagal dihapus.)'; }
        }
        embedAI.setDescription(ans.slice(0, 4096));
        // Kirim final: kalau pengalir sudah menampilkan parsial, edit
        // pesan yang sama jadi final utuh (lampiran menyusul sebagai
        // pesan terpisah hanya bila ada). Kalau belum tampil dan
        // jawabannya layak, simulasi progresif singkat dari teks
        // final (provider non-streaming, mis. Gemini fallback).
        // Selain itu persis perilaku lama: satu reply embed + file.
        if (pengalir) await pengalir.berhenti();
        const adaGambarEmbed = !!(showIcon && !isDM && message.guild && message.guild.iconURL());
        if (pengalir && pengalir.pesan) {
            try {
                await pengalir.pesan.edit({ embeds: [embedAI] });
                if (lampiranFile.length) await message.channel.send({ files: lampiranFile });
            } catch (e) {
                console.log('Edit final pengalir gagal, kirim biasa:', e.message);
                await message.reply({ embeds: [embedAI], files: lampiranFile });
            }
        } else if (mengalir.layakProgresif(ans, { adaLampiran: lampiranFile.length > 0, adaGambarEmbed })) {
            const langkah = mengalir.rencanaLangkah(ans);
            let pesanProgresif = null;
            try {
                for (const potongan of langkah) {
                    const embedLangkah = new EmbedBuilder().setColor('#2b2d31')
                        .setAuthor({ name: 'Hueza AI', iconURL: client.user.displayAvatarURL() })
                        .setDescription(mengalir.tampilanParsial(potongan).slice(0, 4096))
                        .setFooter({ text: 'AI Mode' }).setTimestamp();
                    if (!pesanProgresif) { pesanProgresif = await message.reply({ embeds: [embedLangkah] }); catatTerputus(message.id, message.channel.id, pesanProgresif.id); }
                    else await pesanProgresif.edit({ embeds: [embedLangkah] });
                    await new Promise(r => setTimeout(r, 1000));
                }
                if (pesanProgresif) await pesanProgresif.edit({ embeds: [embedAI] });
                else await message.reply({ embeds: [embedAI], files: lampiranFile });
            } catch (e) {
                console.log('Progresif gagal, kirim final biasa:', e.message);
                if (pesanProgresif) {
                    try { await pesanProgresif.edit({ embeds: [embedAI] }); }
                    catch (_) { await message.reply({ embeds: [embedAI], files: lampiranFile }); }
                } else await message.reply({ embeds: [embedAI], files: lampiranFile });
            }
        } else {
            await message.reply({ embeds: [embedAI], files: lampiranFile });
        }
        // Final sudah terkirim utuh: catatan terputus tidak perlu lagi.
        if (pengalir) pengalir.tandaiFinal();
        hapusTerputus(message.id);
    } catch (error) {
        message.__gagal = true;
        console.log('AI gagal total:', error.message);
        kesehatan.catatError('ai-total', error);
        if (pengalir) await pengalir.berhenti();
        if (pengalir && pengalir.pesan) {
            await pengalir.pesan.edit({ content: 'Terjadi kendala dalam memproses pemikiran saya.', embeds: [] })
                .catch(() => message.reply({ content: 'Terjadi kendala dalam memproses pemikiran saya.' }).catch(() => {}));
        } else {
            await message.reply({ content: `Terjadi kendala dalam memproses pemikiran saya.` }).catch(() => {});
        }
        hapusTerputus(message.id);
    }
}
client.on('messageCreate', (message) => { tanganiPesan(message).catch(e => { console.log('tanganiPesan gagal:', e.message); kesehatan.catatError('tanganiPesan', e); }); });
buatPanelWeb({ client, tanganiPesan, ChannelType, Collection });

// Pemulihan setelah restart/ganti mesin (1 Jan 2027, permintaan Hapis:
// tidak ada celah kelihatan). Dua bagian, keduanya dibatasi ketat:
// 1. Jawaban parsial menggantung dari proses sebelumnya: hapus
//    parsialnya, ulangi pesan pemicunya sekali (klaim dilepas dulu).
// 2. Pesan pemicu yang masuk selama bot mati (30 menit terakhir,
//    maks 10, tertua dulu): jawab hanya yang belum terjawab dan
//    belum selesai menurut dedupe persisten.
async function pulihkanSetelahRestart() {
    const waktuSiap = Date.now();
    const batas = waktuSiap - 30 * 60 * 1000;
    // --- 1. Parsial menggantung ---
    for (const rec of bacaTerputus()) {
        try {
            const channel = await client.channels.fetch(rec.channelId).catch(() => null);
            if (!channel) { hapusTerputus(rec.pemicuId); continue; }
            const parsial = await channel.messages.fetch(rec.parsialId).catch(() => null);
            const deskripsi = parsial && parsial.embeds[0] ? (parsial.embeds[0].description || '') : '';
            if (parsial && deskripsi && !deskripsi.trimEnd().endsWith('▍')) {
                // Ternyata final sudah terkirim sebelum mati: beres.
                fase1.tandaiSelesai(rec.pemicuId);
                hapusTerputus(rec.pemicuId);
                continue;
            }
            const pemicu = await channel.messages.fetch(rec.pemicuId).catch(() => null);
            hapusTerputus(rec.pemicuId);
            if (parsial) await parsial.delete().catch(() => {});
            if (pemicu && !pemicu.author.bot) {
                console.log('Jawaban terputus restart, mengulang pemicu:', rec.pemicuId);
                fase1.lepasKlaim(rec.pemicuId);
                await tanganiPesan(pemicu).catch(e => console.log('Ulang jawaban terputus gagal:', e.message));
            } else if (parsial) {
                await channel.send('Maaf, jawabanku tadi terputus karena restart dan pesan aslinya tidak ketemu. Tanya lagi ya. 🙏').catch(() => {});
                fase1.tandaiSelesai(rec.pemicuId);
            }
        } catch (e) { console.log('Pulihkan jawaban terputus gagal:', e.message); }
    }
    // --- 2. Pesan pemicu selama bot mati ---
    const kandidat = [];
    const kumpulkan = async (channel) => {
        try {
            const pesan = await channel.messages.fetch({ limit: 25 });
            const daftar = [...pesan.values()];
            const sudahDijawab = new Set(daftar
                .filter(m => m.author.id === client.user.id && m.reference && m.reference.messageId)
                .map(m => m.reference.messageId));
            for (const m of daftar) {
                if (m.author.bot) continue;
                if (m.createdTimestamp < batas || m.createdTimestamp >= waktuSiap) continue;
                const isDM = m.channel.type === ChannelType.DM;
                const pemicu = isDM
                    || m.content.toLowerCase().startsWith('-ai ')
                    || (m.mentions && m.mentions.repliedUser && m.mentions.repliedUser.id === client.user.id);
                if (!pemicu) continue;
                if (sudahDijawab.has(m.id)) continue;
                if (fase1.sudahSelesai(m.id)) continue;
                kandidat.push(m);
            }
        } catch (_) { /* channel tidak bisa dibaca: lewati */ }
    };
    // DM: yang ada di cache + DM owner.
    const dmChannels = new Map();
    client.channels.cache.filter(c => c.type === ChannelType.DM).forEach(c => dmChannels.set(c.id, c));
    if (config.ownerId) {
        const owner = await client.users.fetch(config.ownerId).catch(() => null);
        if (owner) {
            const dm = await owner.createDM().catch(() => null);
            if (dm) dmChannels.set(dm.id, dm);
        }
    }
    for (const ch of dmChannels.values()) await kumpulkan(ch);
    // Channel server: hanya yang pesan terakhirnya masih dalam jendela.
    const waktuSnowflake = (id) => Number((BigInt(id) >> 22n) + 1420070400000n);
    let channelDicek = 0;
    for (const guild of client.guilds.cache.values()) {
        for (const ch of guild.channels.cache.values()) {
            if (channelDicek >= 60) break;
            if (![ChannelType.GuildText, ChannelType.GuildAnnouncement, ChannelType.PublicThread, ChannelType.PrivateThread].includes(ch.type)) continue;
            if (!ch.lastMessageId || waktuSnowflake(ch.lastMessageId) < batas) continue;
            const izin = ch.permissionsFor ? ch.permissionsFor(client.user) : null;
            if (izin && !(izin.has(PermissionsBitField.Flags.ViewChannel) && izin.has(PermissionsBitField.Flags.ReadMessageHistory) && izin.has(PermissionsBitField.Flags.SendMessages))) continue;
            channelDicek++;
            await kumpulkan(ch);
        }
    }
    kandidat.sort((a, b) => a.createdTimestamp - b.createdTimestamp);
    const dipilih = kandidat.slice(0, 10);
    if (dipilih.length) console.log('Susulan setelah restart:', dipilih.length, 'pesan pemicu belum terjawab (dari', kandidat.length, 'kandidat)');
    for (const m of dipilih) {
        // Terklaim tapi belum selesai = terputus di proses sebelumnya:
        // lepas klaim supaya bisa diproses sekali ini.
        if (fase1.terklaimBelumSelesai(m.id)) fase1.lepasKlaim(m.id);
        await tanganiPesan(m).catch(e => console.log('Susulan pesan gagal:', e.message));
    }
}

client.once('clientReady', async () => {
    console.log(`Bot AI Murni berhasil login sebagai ${client.user.tag}`);
    kesehatan.tandaiMulai();
    await client.voicePersist.pulihkan();
    pantauWeb.mulai();
    fase1.mulaiBackup();
    pengingat.mulai(client);
    rencanaModul.mulaiPengingatRencana(client);
    client.guilds.cache.forEach(guild => guild.members.fetch().catch(console.error));
    pulihkanSetelahRestart().catch(e => console.log('Pemulihan setelah restart gagal:', e.message));
    // Status/activity diatur panel-web (profil tersimpan); tanpa status = tanpa titik status.
});

client.login(config.token);