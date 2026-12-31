// Countdown fleksibel dengan GIF animasi lokal
// (SVG -> sharp -> encoder GIF sendiri), tanpa API eksternal.
// Target bisa durasi ("10 menit"), tahun baru ("2028"), atau tanggal/jam
// tertentu ("besok jam 7", "17 Agustus 2027"). Tanpa argumen: tahun baru
// berikutnya. Semua waktu dinding memakai WIB (UTC+7).
const sharp = require('sharp');

const TARGET_2027 = Date.UTC(2026, 11, 31, 17, 0, 0); // 1 Jan 2027 00:00 WIB
const TAHUN_MIN = 2027;
const TAHUN_MAX = 2100;
const OFFSET_WIB_MS = 7 * 3600000;
const NAMA_BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
const PETA_BULAN = Object.fromEntries(NAMA_BULAN.map((n, i) => [n.toLowerCase(), i]));
Object.assign(PETA_BULAN, { jan: 0, feb: 1, mar: 2, apr: 3, jun: 5, jul: 6, agu: 7, ags: 7, sep: 8, okt: 9, nov: 10, des: 11 });
const PESAN_BANTUAN = 'Format countdown belum kebaca. Contoh: `-ai countdown 10 menit`, `-ai countdown 1 jam`, `-ai countdown 2028`, `-ai countdown besok jam 7`, atau `-ai countdown 17 Agustus 2027 jam 19.00`, `-ai countdown puasa`. Tanpa argumen = tahun baru berikutnya.';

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
        namaFile: `countdown-${tahun}.gif`,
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
        namaFile: 'countdown.gif',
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
        namaFile: 'countdown-ramadan.gif',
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
        namaFile: 'countdown.gif',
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
function parseCountdown(teks = '', sekarang = Date.now()) {
    let t = String(teks).toLowerCase().trim();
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

// --- Encoder GIF89a sederhana (palet adaptif median-cut, LZW) ---
function paletAdaptif(sampelRgb) {
    let kotak = [sampelRgb];
    while (kotak.length < 256) {
        let idxTerbesar = -1, rentangTerbesar = -1, kanalTerbesar = 0;
        kotak.forEach((isi, i) => {
            if (isi.length < 2) return;
            for (let k = 0; k < 3; k++) {
                let mn = 255, mx = 0;
                for (const px of isi) { if (px[k] < mn) mn = px[k]; if (px[k] > mx) mx = px[k]; }
                if (mx - mn > rentangTerbesar) { rentangTerbesar = mx - mn; idxTerbesar = i; kanalTerbesar = k; }
            }
        });
        if (idxTerbesar < 0 || rentangTerbesar === 0) break;
        const isi = kotak.splice(idxTerbesar, 1)[0].sort((a, b) => a[kanalTerbesar] - b[kanalTerbesar]);
        const tengah = Math.floor(isi.length / 2);
        kotak.push(isi.slice(0, tengah), isi.slice(tengah));
    }
    const palet = kotak.map(isi => {
        const rata = [0, 0, 0];
        for (const px of isi) { rata[0] += px[0]; rata[1] += px[1]; rata[2] += px[2]; }
        return rata.map(v => Math.round(v / Math.max(1, isi.length)));
    });
    while (palet.length < 256) palet.push([0, 0, 0]);
    return palet;
}
function pemetaPalet(palet) {
    const cache = new Map();
    return (r, g, b) => {
        const kunci = (r << 16) | (g << 8) | b;
        let hasil = cache.get(kunci);
        if (hasil !== undefined) return hasil;
        let jarakMin = Infinity; hasil = 0;
        for (let i = 0; i < 256; i++) {
            const dr = r - palet[i][0], dg = g - palet[i][1], db = b - palet[i][2];
            const jarak = dr * dr + dg * dg + db * db;
            if (jarak < jarakMin) { jarakMin = jarak; hasil = i; if (jarak === 0) break; }
        }
        cache.set(kunci, hasil);
        return hasil;
    };
}
function lzwGif(piksel) {
    const MIN = 8, CLEAR = 256, EOI = 257;
    let kamus, kodeBerikut, ukuranKode;
    const reset = () => { kamus = new Map(); kodeBerikut = 258; ukuranKode = MIN + 1; };
    reset();
    const keluaran = [];
    let bufferBit = 0, bitTerisi = 0;
    const tulis = (kode) => {
        bufferBit |= kode << bitTerisi; bitTerisi += ukuranKode;
        while (bitTerisi >= 8) { keluaran.push(bufferBit & 255); bufferBit >>= 8; bitTerisi -= 8; }
    };
    tulis(CLEAR);
    let awalan = piksel[0];
    for (let i = 1; i < piksel.length; i++) {
        const gabung = (awalan << 8) | piksel[i];
        const ada = kamus.get(gabung);
        if (ada !== undefined) { awalan = ada; continue; }
        tulis(awalan);
        if (kodeBerikut < 4096) {
            kamus.set(gabung, kodeBerikut++);
            if (kodeBerikut > (1 << ukuranKode) && ukuranKode < 12) ukuranKode++;
        } else { tulis(CLEAR); reset(); }
        awalan = piksel[i];
    }
    tulis(awalan);
    tulis(EOI);
    if (bitTerisi > 0) keluaran.push(bufferBit & 255);
    return Buffer.from(keluaran);
}
function bungkusSubBlok(data) {
    const bagian = [];
    for (let i = 0; i < data.length; i += 255) {
        const potong = data.subarray(i, i + 255);
        bagian.push(Buffer.from([potong.length]), potong);
    }
    bagian.push(Buffer.from([0]));
    return Buffer.concat(bagian);
}
function encodeGif(frames, lebar, tinggi, tundaCs, palet) {
    const kepala = Buffer.alloc(13);
    kepala.write('GIF89a', 0, 'ascii');
    kepala.writeUInt16LE(lebar, 6); kepala.writeUInt16LE(tinggi, 8);
    kepala[10] = 0xf7; kepala[11] = 0; kepala[12] = 0;
    const loop = Buffer.concat([
        Buffer.from([0x21, 0xff, 11]), Buffer.from('NETSCAPE2.0', 'ascii'),
        Buffer.from([3, 1, 0, 0, 0]),
    ]);
    const bagian = [kepala, Buffer.from(palet.flat()), loop];
    for (const frame of frames) {
        const gce = Buffer.from([0x21, 0xf9, 4, 0, tundaCs & 255, (tundaCs >> 8) & 255, 0, 0]);
        const desc = Buffer.alloc(10);
        desc[0] = 0x2c; desc.writeUInt16LE(lebar, 5); desc.writeUInt16LE(tinggi, 7);
        bagian.push(gce, desc, Buffer.from([8]), bungkusSubBlok(lzwGif(frame)));
    }
    bagian.push(Buffer.from([0x3b]));
    return Buffer.concat(bagian);
}

// --- Gambar frame SVG: langit malam, bintang, kembang api, angka countdown ---
function acak(seed) { let s = seed; return () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; }; }
const BINTANG = (() => { const r = acak(2027); return Array.from({ length: 90 }, () => ({ x: r() * 800, y: r() * 300, r: 0.8 + r() * 1.8, fase: r() * 6.28 })); })();
const LEDAKAN = [
    { x: 120, y: 110, warna: '#ffd166', mulai: 0 },
    { x: 680, y: 90, warna: '#ef476f', mulai: 8 },
    { x: 400, y: 70, warna: '#06d6a0', mulai: 16 },
    { x: 240, y: 150, warna: '#4cc9f0', mulai: 22 },
    { x: 580, y: 160, warna: '#f72585', mulai: 4 },
];
function kembangApi(frame) {
    let s = '';
    for (const L of LEDAKAN) {
        const t = ((frame - L.mulai) % 30 + 30) % 30;
        if (t > 18) continue;
        const radius = 8 + t * 5.2;
        const op = Math.max(0, 1 - t / 18);
        for (let i = 0; i < 22; i++) {
            const sudut = (i / 22) * Math.PI * 2 + L.x;
            const x = L.x + Math.cos(sudut) * radius;
            const y = L.y + Math.sin(sudut) * radius + t * t * 0.12;
            s += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${(2.6 - t * 0.09).toFixed(2)}" fill="${L.warna}" opacity="${op.toFixed(2)}"/>`;
            const x2 = L.x + Math.cos(sudut) * radius * 0.62;
            const y2 = L.y + Math.sin(sudut) * radius * 0.62 + t * t * 0.08;
            s += `<circle cx="${x2.toFixed(1)}" cy="${y2.toFixed(1)}" r="1.4" fill="#ffffff" opacity="${(op * 0.8).toFixed(2)}"/>`;
        }
    }
    return s;
}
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
    const bintang = BINTANG.map(b => `<circle cx="${b.x.toFixed(0)}" cy="${b.y.toFixed(0)}" r="${b.r.toFixed(1)}" fill="#ffffff" opacity="${(0.35 + 0.6 * Math.abs(Math.sin(frame / 4 + b.fase))).toFixed(2)}"/>`).join('');
    // Kotak menyesuaikan skala sisa waktu: durasi pendek tidak perlu kotak hari.
    let kotak;
    if (sisa.hari > 0) kotak = [[String(sisa.hari), 'HARI'], [dua(sisa.jam), 'JAM'], [dua(sisa.menit), 'MENIT'], [dua(sisa.detik), 'DETIK']];
    else if (sisa.jam > 0) kotak = [[dua(sisa.jam), 'JAM'], [dua(sisa.menit), 'MENIT'], [dua(sisa.detik), 'DETIK']];
    else if (sisa.menit > 0) kotak = [[dua(sisa.menit), 'MENIT'], [dua(sisa.detik), 'DETIK']];
    else kotak = [[dua(sisa.detik), 'DETIK']];
    const lebarKotak = 132, jarak = 20;
    const totalLebar = kotak.length * lebarKotak + (kotak.length - 1) * jarak;
    const mulaiX = (800 - totalLebar) / 2;
    const denyut = 1 + 0.012 * Math.sin(frame / 3);
    const kotakSvg = kotak.map(([angka, label], i) => {
        const x = mulaiX + i * (lebarKotak + jarak);
        const ukuranAngka = angka.length <= 2 ? 54 : angka.length === 3 ? 46 : angka.length === 4 ? 38 : 32;
        const terakhir = i === kotak.length - 1;
        return `<g transform="translate(${x + 66} 300) scale(${terakhir ? denyut.toFixed(3) : 1}) translate(${-66} -62)">
            <rect x="0" y="0" width="132" height="124" rx="18" fill="#141b3d" fill-opacity="0.88" stroke="${terakhir ? '#ffd166' : '#3a4a8f'}" stroke-width="2"/>
            <text x="66" y="66" font-family="DejaVu Sans" font-size="${ukuranAngka}" font-weight="bold" fill="#ffffff" text-anchor="middle">${angka}</text>
            <text x="66" y="100" font-family="DejaVu Sans" font-size="17" letter-spacing="3" fill="#9db4ff" text-anchor="middle">${label}</text>
        </g>`;
    }).join('');
    const judul = lolosXml(info.judul);
    const ukuranJudul = judul.length <= 16 ? 40 : judul.length <= 24 ? 33 : judul.length <= 34 ? 27 : 22;
    return `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="450">
        <defs><linearGradient id="langit" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stop-color="#05071f"/><stop offset="0.6" stop-color="#101a4d"/><stop offset="1" stop-color="#2b1055"/>
        </linearGradient></defs>
        <rect width="800" height="450" fill="url(#langit)"/>
        ${bintang}
        <circle cx="712" cy="58" r="26" fill="#f4f1de"/><circle cx="700" cy="50" r="22" fill="#0a0f33"/>
        ${kembangApi(frame)}
        <text x="400" y="88" font-family="DejaVu Sans" font-size="${ukuranJudul}" font-weight="bold" fill="#ffd166" text-anchor="middle">${judul}</text>
        <text x="400" y="124" font-family="DejaVu Sans" font-size="19" fill="#cdd7ff" text-anchor="middle">${lolosXml(info.subjudul)}</text>
        ${kotakSvg}
        <text x="400" y="428" font-family="DejaVu Sans" font-size="16" fill="#8fa3e8" text-anchor="middle">HuezaAI • ${lolosXml(info.labelTarget)}</text>
    </svg>`;
}

async function buatGifCountdown(sekarang = Date.now(), pilihan) {
    const info = normalisasiPilihan(pilihan, sekarang);
    const JUMLAH_FRAME = 30; // 30 frame x 100ms = 3 detik, angka detik ikut berdetak
    const frameRgb = [];
    for (let f = 0; f < JUMLAH_FRAME; f++) {
        const sisa = sisaWaktu(sekarang + f * 100, info.target);
        const { data, info: meta } = await sharp(Buffer.from(svgFrame(f, sisa, info)))
            .raw().toBuffer({ resolveWithObject: true });
        frameRgb.push({ data, channels: meta.channels, width: meta.width, height: meta.height });
    }
    const sampel = [];
    for (const fr of frameRgb) {
        for (let i = 0; i < fr.data.length; i += fr.channels * 61) {
            sampel.push([fr.data[i], fr.data[i + 1], fr.data[i + 2]]);
        }
    }
    const palet = paletAdaptif(sampel);
    const petakan = pemetaPalet(palet);
    const frames = frameRgb.map(fr => {
        const piksel = new Uint8Array(fr.width * fr.height);
        for (let i = 0, j = 0; i < fr.data.length; i += fr.channels, j++) {
            piksel[j] = petakan(fr.data[i], fr.data[i + 1], fr.data[i + 2]);
        }
        return piksel;
    });
    return encodeGif(frames, 800, 450, 10, palet);
}

function embedCountdown(EmbedBuilder, sekarang = Date.now(), pilihan) {
    const info = normalisasiPilihan(pilihan, sekarang);
    const s = sisaWaktu(sekarang, info.target);
    const unix = Math.floor(info.target / 1000);
    const fields = [];
    if (s.hari > 0) fields.push({ name: '📅 Hari', value: `**${s.hari}**`, inline: true });
    if (s.hari > 0 || s.jam > 0) fields.push({ name: '🕐 Jam', value: `**${s.jam}**`, inline: true });
    if (s.hari > 0 || s.jam > 0 || s.menit > 0) fields.push({ name: '⏱️ Menit', value: `**${s.menit}**`, inline: true });
    fields.push({ name: '⏳ Detik', value: `**${s.detik}**`, inline: true });
    return new EmbedBuilder()
        .setTitle(info.judulEmbed)
        .setDescription(s.totalMs > 0
            ? `Target tiba <t:${unix}:R> — tepatnya <t:${unix}:F> (WIB).\nGIF di bawah berdetak real-time; panggil lagi \`${info.perintahUlang}\` buat angka terbaru.${info.catatan ? `\n⚠️ ${info.catatan}` : ''}`
            : `🎉 **Waktunya tiba: ${info.labelTarget}!**`)
        .addFields(...fields)
        .setImage(`attachment://${info.namaFile}`)
        .setColor(0xffd166)
        .setFooter({ text: `HuezaAI • ${formatTargetWib(info.target)}` })
        .setTimestamp();
}

module.exports = { TARGET_2027, TAHUN_MIN, TAHUN_MAX, targetTahun, targetWib, formatTargetWib, tahunBerikutnya, parseCountdown, parseTahunCountdown, ramadanBerikutnya, sisaWaktu, buatGifCountdown, embedCountdown };
