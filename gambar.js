// Kompres gambar sebelum kirim ke Discord (1 Jan 2027) — HuezaAI dev.
// Syarat Hapis: tidak boleh jadi jelek / mengurangi performa. Jadi:
// resolusi tidak diubah, kualitas JPEG tinggi (90), dan hasil kompres
// hanya dipakai kalau jauh lebih kecil (>=30% hemat). Gambar transparan,
// animasi, kecil, atau yang gagal dibaca dikirim apa adanya.
const sharp = require('sharp');

const AMBANG_BYTES = 300 * 1024; // di bawah ini tidak worth dikompres
const RASIO_HEMAT = 0.7; // hasil harus <=70% ukuran asli

async function kompresGambar(buffer, nama) {
    const asli = { buffer, nama, dikompres: false };
    try {
        if (!Buffer.isBuffer(buffer) || buffer.length < AMBANG_BYTES) return asli;
        const meta = await sharp(buffer).metadata();
        if (!meta.width || !meta.height) return asli;
        if ((meta.pages || 1) > 1) return asli; // animasi (GIF/WebP/APNG)
        if (meta.hasAlpha) {
            // Cek apakah alpha-nya benar-benar dipakai; kalau ragu, asli.
            const stats = await sharp(buffer).stats();
            const alpha = stats.channels[stats.channels.length - 1];
            if (!alpha || alpha.min < 250) return asli;
        }
        const hasil = await sharp(buffer).rotate()
            .jpeg({ quality: 90, mozjpeg: true }).toBuffer();
        if (hasil.length > buffer.length * RASIO_HEMAT) return asli;
        const namaBaru = String(nama || 'gambar').replace(/\.[a-z0-9]+$/i, '') + '.jpg';
        return { buffer: hasil, nama: namaBaru, dikompres: true };
    } catch (_) {
        return asli;
    }
}

module.exports = { kompresGambar };
