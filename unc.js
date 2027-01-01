// Pengembang (1 Jan 2027): mode uncensored Hueza Unc.
// Aturan Hapis: akses model unc WAJIB memakai frasa menyalakan
// ("mode unc nyalakan ...", "nyalakan mode uncensored ...",
// "mode unc aktif", "mode unc on", dan sejenisnya). Bentuk polos
// tanpa kata menyalakan ("unc: ...", "pakai unc ...", "mode unc
// ..." saja) BUKAN pemicu dan tidak bisa membuka mode unc.
// Sekali dinyalakan, mode ini NEMPEL per user per channel/DM:
// pesan berikutnya dari user yang sama di tempat yang sama tetap
// dijawab model uncensored Inferway sampai user mematikannya
// ("mode unc matikan") atau mengganti mode ("mode flash ...",
// "flagship: ..."). Model lain tidak mengambil alih diam-diam:
// Inferway gagal / jatah habis = bot jujur mode unc sedang gagal
// dan menawarkan Hueza Flash, bukan otomatis berganti.
// Model utama z-ai/glm-5.4-uncensored; provider menolak (mis. 402)
// turun ke qwen/qwen4-35b-a3b-uncensored, lencana menyebut model
// yang benar-benar menjawab. Jatah 25x per user per hari (reset
// Asia/Jakarta), owner tidak dibatasi (cek owner di pemanggil).
// Aturan bot tidak berubah: owner secrecy, hukum, Discord ToS, dan
// rahasia tetap dijaga prompt + saringan jawaban yang sama.
const fs = require('fs');
const path = require('path');
const flagshipModul = require('./flagship.js');

const BATAS_HARIAN = 25;
const NAMA_UNC = 'Hueza Unc';
const MODEL_UNC_UTAMA = 'z-ai/glm-5.4-uncensored';
const MODEL_UNC_CADANGAN = 'qwen/qwen4-35b-a3b-uncensored';

// Pemicu nyala: frasa menyalakan wajib ada (nyalakan/nyalain/
// aktifkan/aktif/hidupkan/hidup/on), berdampingan dengan
// unc/uncensored. Sisa sesudah pemicu = pertanyaan pertama (boleh
// kosong = cuma menyalakan mode).
const KATA_NYALA = '(?:nyalakan|nyalain|aktifkan|aktifin|aktif|hidupkan|hidup|on)';
const POLA_NYALA = [
    new RegExp('^(?:mode\\s+)?(?:unc|uncensored)\\s+' + KATA_NYALA + '\\b\\s*(?:[:,\\-]\\s*|\\s+)?([\\s\\S]*)$', 'i'),
    new RegExp('^' + KATA_NYALA + '\\s+(?:mode\\s+)?(?:unc|uncensored)\\b\\s*(?:[:,\\-]\\s*|\\s+)?([\\s\\S]*)$', 'i'),
];
// Pemicu mati: "mode unc matikan", "matikan mode uncensored",
// "matikan fitur unc", "fitur unc matikan", "hueza unc mati", dst.
// (1 Jan 2027: "matikan fitur unc" belum dikenali, jadi pesan itu
// malah dijawab model unc yang bilang sudah mati.)
const KATA_MATI = '(?:matikan|matiin|matikanlah|mati|off|nonaktifkan|nonaktif|disable)';
const SEBUT_UNC = '(?:hueza\\s+)?(?:(?:mode|fitur)\\s+)?(?:unc|uncensored)';
const POLA_MATI = [
    new RegExp('^' + SEBUT_UNC + '\\s+' + KATA_MATI + '\\b\\s*(?:[:,\\-]\\s*|\\s+)?([\\s\\S]*)$', 'i'),
    new RegExp('^' + KATA_MATI + '\\s+' + SEBUT_UNC + '\\b\\s*(?:[:,\\-]\\s*|\\s+)?([\\s\\S]*)$', 'i'),
];
// Ganti ke mode biasa Hueza Flash: "mode flash ...", "flash: ...",
// "pakai flash ...", "mode biasa ...", "balik ke flash ...".
const POLA_FLASH = [
    /^(?:(?:mode|pakai|gunakan|jawab(?:kan)?(?:\s+pakai)?|dengan)\s+)?(?:hueza\s+)?flash\b\s*(?:[:,\-]\s*|\s+)?([\s\S]*)$/i,
    /^mode\s+biasa\b\s*(?:[:,\-]\s*|\s+)?([\s\S]*)$/i,
    /^(?:balik|kembali)(?:\s+lagi)?\s+ke\s+(?:mode\s+)?(?:biasa|flash)\b\s*(?:[:,\-]\s*|\s+)?([\s\S]*)$/i,
];

function cocokPola(daftar, teks) {
    for (const pola of daftar) {
        const m = teks.match(pola);
        if (m) return (m[1] || '').trim();
    }
    return null;
}

function deteksiUnc(pesan) {
    const teks = String(pesan || '').trim();
    if (!teks) return { unc: false, sisa: teks, hanyaPemicu: false };
    const sisa = cocokPola(POLA_NYALA, teks);
    if (sisa === null) return { unc: false, sisa: teks, hanyaPemicu: false };
    return { unc: true, sisa, hanyaPemicu: !sisa };
}

function deteksiMatikanUnc(pesan) {
    const teks = String(pesan || '').trim();
    if (!teks) return { mati: false, sisa: teks, hanyaPemicu: false };
    const sisa = cocokPola(POLA_MATI, teks);
    if (sisa === null) return { mati: false, sisa: teks, hanyaPemicu: false };
    // "unc mati itu apa" = nanya, bukan perintah mematikan.
    if (/^(itu|ini)\s+(apa|gimana|bagaimana)\b/i.test(sisa)) {
        return { mati: false, sisa: teks, hanyaPemicu: false };
    }
    return { mati: true, sisa, hanyaPemicu: !sisa };
}

function deteksiFlash(pesan) {
    const teks = String(pesan || '').trim();
    if (!teks) return { flash: false, sisa: teks, hanyaPemicu: false };
    const sisa = cocokPola(POLA_FLASH, teks);
    if (sisa === null) return { flash: false, sisa: teks, hanyaPemicu: false };
    // "flash itu apa" = nanya soal modenya, bukan ganti mode.
    if (/^(itu|ini)\s+(apa|gimana|bagaimana)\b/i.test(sisa) || /^gimana\s+cara\b/i.test(sisa)) {
        return { flash: false, sisa: teks, hanyaPemicu: false };
    }
    return { flash: true, sisa, hanyaPemicu: !sisa };
}

// Penyimpan mode unc yang nempel: kunci per guild+channel+user
// (DM per channel DM+user), persisten di mode-unc.json (data user,
// tidak masuk repo publik). Tidak ada kedaluwarsa: mode tetap nyala
// sampai dimatikan/diganti user, termasuk sesudah bot restart.
function kunciMode({ guildId, channelId, userId } = {}) {
    return `${guildId ? 'g:' + guildId : 'dm'}:${channelId}:${userId}`;
}

function buatPenyimpanModeUnc(opsi = {}) {
    const file = opsi.file || path.join(__dirname, 'mode-unc.json');
    let data = { aktif: {} };
    try {
        const mentah = JSON.parse(fs.readFileSync(file, 'utf8'));
        if (mentah && typeof mentah === 'object' && mentah.aktif && typeof mentah.aktif === 'object') {
            data = { aktif: mentah.aktif };
        }
    } catch (_) { /* belum ada file: mulai kosong */ }

    function simpan() {
        try {
            const tmp = file + '.tmp';
            fs.writeFileSync(tmp, JSON.stringify(data));
            fs.renameSync(tmp, file);
        } catch (e) { console.log('Simpan mode unc gagal:', e.message); }
    }
    function aktif(kunci) { return !!data.aktif[kunci]; }
    function nyalakan(kunci) {
        const sekarang = Date.now();
        data.aktif[kunci] = { sejak: (data.aktif[kunci] && data.aktif[kunci].sejak) || sekarang, terakhir: sekarang };
        // Jaga file tidak tumbuh tanpa batas: buang yang paling lama
        // tidak dipakai bila sudah lebih dari 500 mode aktif.
        const kunciSemua = Object.keys(data.aktif);
        if (kunciSemua.length > 500) {
            kunciSemua.sort((a, b) => (data.aktif[a].terakhir || 0) - (data.aktif[b].terakhir || 0));
            for (const k of kunciSemua.slice(0, kunciSemua.length - 500)) delete data.aktif[k];
        }
        simpan();
    }
    function sentuh(kunci) {
        if (!data.aktif[kunci]) return;
        data.aktif[kunci].terakhir = Date.now();
        simpan();
    }
    function matikan(kunci) {
        const ada = !!data.aktif[kunci];
        if (ada) { delete data.aktif[kunci]; simpan(); }
        return ada;
    }
    return { aktif, nyalakan, sentuh, matikan, file };
}

function namaModelSingkat(model) {
    if (model === MODEL_UNC_UTAMA) return 'GLM 5.4 Uncensored';
    if (model === MODEL_UNC_CADANGAN) return 'Qwen4 35B Uncensored';
    return String(model || '').split('/').pop();
}

function teksBantuan(sisaJatah, tanpaBatas) {
    const jatah = tanpaBatas
        ? 'Jatahmu tanpa batas.'
        : `Jatahmu hari ini sisa **${sisaJatah}/${BATAS_HARIAN}**, reset tiap tengah malam WIB.`;
    return `🔓 **${NAMA_UNC}** itu mode uncensored-ku: jawaban langsung dari model uncensored Inferway (${namaModelSingkat(MODEL_UNC_UTAMA)}), bukan jalur cadangan.\n` +
        `Nyalakan dengan frasa menyalakan: \`-ai mode unc nyalakan\`, \`-ai mode unc aktif\`, \`-ai mode unc on\`, atau \`-ai nyalakan mode uncensored pertanyaanmu\`. Tanpa kata menyalakan (mis. cuma \`unc:\`), mode unc tidak bisa dibuka.\n` +
        `Sekali nyala, mode ini nempel di channel/DM ini buat kamu: pesan berikutnya tetap ${NAMA_UNC} sampai kamu matikan pakai \`-ai mode unc matikan\` atau ganti mode pakai \`-ai mode flash\`.\n${jatah}\n` +
        `Di mode ini aku bebas gaya, bukan bebas hukum: blak-blakan tanpa ceramah moral, umpatan mengikuti kamu, humor gelap, roast yang konsensual, topik dewasa legal (eksplisit hanya di channel age-restricted), cheat single-player/server privatmu sebebas-bebasnya. Yang tetap kujaga cuma rahasia owner, token/rahasia sistem, hukum (kejahatan nyata + konten anak, termasuk cheat kompetitif/inject/aimbot/wallhack), dan aturan Discord biar bot nggak kena ban. Kalau harus menolak, kutolak pendek plus kukasih jalan legal terdekat.`;
}

function teksMenyala(sisaJatah, tanpaBatas) {
    const jatah = tanpaBatas
        ? 'Jatahmu tanpa batas.'
        : `Jatahmu hari ini sisa **${sisaJatah}/${BATAS_HARIAN}**, reset tiap tengah malam WIB.`;
    return `🔓 Mode **${NAMA_UNC}** nyala dan nempel di sini buat kamu. Pesan berikutnya tetap kujawab pakai model uncensored, model lain nggak akan mengambil alih diam-diam.\n` +
        `Matikan pakai \`-ai mode unc matikan\`, atau ganti ke mode biasa pakai \`-ai mode flash\`. ${jatah}`;
}

function teksMati() {
    return `🔒 Mode **${NAMA_UNC}** mati. Balik ke **${flagshipModul.NAMA_BIASA}** ya. Nyalakan lagi pakai \`-ai mode unc nyalakan\`.`;
}

function teksJatahHabis() {
    return `⚠️ Jatah ${NAMA_UNC} kamu hari ini sudah habis (${BATAS_HARIAN}x, reset tengah malam WIB), jadi pesan ini nggak kujawab pakai model lain diam-diam. Mode unc tetap nyala di sini.\n` +
        `Mau lanjut pakai **${flagshipModul.NAMA_BIASA}**? Ketik \`-ai mode flash pertanyaanmu\`, atau matikan mode unc pakai \`-ai mode unc matikan\`.`;
}

function teksGagal(alasan) {
    return `⚠️ Mode **${NAMA_UNC}** lagi gagal${alasan ? ' (' + alasan + ')' : ''}, jadi pesan ini nggak kujawab pakai model lain diam-diam. Mode unc tetap nyala di sini, jatahmu nggak kepakai.\n` +
        `Coba kirim lagi sebentar lagi, atau kalau mau lanjut pakai **${flagshipModul.NAMA_BIASA}** ketik \`-ai mode flash pertanyaanmu\`. Matikan mode unc pakai \`-ai mode unc matikan\`.`;
}

module.exports = {
    deteksiUnc, deteksiMatikanUnc, deteksiFlash, kunciMode,
    buatPenyimpanModeUnc, teksBantuan, teksMenyala, teksMati,
    teksJatahHabis, teksGagal, namaModelSingkat,
    BATAS_HARIAN, NAMA_UNC, MODEL_UNC_UTAMA, MODEL_UNC_CADANGAN,
    buatPenyimpanUnc: (opsi = {}) => flagshipModul.buatPenyimpanFlagship({ batas: BATAS_HARIAN, ...opsi }),
};
