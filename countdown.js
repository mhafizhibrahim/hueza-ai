// HuezaAI dev (31 Des 2026): countdown fleksibel dengan video MP4 lokal
// (SVG -> sharp -> ffmpeg H.264), tanpa API eksternal. Awalnya GIF,
// diganti MP4 1 Jan 2027: ketiga encoder GIF uji (sendiri/ffmpeg/PIL)
// semuanya "Image failed to load" di klien Hapis, MP4 tampil.
// Target bisa durasi ("10 menit"), tahun baru ("2028"), atau tanggal/jam
// tertentu ("besok jam 7", "17 Agustus 2027"). Tanpa argumen: tahun baru
// berikutnya. Semua waktu dinding memakai WIB (UTC+7).
const sharp = require('sharp');
const { spawn } = require('child_process');

const TARGET_2027 = Date.UTC(2026, 11, 31, 17, 0, 0); // 1 Jan 2027 00:00 WIB
const TAHUN_MIN = 2027;
const TAHUN_MAX = 2100;
const OFFSET_WIB_MS = 7 * 3600000;
const NAMA_BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
const PETA_BULAN = Object.fromEntries(NAMA_BULAN.map((n, i) => [n.toLowerCase(), i]));
Object.assign(PETA_BULAN, { jan: 0, feb: 1, mar: 2, apr: 3, jun: 5, jul: 6, agu: 7, ags: 7, sep: 8, okt: 9, nov: 10, des: 11 });
const PESAN_BANTUAN = 'Format countdown belum kebaca. Contoh: `-ai countdown 10 menit`, `-ai countdown 1 jam`, `-ai countdown 2028`, `-ai countdown besok jam 7`, atau `-ai countdown 17 Agustus 2027 jam 19.00`, `-ai countdown puasa`. Tanpa argumen = tahun baru berikutnya. Tambahkan `tanpa batas` untuk mencabut batas live sejam.';

// Target 1 Januari tahun tujuan pukul 00.00 WIB.
function targetTahun(tahun) {
    return Date.UTC(tahun - 1, 11, 31, 17, 0, 0);
}
function targetWib(tahun, bulan, tanggal, jam = 0, menit = 0, detik = 0) {
    return Date.UTC(tahun, bulan, tanggal, jam, menit, detik) - OFFSET_WIB_MS;
}
function bagianWib(ms) {
    const d = new Date(ms + OFFSET_WIB_MS);
    return { tahun: d.getUTCFullYear(), bulan: d.getUTCMonth(), tanggal: d.getUTCDate(), hari: d.getUTCDay(), jam: d.getUTCHours(), menit: d.getUTCMinutes(), detik: d.getUTCSeconds() };
}
function tanggalValid(tahun, bulan, tanggal) {
    const b = bagianWib(targetWib(tahun, bulan, tanggal));
    return b.tahun === tahun && b.bulan === bulan && b.tanggal === tanggal;
}
function formatTargetWib(ms) {
    const b = bagianWib(ms);
    const dua = (n) => String(n).padStart(2, '0');
    return `${b.tanggal} ${NAMA_BULAN[b.bulan]} ${b.tahun} ${dua(b.jam)}.${dua(b.menit)} WIB`;
}

// Tanpa argumen: tahun baru berikutnya yang belum lewat (menurut WIB).
function tahunBerikutnya(sekarang = Date.now()) {
    return bagianWib(sekarang).tahun + 1;
}

function hasilTahunBaru(tahun) {
    const target = targetTahun(tahun);
    return {
        valid: true, jenis: 'tahun-baru', tahun, target,
        judul: `MENUJU ${tahun}`,
        subjudul: `Hitung mundur Tahun Baru • 1 Januari ${tahun} 00.00 WIB`,
        judulEmbed: `🎆 Countdown Tahun Baru ${tahun}`,
        labelTarget: `Tahun Baru ${tahun}`,
        namaFile: `countdown-${tahun}.mp4`,
        perintahUlang: `-ai countdown ${tahun}`,
    };
}
function hasilTanggal(target, labelKhusus) {
    const label = labelKhusus || formatTargetWib(target);
    return {
        valid: true, jenis: 'tanggal', target,
        judul: `MENUJU ${label.toUpperCase()}`,
        subjudul: `Hitung mundur • ${formatTargetWib(target)}`,
        judulEmbed: `⏳ Countdown menuju ${label}`,
        labelTarget: label,
        namaFile: 'countdown.mp4',
        perintahUlang: '-ai countdown',
    };
}
function gagal(pesan = PESAN_BANTUAN) { return { valid: false, pesan }; }

// Awal Ramadan berikutnya menurut kalender Hijriah Umm al-Qura (perkiraan;
// penetapan resmi Indonesia menunggu sidang isbat Kemenag). Untuk 1448 H
// hasilnya 8 Februari 2027, sejalan KHGT Muhammadiyah dan perkiraan Kemenag.
function ramadanBerikutnya(sekarang = Date.now()) {
    try {
        const fmt = new Intl.DateTimeFormat('en-u-ca-islamic-umalqura', { timeZone: 'Asia/Jakarta', day: 'numeric', month: 'numeric', year: 'numeric' });
        const kini = bagianWib(sekarang);
        const awalHariIni = targetWib(kini.tahun, kini.bulan, kini.tanggal);
        for (let tambah = 0; tambah < 800; tambah++) {
            const target = awalHariIni + tambah * 86400000;
            if (target <= sekarang) continue;
            const bagian = Object.fromEntries(fmt.formatToParts(new Date(target)).map(x => [x.type, x.value]));
            if (bagian.month === '9' && bagian.day === '1') {
                return { target, tahunHijriah: Number(bagian.year) };
            }
        }
    } catch (_) { /* jatuh ke tabel cadangan di bawah */ }
    const cadangan = targetWib(2027, 1, 8);
    if (cadangan > sekarang) return { target: cadangan, tahunHijriah: 1448 };
    return { target: targetWib(2028, 0, 28), tahunHijriah: 1449 };
}
function hasilRamadan(sekarang) {
    const { target, tahunHijriah } = ramadanBerikutnya(sekarang);
    const b = bagianWib(target);
    return {
        valid: true, jenis: 'ramadan', target, tahunHijriah,
        judul: `MENUJU RAMADAN ${tahunHijriah} H`,
        subjudul: `Perkiraan 1 Ramadan • ${b.tanggal} ${NAMA_BULAN[b.bulan]} ${b.tahun} • menunggu sidang isbat`,
        judulEmbed: `🌙 Countdown Puasa Ramadan ${tahunHijriah} H`,
        labelTarget: `Puasa Ramadan ${tahunHijriah} H (perkiraan)`,
        namaFile: 'countdown-ramadan.mp4',
        perintahUlang: '-ai countdown puasa',
        catatan: 'Tanggal ini perkiraan kalender Hijriah; penetapan resmi awal puasa di Indonesia menunggu sidang isbat Kemenag.',
    };
}

// Jam dari teks: "jam 7", "pukul 19.30", "19:00", "7 malam".
// Mengembalikan { jam, menit, sisaTeks } atau null; { tidakValid:true } bila jam aneh.
function ambilJam(teks) {
    const cocok = teks.match(/\b(?:jam|pukul)\s*(\d{1,2})(?:[.:](\d{2}))?\s*(pagi|siang|sore|malam)?\b/)
        || teks.match(/\b(\d{1,2})[.:](\d{2})\s*(pagi|siang|sore|malam)?\b/)
        || teks.match(/\b(\d{1,2})\s*(pagi|siang|sore|malam)\b/);
    if (!cocok) return null;
    let jam = Number(cocok[1]);
    const menit = cocok[2] && /^\d{2}$/.test(cocok[2]) ? Number(cocok[2]) : 0;
    const penanda = cocok[3] || (['pagi', 'siang', 'sore', 'malam'].includes(cocok[2]) ? cocok[2] : null);
    if (jam > 23 || menit > 59) return { tidakValid: true };
    if (penanda && jam <= 12) {
        if ((penanda === 'siang' || penanda === 'sore' || penanda === 'malam') && jam < 12) jam += 12;
        if (penanda === 'pagi' && jam === 12) jam = 0;
        if (penanda === 'malam' && jam === 12) jam = 0;
    }
    return { jam, menit, sisaTeks: teks.replace(cocok[0], ' ').replace(/\s+/g, ' ').trim() };
}

function parseDurasi(teks, sekarang) {
    const satuan = { detik: 1000, dtk: 1000, s: 1000, menit: 60000, mnt: 60000, min: 60000, jam: 3600000, j: 3600000, hari: 86400000, h: 86400000, minggu: 604800000 };
    const pola = /(\d+(?:[.,]\d+)?)\s*(detik|dtk|menit|mnt|min|jam|hari|minggu|s|j|h)\b/g;
    let totalMs = 0; const bagianLabel = []; let cocok; let ada = false;
    while ((cocok = pola.exec(teks)) !== null) {
        ada = true;
        const nilai = Number(cocok[1].replace(',', '.'));
        totalMs += nilai * satuan[cocok[2]];
        const nama = { dtk: 'detik', s: 'detik', mnt: 'menit', min: 'menit', j: 'jam', h: 'hari' }[cocok[2]] || cocok[2];
        bagianLabel.push(`${cocok[1].replace('.', ',')} ${nama}`);
    }
    if (!ada) return null;
    const sisa = teks.replace(pola, ' ').replace(/\b(dan|lagi|dari|sekarang|ke|depan)\b/g, ' ').replace(/\s+/g, ' ').trim();
    if (sisa) return gagal();
    if (!(totalMs > 0)) return gagal('Durasinya harus lebih dari 0 ya. Contoh: `-ai countdown 10 menit`.');
    if (totalMs > 100 * 365 * 86400000) return gagal('Durasinya kepanjangan, maksimal 100 tahun ya.');
    const label = bagianLabel.join(' ');
    return {
        valid: true, jenis: 'durasi', target: sekarang + Math.round(totalMs),
        judul: `COUNTDOWN ${label.toUpperCase()}`,
        subjudul: `Hitung mundur ${label} dari sekarang`,
        judulEmbed: `⏳ Countdown ${label}`,
        labelTarget: `${label} lagi`,
        namaFile: 'countdown.mp4',
        perintahUlang: `-ai countdown ${label}`,
    };
}

function parseTanggal(teks, sekarang) {
    const jamInfo = ambilJam(teks);
    if (jamInfo && jamInfo.tidakValid) return gagal('Jamnya tidak valid. Contoh: `-ai countdown besok jam 7` atau `-ai countdown 17 Agustus 2027 jam 19.00`.');
    const bersih = jamInfo ? jamInfo.sisaTeks : teks;
    const jam = jamInfo ? jamInfo.jam : 0;
    const menit = jamInfo ? jamInfo.menit : 0;
    const kini = bagianWib(sekarang);
    let tahun, bulan, tanggal, labelKhusus = null, eksplisit = false;

    let m = bersih.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
    if (m) { tahun = +m[1]; bulan = +m[2] - 1; tanggal = +m[3]; eksplisit = true; }
    if (!m && (m = bersih.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/))) { tanggal = +m[1]; bulan = +m[2] - 1; tahun = +m[3]; eksplisit = true; }
    if (!m && (m = bersih.match(/^(?:tanggal\s*)?(\d{1,2})\s+([a-z]+)(?:\s+(\d{4}))?$/)) && PETA_BULAN[m[2]] !== undefined) {
        tanggal = +m[1]; bulan = PETA_BULAN[m[2]]; tahun = m[3] ? +m[3] : kini.tahun; eksplisit = Boolean(m[3]);
    }
    if (!m && /^(hari ini|besok|lusa)$/.test(bersih)) {
        const tambah = bersih === 'besok' ? 1 : bersih === 'lusa' ? 2 : 0;
        const b = bagianWib(targetWib(kini.tahun, kini.bulan, kini.tanggal + tambah));
        ({ tahun, bulan, tanggal } = b);
        labelKhusus = `${bersih}${jamInfo ? ` jam ${String(jam).padStart(2, '0')}.${String(menit).padStart(2, '0')}` : ''}`;
    }
    if (!m && !labelKhusus && bersih === '' && jamInfo) {
        // "countdown jam 7": hari ini kalau belum lewat, kalau sudah besok.
        let target = targetWib(kini.tahun, kini.bulan, kini.tanggal, jam, menit);
        let kapan = 'hari ini';
        if (target <= sekarang) { target += 86400000; kapan = 'besok'; }
        return hasilTanggal(target, `${kapan} jam ${String(jam).padStart(2, '0')}.${String(menit).padStart(2, '0')}`);
    }
    if (!m && !labelKhusus && (m = bersih.match(/^tanggal\s*(\d{1,2})$/))) {
        tanggal = +m[1]; bulan = kini.bulan; tahun = kini.tahun;
    }
    if (tanggal === undefined) return null;
    if (!tanggalValid(tahun, bulan, tanggal)) return gagal('Tanggalnya tidak ada di kalender. Cek lagi ya, contoh: `-ai countdown 17 Agustus 2027`.');
    let target = targetWib(tahun, bulan, tanggal, jam, menit);
    if (target <= sekarang) {
        if (eksplisit) return gagal(`Target ${formatTargetWib(target)} sudah lewat. Pilih tanggal yang akan datang ya.`);
        // Tanggal tanpa tahun / "tanggal N" yang sudah lewat: geser ke periode berikutnya.
        if (bersih.startsWith('tanggal')) {
            bulan += 1; if (bulan > 11) { bulan = 0; tahun += 1; }
        } else tahun += 1;
        if (!tanggalValid(tahun, bulan, tanggal)) return gagal('Tanggalnya tidak ada di kalender periode berikutnya.');
        target = targetWib(tahun, bulan, tanggal, jam, menit);
    }
    if (tahun > TAHUN_MAX) return gagal(`Targetnya maksimal tahun ${TAHUN_MAX} ya.`);
    return hasilTanggal(target, labelKhusus);
}

// Parser utama perintah countdown.
// Frasa eksplisit pencabut batas live sejam (aturan Hapis 1 Jan 2027):
// default batas tetap sejam, kecuali user minta untuk countdown ini.
const POLA_TANPA_BATAS = /\b(tanpa batas( waktu| live)?|jalan terus|terus jalan|nonstop|jangan berhenti)\b/g;
function parseCountdown(teks = '', sekarang = Date.now()) {
    let t = String(teks).toLowerCase().trim();
    const tanpaBatas = POLA_TANPA_BATAS.test(t);
    POLA_TANPA_BATAS.lastIndex = 0;
    if (tanpaBatas) t = t.replace(POLA_TANPA_BATAS, ' ').replace(/\s+/g, ' ').trim();
    const hasil = parseCountdownInti(t, sekarang);
    if (hasil.valid && tanpaBatas) hasil.tanpaBatas = true;
    return hasil;
}
function parseCountdownInti(t, sekarang) {
    // Ambil bagian sesudah kata pemicu bila ada.
    const pemicu = t.match(/(?:countdown|hitung mundur)\b\s*(.*)$/);
    if (pemicu) t = pemicu[1].trim();
    t = t.replace(/^(tolong|dong|ya|ke|menuju|sampai)\s+/, '').trim();
    if (!t || t === 'tahun baru') return hasilTahunBaru(tahunBerikutnya(sekarang));

    if (/^(puasa|ramadan|ramadhan|awal puasa|bulan puasa|puasa ramadan|puasa ramadhan)$/.test(t)) return hasilRamadan(sekarang);
    const tahunBaru = t.match(/^tahun baru\s+(\d{4})$/);
    const tahunSaja = t.match(/^(\d{4})$/);
    if (tahunBaru || tahunSaja) {
        const tahun = Number((tahunBaru || tahunSaja)[1]);
        if (tahun < TAHUN_MIN || tahun > TAHUN_MAX) return gagal(`Tahun tujuannya antara ${TAHUN_MIN}–${TAHUN_MAX} ya. Contoh: \`-ai countdown 2028\`.`);
        if (targetTahun(tahun) <= sekarang) return gagal(`Tahun Baru ${tahun} sudah lewat. Coba \`-ai countdown ${tahunBerikutnya(sekarang)}\` atau tanpa argumen.`);
        return hasilTahunBaru(tahun);
    }
    // Tanggal eksplisit didahulukan: "17 Agustus 2027 jam 19.00" mengandung
    // pola "2027 jam" yang bukan durasi.
    const miripTanggal = /\b(besok|lusa|hari ini|tanggal|januari|februari|maret|april|mei|juni|juli|agustus|september|oktober|november|desember)\b/.test(t)
        || /^\d{4}-\d{1,2}-\d{1,2}\b/.test(t) || /^\d{1,2}[/-]\d{1,2}[/-]\d{4}\b/.test(t)
        || /^(jam|pukul)\s*\d/.test(t);
    if (miripTanggal) {
        const tanggalDulu = parseTanggal(t, sekarang);
        if (tanggalDulu) return tanggalDulu;
    }
    const durasi = parseDurasi(t, sekarang);
    if (durasi) return durasi;
    const tanggal = parseTanggal(t, sekarang);
    if (tanggal) return tanggal;
    return gagal();
}

// Kompatibilitas pemanggil lama.
function parseTahunCountdown(teks = '', sekarang = Date.now()) {
    const hasil = parseCountdown(teks, sekarang);
    if (!hasil.valid) return { valid: false, eksplisit: true, pesan: hasil.pesan };
    return { valid: true, eksplisit: hasil.jenis === 'tahun-baru' && /\d{4}/.test(String(teks)), tahun: hasil.tahun || tahunBerikutnya(sekarang) };
}

function sisaWaktu(sekarang = Date.now(), target = TARGET_2027) {
    let ms = Math.max(0, target - sekarang);
    const hari = Math.floor(ms / 86400000); ms -= hari * 86400000;
    const jam = Math.floor(ms / 3600000); ms -= jam * 3600000;
    const menit = Math.floor(ms / 60000); ms -= menit * 60000;
    const detik = Math.floor(ms / 1000);
    return { hari, jam, menit, detik, totalMs: Math.max(0, target - sekarang) };
}

// --- Gambar frame SVG: kotak angka sederhana ala tickcounter ---
const dua = (n) => String(n).padStart(2, '0');
const lolosXml = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// Normalisasi pilihan target: objek hasil parseCountdown, angka tahun,
// atau kosong (tahun baru berikutnya).
function normalisasiPilihan(pilihan, sekarang) {
    if (pilihan && typeof pilihan === 'object' && pilihan.target) return pilihan;
    if (typeof pilihan === 'number') return hasilTahunBaru(pilihan);
    return hasilTahunBaru(tahunBerikutnya(sekarang));
}

function svgFrame(frame, sisa, info) {
    // Gaya kotak angka sederhana ala tickcounter (perintah Hapis
    // 1 Jan 2027: keandalan tampil di atas keindahan). Warna datar,
    // tanpa gradien/bintang/kembang api: frame penuh tetap kecil
    // dan angka besar kontras tinggi selalu terbaca.
    let kotak;
    if (sisa.hari > 0) kotak = [[String(sisa.hari), 'HARI'], [dua(sisa.jam), 'JAM'], [dua(sisa.menit), 'MENIT'], [dua(sisa.detik), 'DETIK']];
    else if (sisa.jam > 0) kotak = [[dua(sisa.jam), 'JAM'], [dua(sisa.menit), 'MENIT'], [dua(sisa.detik), 'DETIK']];
    else if (sisa.menit > 0) kotak = [[dua(sisa.menit), 'MENIT'], [dua(sisa.detik), 'DETIK']];
    else kotak = [[dua(sisa.detik), 'DETIK']];
    const lebarKotak = 150, jarak = 18;
    const totalLebar = kotak.length * lebarKotak + (kotak.length - 1) * jarak;
    const mulaiX = (800 - totalLebar) / 2;
    const kotakSvg = kotak.map(([angka, label], i) => {
        const x = mulaiX + i * (lebarKotak + jarak);
        const ukuranAngka = angka.length <= 2 ? 72 : angka.length === 3 ? 58 : angka.length === 4 ? 46 : 38;
        return `<g>
            <rect x="${x}" y="170" width="150" height="150" rx="14" fill="#ffffff" stroke="#888888" stroke-width="2"/>
            <text x="${x + 75}" y="262" font-family="DejaVu Sans" font-size="${ukuranAngka}" font-weight="bold" fill="#111111" text-anchor="middle">${angka}</text>
            <text x="${x + 75}" y="300" font-family="DejaVu Sans" font-size="19" letter-spacing="3" fill="#555555" text-anchor="middle">${label}</text>
        </g>`;
    }).join('');
    const judul = lolosXml(info.judul);
    const ukuranJudul = judul.length <= 16 ? 42 : judul.length <= 24 ? 34 : judul.length <= 34 ? 28 : 23;
    return `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="450">
        <rect width="800" height="450" fill="#e6eeff"/>
        <text x="400" y="82" font-family="DejaVu Sans" font-size="${ukuranJudul}" font-weight="bold" fill="#005c17" text-anchor="middle">${judul}</text>
        <text x="400" y="122" font-family="DejaVu Sans" font-size="20" fill="#333333" text-anchor="middle">${lolosXml(info.subjudul)}</text>
        ${kotakSvg}
        <text x="400" y="392" font-family="DejaVu Sans" font-size="18" fill="#555555" text-anchor="middle">HuezaAI • ${lolosXml(info.labelTarget)}</text>
    </svg>`;
}

// Encoder MP4: ffmpeg H.264, tanpa trek audio (Discord memutarnya
// autoplay muted seperti GIF). Diagnosis 1 Jan 2027: GIF dari tiga
// encoder (sendiri/ffmpeg/PIL) semuanya "Image failed to load" di
// klien Hapis walau file valid dan frame pertama berisi angka di
// PIL/Chrome/proxy Discord; MP4 uji tampil. Jadi formatnya MP4.
// Ditulis ke file sementara supaya moov di depan (faststart) dan
// video langsung bisa diputar sambil diunduh klien.
const fs = require('fs');
const os = require('os');
const path = require('path');
let nomorTmp = 0;
function encodeMp4Ffmpeg(frameRgb, lebar, tinggi, langkahMs) {
    return new Promise((resolve, reject) => {
        let ffmpegPath;
        try { ffmpegPath = require('ffmpeg-static'); } catch (e) { reject(e); return; }
        const fps = Math.max(1, Math.round(1000 / langkahMs));
        const tmp = path.join(os.tmpdir(), `hueza-countdown-${process.pid}-${nomorTmp++}.mp4`);
        const args = [
            '-v', 'error', '-y',
            '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${lebar}x${tinggi}`, '-r', String(fps),
            '-i', 'pipe:0',
            '-an', '-c:v', 'libx264', '-profile:v', 'high', '-pix_fmt', 'yuv420p',
            '-crf', '28', '-preset', 'veryfast',
            '-movflags', '+faststart',
            tmp,
        ];
        const proc = spawn(ffmpegPath, args);
        let galat = '';
        proc.stderr.on('data', d => { galat += d; });
        proc.on('error', reject);
        proc.on('close', kode => {
            try {
                if (kode !== 0) throw new Error(`ffmpeg MP4 gagal (${kode}): ${galat.slice(0, 200)}`);
                const mp4 = fs.readFileSync(tmp);
                if (!mp4.includes('ftyp')) throw new Error('MP4 countdown tidak valid');
                resolve(mp4);
            } catch (e) { reject(e); } finally { fs.rm(tmp, { force: true }, () => {}); }
        });
        for (const fr of frameRgb) proc.stdin.write(fr.data);
        proc.stdin.end();
    });
}

// opsi: { frame, langkahMs, lebar }
// - langkahMs: jarak waktu antarframe untuk angka sisa. Mode LIVE
//   memakai 1000 (satu frame = satu detik asli WIB), jadi video
//   berdetak tiap detik selaras jam dinding selama segmennya jalan.
async function buatVideoCountdown(sekarang = Date.now(), pilihan, opsi = {}) {
    const info = normalisasiPilihan(pilihan, sekarang);
    const JUMLAH_FRAME = opsi.frame || FRAME_LIVE;
    const langkahMs = opsi.langkahMs || 1000;
    const lebar = opsi.lebar || 512;
    const tinggi = Math.round(lebar * 450 / 800);
    const frameRgb = [];
    for (let f = 0; f < JUMLAH_FRAME; f++) {
        const sisa = sisaWaktu(sekarang + f * langkahMs, info.target);
        let pipa = sharp(Buffer.from(svgFrame(f, sisa, info)));
        if (lebar !== 800) pipa = pipa.resize(lebar, tinggi);
        const { data, info: meta } = await pipa.flatten({ background: '#e6eeff' }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
        frameRgb.push({ data, channels: meta.channels, width: meta.width, height: meta.height });
    }
    return encodeMp4Ffmpeg(frameRgb, lebar, tinggi, langkahMs);
}

// Video LIVE per-detik: frame pertama tampil pada `mulaiPada` (batas
// detik WIB), tiap frame berikutnya tepat 1 detik sesudahnya.
// Mengembalikan buffer + jadwalnya supaya pemanggil bisa
// mengirim/mengganti lampiran tepat pada batas detik.
const FRAME_LIVE = 65; // cukup untuk diganti tiap 60 detik tanpa celah
async function buatVideoLive(mulaiPada, pilihan) {
    const info = normalisasiPilihan(pilihan, mulaiPada);
    const sisaMs = info.target - mulaiPada;
    // Segmen final: frame terakhir 00:00 ditahan 3 detik, video
    // berakhir membeku di sana (tidak di-loop Discord).
    const menutupTarget = sisaMs <= (FRAME_LIVE - 1) * 1000;
    const frame = menutupTarget
        ? Math.max(2, Math.ceil(sisaMs / 1000) + 1) + 2
        : FRAME_LIVE;
    const video = await buatVideoCountdown(mulaiPada, info, { frame, langkahMs: 1000, lebar: 512 });
    return { video, gif: video, mulaiPada, berakhirPada: mulaiPada + frame * 1000, frame };
}
// Batas detik berikutnya (WIB = UTC+7, batas detik sama di semua zona).
function batasDetikBerikut(ms = Date.now()) {
    return Math.floor(ms / 1000) * 1000 + 1000;
}

// opsi: { live, berhenti, urlGambar }
// - live: video berdetak menemani embed statis ini.
// - berhenti: pembaruan video mencapai batasnya; timestamp relatif
//   Discord (<t:R>) tetap berdetak sendiri di aplikasi pembaca.
function embedCountdown(EmbedBuilder, sekarang = Date.now(), pilihan, opsi = {}) {
    const info = normalisasiPilihan(pilihan, sekarang);
    const s = sisaWaktu(sekarang, info.target);
    const unix = Math.floor(info.target / 1000);
    // Embed STATIS (keputusan 1 Jan 2027): tidak ada field angka dan
    // tidak diedit per detik — edit berkala berulang kali merusak
    // gambar di klien Discord ("image failed to load", screenshot
    // Hapis). Yang berdetak adalah videonya (1 frame = 1 detik) dan
    // timestamp relatif Discord <t:R> di deskripsi ini.
    let deskripsi;
    if (s.totalMs <= 0) {
        deskripsi = info.jenis === 'tahun-baru'
            ? `🎆 **Selamat Tahun Baru ${info.tahun}!** 🎉`
            : `🎉 **Waktunya tiba: ${info.labelTarget}!**`;
    } else if (opsi.live) {
        deskripsi = `Target tiba <t:${unix}:R> — tepatnya <t:${unix}:F> (WIB).\n🔴 Videonya berdetak tiap detik sampai waktunya tiba${info.tanpaBatas ? ' (tanpa batas live, atas permintaanmu)' : ''}.${info.catatan ? `\n⚠️ ${info.catatan}` : ''}`;
    } else if (opsi.berhenti) {
        deskripsi = `Target tiba <t:${unix}:R> — tepatnya <t:${unix}:F> (WIB).\n⏸️ Video berhenti diperbarui di sini biar tidak membebani; waktu relatif di atas tetap jalan sendiri. Panggil lagi \`${info.perintahUlang}\` buat lanjut.${info.catatan ? `\n⚠️ ${info.catatan}` : ''}`;
    } else {
        deskripsi = `Target tiba <t:${unix}:R> — tepatnya <t:${unix}:F> (WIB).\nWaktu relatif di atas berdetak sendiri; panggil lagi \`${info.perintahUlang}\` buat video terbaru.${info.catatan ? `\n⚠️ ${info.catatan}` : ''}`;
    }
    const embed = new EmbedBuilder()
        .setTitle(s.totalMs <= 0 ? `🎉 ${info.labelTarget}` : info.judulEmbed)
        .setDescription(deskripsi)
        .setColor(s.totalMs <= 0 ? 0x57f287 : 0xffd166)
        .setFooter({ text: `HuezaAI • ${formatTargetWib(info.target)}` })
        .setTimestamp();
    // Video adalah lampiran terpisah di pesan yang sama, BUKAN gambar
    // embed, dan embed ini tidak pernah diedit selama countdown
    // berjalan (kecuali sekali saat berhenti di batas).
    if (opsi.urlGambar) embed.setImage(opsi.urlGambar);
    return embed;
}

// --- Countdown LIVE: video berdetak, embed statis ---------------------
// Keputusan 1 Jan 2027 (Hapis berkali-kali kena "image failed to
// load"): TIDAK ada edit embed per detik. Videonya sendiri berframe
// 1 detik/frame dan tidak di-loop; lampirannya diganti tiap ~60
// detik dengan edit yang HANYA menyentuh file (embed tidak disebut),
// dan sesudah target tercapai pesan countdown tidak diedit sama
// sekali — perayaan dikirim sebagai pesan terpisah, lampiran final
// (membeku di 00:00) tetap hidup apa adanya.
// Batas akhir penggantian video (epoch ms): maks 1 jam sejak pesan
// dibuat, kecuali target tinggal <= 90 menit lagi — kalau begitu
// video diganti terus sampai target tercapai (kasus malam tahun baru).
const BATAS_LIVE_MS = 3600000;
const TARGET_DEKAT_MS = 90 * 60000;
function batasLiveMs(mulai, target, tanpaBatas = false) {
    // Tanpa batas atas permintaan eksplisit user: video diganti terus
    // sampai target tercapai, berapa pun jauhnya. Maks live bersamaan
    // (MAKS_LIVE) tetap berlaku.
    if (tanpaBatas) return target;
    return target - mulai <= TARGET_DEKAT_MS ? target : mulai + BATAS_LIVE_MS;
}
// Maks countdown live bersamaan, biar spam perintah tidak membanjiri
// unggahan video. Selebihnya video sekali kirim (timestamp relatif
// di embed tetap jalan sendiri).
const MAKS_LIVE = 5;
const liveAktif = new Set();
function bisaLive() { return liveAktif.size < MAKS_LIVE; }
function jumlahLive() { return liveAktif.size; }

// Mulai countdown live pada `pesan` yang baru terkirim (embed statis
// + lampiran video segmen pertama). Mengembalikan entri { berhenti() }
// atau null bila kuota live penuh.
//
// Jadwal: ganti lampiran video tiap segmenMs (bawaan 60 detik; video
// punya 65 frame jadi ada buffer 5 detik), berhenti mengganti saat
// segmen berjalan sudah menutup target, kirim perayaan terpisah saat
// target tercapai tanpa mengedit pesan ini, dan satu edit embed
// "berhenti" bila batas live tercapai sebelum target.
// opsi: { AttachmentBuilder, gifMulaiPada, gifBerakhirPada, batasMs,
//         maksLive, buatLampiran, renderGif, segmenMs }
const SEGMEN_VIDEO_MS = 60000;
function mulaiCountdownLive(pesan, EmbedBuilder, pilihan, opsi = {}) {
    if (!pesan || typeof pesan.edit !== 'function') return null;
    if (liveAktif.size >= (opsi.maksLive ?? MAKS_LIVE)) return null;
    const info = normalisasiPilihan(pilihan, Date.now());
    const mulai = Date.now();
    const batas = opsi.batasMs ?? batasLiveMs(mulai, info.target, info.tanpaBatas);
    const segmenMs = opsi.segmenMs || SEGMEN_VIDEO_MS;
    const buatLampiran = opsi.buatLampiran
        || (opsi.AttachmentBuilder ? (buf, nama) => new opsi.AttachmentBuilder(buf, { name: nama }) : null);
    const renderGif = opsi.renderGif || buatVideoLive;
    let gifMulaiPada = opsi.gifMulaiPada || null;
    let gifBerakhirPada = opsi.gifBerakhirPada || null;
    let renderBerikut = null;
    let gantiPada = null;
    let dimatikan = false;
    let timer = null;
    const entri = {
        berhenti() {
            dimatikan = true;
            if (timer) clearTimeout(timer);
            liveAktif.delete(entri);
        },
    };
    liveAktif.add(entri);
    console.log(`⏳ Countdown LIVE mulai: ${info.labelTarget}, video berdetak + embed statis${info.tanpaBatas ? ', TANPA BATAS atas permintaan user' : ''}, batas ${new Date(batas).toISOString()}`);

    // Waktu ganti lampiran berikutnya, atau null bila segmen video
    // berjalan sudah menutup target/batas (tidak perlu diganti lagi).
    function hitungGantiPada() {
        if (!buatLampiran || !gifMulaiPada) return null;
        const r = gifMulaiPada + segmenMs;
        if (info.target <= r || batas <= r) return null;
        return r;
    }
    function siapkanRender() {
        gantiPada = hitungGantiPada();
        if (!gantiPada || renderBerikut) return;
        // Render segmen berikutnya jauh sebelum waktunya (render
        // ~beberapa detik, segmen 60 detik) supaya penggantian
        // tinggal unggah, tanpa celah GIF membeku.
        const untuk = gantiPada;
        renderBerikut = Promise.resolve()
            .then(() => renderGif(untuk, info))
            .catch(e => { console.log('Render video countdown berikutnya gagal:', e.message); return null; });
    }
    function jadwalkan() {
        if (dimatikan) return;
        siapkanRender();
        const kandidat = [info.target, batas];
        if (gantiPada) kandidat.push(gantiPada);
        const berikut = Math.min(...kandidat);
        timer = setTimeout(langkah, Math.max(30, berikut - Date.now() + 30));
        if (timer.unref) timer.unref();
    }
    async function langkah() {
        if (dimatikan) return;
        const kini = Date.now();
        try {
            if (kini >= info.target) {
                // Selesai: JANGAN edit pesan countdown. Lampiran video
                // final membeku di 00:00 dan tetap hidup; perayaan
                // pesan terpisah.
                const perayaan = info.jenis === 'tahun-baru'
                    ? `🎆 **Selamat Tahun Baru ${info.tahun}!** 🎉`
                    : `🎉 **Waktunya tiba: ${info.labelTarget}!**`;
                if (pesan.channel && typeof pesan.channel.send === 'function') {
                    await pesan.channel.send({ content: perayaan, allowedMentions: { parse: [] } }).catch(() => {});
                }
                console.log(`🎉 Countdown selesai: ${info.labelTarget}`);
                entri.berhenti();
                return;
            }
            if (gantiPada && kini >= gantiPada && kini < batas) {
                const hasil = renderBerikut ? await renderBerikut : null;
                renderBerikut = null;
                if (hasil && (hasil.video || hasil.gif)) {
                    // Edit HANYA file: embed tidak disebut sama sekali,
                    // jadi embed statis dan tampilan gambar di klien
                    // tidak diutak-atik selain lampiran baru ini.
                    await pesan.edit({ files: [buatLampiran(hasil.video || hasil.gif, info.namaFile)], attachments: [] });
                    gifMulaiPada = hasil.mulaiPada;
                    gifBerakhirPada = hasil.berakhirPada;
                } else {
                    // Render gagal: video lama membeku di frame terakhir
                    // (tidak loop ke angka salah); coba lagi segmen
                    // berikutnya.
                    gifMulaiPada = kini;
                }
                gantiPada = null;
                jadwalkan();
                return;
            }
            if (kini >= batas) {
                await pesan.edit({ embeds: [embedCountdown(EmbedBuilder, kini, info, { berhenti: true })] });
                console.log(`⏸️ Countdown LIVE berhenti di batas: ${info.labelTarget}`);
                entri.berhenti();
                return;
            }
        } catch (e) {
            console.log('Countdown LIVE berhenti (edit gagal):', e.message);
            entri.berhenti();
            return;
        }
        jadwalkan();
    }
    if (info.target - mulai <= 0) langkah();
    else jadwalkan();
    return entri;
}

module.exports = { TARGET_2027, TAHUN_MIN, TAHUN_MAX, targetTahun, targetWib, formatTargetWib, tahunBerikutnya, parseCountdown, parseTahunCountdown, ramadanBerikutnya, sisaWaktu, buatVideoCountdown, buatVideoLive, buatGifCountdown: buatVideoCountdown, buatGifLive: buatVideoLive, batasDetikBerikut, embedCountdown, batasLiveMs, bisaLive, jumlahLive, mulaiCountdownLive, MAKS_LIVE, FRAME_LIVE };
