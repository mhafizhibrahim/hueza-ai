// Detektor maksud pesan HuezaAI (31 Des 2026).
// Handler profil HANYA untuk permintaan profil eksplisit. Kata "info"
// atau "siapa" saja tidak cukup: "info gempa tadi pagi di Ponorogo"
// pernah salah masuk handler profil karena ada kata "info" dan mention
// bot sendiri terhitung, lalu target jatuh ke pengirim pesan.

// idsDisebut: array ID user yang di-mention SELAIN bot sendiri.
// Mengembalikan { sendiri: true } untuk profil pengirim,
// { sendiri: false } untuk profil orang yang di-mention, atau null.
function deteksiPermintaanProfil(teks, idsDisebut) {
    const t = String(teks || '');
    if (/(admin|owner|pemilik)/i.test(t)) return null;
    if (/(info|profil|profile)\s+server/i.test(t)) return null;
    if (/\b(profilku|profil saya|profil aku|profileku)\b/i.test(t)) return { sendiri: true };
    const adaOrang = Array.isArray(idsDisebut) && idsDisebut.length > 0;
    if (!adaOrang) return null;
    if (/\b(profil|profile)\b/i.test(t)) return { sendiri: false };
    if (/\bsiapa\s+(dia|ini|itu|orang ini)\b/i.test(t)) return { sendiri: false };
    if (/\binfo\s+(dia|orang ini)\b/i.test(t)) return { sendiri: false };
    return null;
}

module.exports = { deteksiPermintaanProfil };
