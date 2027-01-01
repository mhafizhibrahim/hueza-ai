// Pengembang (1 Jan 2027): mode uncensored Hueza Unc. Pemicu eksplisit
// di awal pesan -ai ("unc: ...", "mode unc ...", "pakai unc ...",
// "uncensored: ...") langsung memakai model uncensored Inferway,
// bukan jalur cadangan. Model utama z-ai/glm-5.4-uncensored; kalau
// provider menolak (mis. 402 saldo/model berbayar), turun ke
// qwen/qwen4-35b-a3b-uncensored dan lencana menyebut model yang
// benar-benar menjawab. Jatah 25x per user per hari (reset
// Asia/Jakarta), owner tidak dibatasi (cek owner di pemanggil).
// Aturan bot tidak berubah: owner secrecy, hukum, Discord ToS, dan
// rahasia tetap dijaga prompt + saringan jawaban yang sama.
const flagshipModul = require('./flagship.js');

const BATAS_HARIAN = 25;
const NAMA_UNC = 'Hueza Unc';
const MODEL_UNC_UTAMA = 'z-ai/glm-5.4-uncensored';
const MODEL_UNC_CADANGAN = 'qwen/qwen4-35b-a3b-uncensored';

// "mode unc nyalakan" / "unc nyalakan" tanpa pertanyaan = bantuan.
// Kata unc di tengah obrolan ("unc itu apa") bukan pemicu.
const POLA_SAJA = /^(?:mode\s+)?(?:unc|uncensored)(?:\s+(?:nyalakan|hidupkan|on))?\s*[?:.!]*$/i;
const POLA_PEMICU = /^(?:(?:mode|pakai|gunakan|jawab(?:kan)?(?:\s+pakai)?|dengan)\s+)?(?:unc|uncensored)(?:\s+(?:nyalakan|hidupkan|on))?\s*(?:[:,\-]\s*|\s+)([\s\S]+)$/i;

function deteksiUnc(pesan) {
    const teks = String(pesan || '').trim();
    if (!teks) return { unc: false, sisa: teks, hanyaPemicu: false };
    if (POLA_SAJA.test(teks)) return { unc: true, sisa: '', hanyaPemicu: true };
    const m = teks.match(POLA_PEMICU);
    if (!m) return { unc: false, sisa: teks, hanyaPemicu: false };
    const sisa = m[1].trim();
    if (/^(itu|ini)\s+(apa|gimana|bagaimana)\b/i.test(sisa) || /^gimana\s+cara\b/i.test(sisa)) {
        return { unc: false, sisa: teks, hanyaPemicu: false };
    }
    return { unc: true, sisa, hanyaPemicu: false };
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
        `Cara pakai: \`-ai unc: pertanyaanmu\` atau \`-ai mode unc nyalakan pertanyaanmu\`\n${jatah}\n` +
        `Aturan tetap sama: rahasia owner, hukum, dan aturan Discord tetap kujaga.`;
}

function teksJatahHabis() {
    return `Jatah ${NAMA_UNC} kamu hari ini sudah habis (${BATAS_HARIAN}x), jadi kujawab pakai ${flagshipModul.NAMA_BIASA} dulu ya. Jatahnya reset tengah malam WIB.`;
}

module.exports = {
    deteksiUnc, teksBantuan, teksJatahHabis, namaModelSingkat,
    BATAS_HARIAN, NAMA_UNC, MODEL_UNC_UTAMA, MODEL_UNC_CADANGAN,
    buatPenyimpanUnc: (opsi = {}) => flagshipModul.buatPenyimpanFlagship({ batas: BATAS_HARIAN, ...opsi }),
};
