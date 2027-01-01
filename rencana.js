// Ingatan janji/rencana HuezaAI (HuezaAI dev, 1 Jan 2027).
// Rencana bertanggal jelas dari obrolan disimpan per user per scope
// (guild id, atau 'dm'), diingatkan otomatis sebelum waktunya.
// Waktu ambigu tidak pernah dikarang jadi pengingat.
const fs = require('fs');
const path = require('path');
const FILE = path.join(__dirname, 'rencana.json');
const WIB = 7 * 3600000;
const MAKS_PER_USER = 30;

function muat(file = FILE) { try { const d = JSON.parse(fs.readFileSync(file, 'utf8')); return Array.isArray(d) ? d : []; } catch (_) { return []; } }
function simpan(d, file = FILE) {
    const tmp = file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(d, null, 2));
    fs.renameSync(tmp, file);
}

// Bagian tanggal/jam dalam WIB dari timestamp UTC.
function bagianWib(ms) {
    const d = new Date(ms + WIB);
    return { th: d.getUTCFullYear(), bl: d.getUTCMonth(), tg: d.getUTCDate(), hari: d.getUTCDay() };
}
function targetWib(th, bl, tg, jam = 7, menit = 0) { return Date.UTC(th, bl, tg, jam, menit) - WIB; }

const HARI = { minggu: 0, senin: 1, selasa: 2, rabu: 3, kamis: 4, jumat: 5, "jum'at": 5, sabtu: 6 };
const BULAN = { januari: 0, februari: 1, maret: 2, april: 3, mei: 4, juni: 5, juli: 6, agustus: 7, september: 8, oktober: 9, november: 10, desember: 11, jan: 0, feb: 1, mar: 2, apr: 3, jun: 5, jul: 6, agu: 7, sep: 8, okt: 9, nov: 10, des: 11 };

// Kata kegiatan/rencana: tanpa ini, sebutan waktu saja bukan rencana.
const KATA_RENCANA = /\b(ujian|ulangan|presentasi|tugas|deadline|tenggat|rapat|meeting|pertemuan|kelas|sekolah|kuliah|kerja|wawancara|interview|janji|jadwal|acara|berangkat|pergi|pulang|mudik|liburan|ulang tahun|ultah|nikah|lamaran|wisuda|daftar|pendaftaran|bayar|tagihan|kontrol|periksa|dokter|latihan|tanding|lomba|kompetisi|presentasi|seminar|webinar|zoom|call|telepon|ketemu|bertemu|kumpul|main|nonton|makan|belajar|ngaji|ibadah|gereja|masjid|olahraga|gym|futsal|basket|renang|les|kursus|bimbel|praktikum|sidang|skripsi|proposal|pengumpulan|kumpul tugas)\b/i;
// Bukan rencana user sendiri / pertanyaan / masa lalu.
const BUKAN_RENCANA = /\b(kemarin|tadi|dulu|sudah|udah|telah|selesai|apakah|kapan|kenapa|mengapa|bagaimana|gimana|siapa|apa itu|contoh|misalnya|seandainya|kalau saja|pengen|ingin banget|mimpi)\b/i;

function jamDari(teks) {
    const m = teks.match(/\bjam\s*(\d{1,2})(?:[.:](\d{2}))?\s*(pagi|siang|sore|malam)?\b/i)
        || teks.match(/\bpukul\s*(\d{1,2})(?:[.:](\d{2}))?\s*(pagi|siang|sore|malam)?\b/i);
    if (!m) return null;
    let jam = parseInt(m[1], 10);
    const menit = m[2] ? parseInt(m[2], 10) : 0;
    if (jam > 23 || menit > 59) return null;
    const ket = (m[3] || '').toLowerCase();
    if ((ket === 'sore' || ket === 'malam' || ket === 'siang') && jam < 12) jam += 12;
    if (ket === 'pagi' && jam === 12) jam = 0;
    return { jam, menit };
}

// Parse rencana dari satu pesan. Balik { waktuMs, teks, adaJam } atau null.
function parseRencana(pesan, sekarangMs = Date.now()) {
    const teks = String(pesan || '').trim();
    if (teks.length < 8 || teks.length > 500) return null;
    const t = teks.toLowerCase();
    if (!KATA_RENCANA.test(t) || BUKAN_RENCANA.test(t) || t.includes('?')) return null;
    // Minta diingatkan eksplisit ditangani mantra INGATKAN, bukan di sini.
    if (/\b(ingatkan|pengingat|alarm|timer)\b/i.test(t)) return null;
    const kini = bagianWib(sekarangMs);
    const jamInfo = jamDari(t);
    const jam = jamInfo ? jamInfo.jam : 7;
    const menit = jamInfo ? jamInfo.menit : 0;
    let waktuMs = null;

    let m;
    if (/\bbesok lusa\b/.test(t)) {
        waktuMs = targetWib(kini.th, kini.bl, kini.tg + 2, jam, menit);
    } else if (/\bbesok\b/.test(t)) {
        waktuMs = targetWib(kini.th, kini.bl, kini.tg + 1, jam, menit);
    } else if (/\blusa\b/.test(t)) {
        waktuMs = targetWib(kini.th, kini.bl, kini.tg + 2, jam, menit);
    } else if ((m = t.match(/\b(\d{1,3})\s*hari lagi\b/))) {
        waktuMs = targetWib(kini.th, kini.bl, kini.tg + parseInt(m[1], 10), jam, menit);
    } else if (/\bminggu depan\b/.test(t)) {
        // Tanpa hari tertentu, "minggu depan" terlalu ambigu kecuali
        // disertai nama hari (ditangani cabang hari di bawah).
        const mh = t.match(/\b(minggu|senin|selasa|rabu|kamis|jumat|jum'at|sabtu)\b/);
        if (!mh) return null;
        let selisih = (HARI[mh[1]] - kini.hari + 7) % 7;
        if (selisih === 0) selisih = 7;
        waktuMs = targetWib(kini.th, kini.bl, kini.tg + selisih + 7, jam, menit);
    } else if ((m = t.match(/\bhendak\s+|hari\s+(minggu|senin|selasa|rabu|kamis|jumat|jum'at|sabtu)\b/)) || (m = t.match(/\b(minggu|senin|selasa|rabu|kamis|jumat|jum'at|sabtu)\s+(depan|ini|besok)\b/))) {
        const namaHari = m[1];
        let selisih = (HARI[namaHari] - kini.hari + 7) % 7;
        if (selisih === 0) selisih = 7;
        if (/\bdepan\b/.test(t) && selisih <= 7 && !/\bminggu depan\b/.test(t)) { /* hari X depan = kemunculan berikutnya */ }
        waktuMs = targetWib(kini.th, kini.bl, kini.tg + selisih, jam, menit);
    } else if ((m = t.match(/\btanggal\s*(\d{1,2})(?:\s+(januari|februari|maret|april|mei|juni|juli|agustus|september|oktober|november|desember|jan|feb|mar|apr|jun|jul|agu|sep|okt|nov|des))?(?:\s+(\d{4}))?\b/))) {
        const tg = parseInt(m[1], 10);
        if (tg < 1 || tg > 31) return null;
        const bl = m[2] ? BULAN[m[2]] : kini.bl;
        let th = m[3] ? parseInt(m[3], 10) : kini.th;
        waktuMs = targetWib(th, bl, tg, jam, menit);
        if (!m[3] && waktuMs <= sekarangMs) waktuMs = targetWib(th + 1, bl, tg, jam, menit);
        // Tanggal mustahil (mis. 31 Feb) bergeser bulan -> tolak.
        const cek = bagianWib(waktuMs);
        if (cek.tg !== tg || cek.bl !== bl) return null;
    } else if ((m = t.match(/\b(\d{1,2})\s+(januari|februari|maret|april|mei|juni|juli|agustus|september|oktober|november|desember)\s+(\d{4})\b/))) {
        const tg = parseInt(m[1], 10), bl = BULAN[m[2]], th = parseInt(m[3], 10);
        waktuMs = targetWib(th, bl, tg, jam, menit);
        const cek = bagianWib(waktuMs);
        if (cek.tg !== tg || cek.bl !== bl) return null;
    } else if (/\bnanti malam\b/.test(t)) {
        waktuMs = targetWib(kini.th, kini.bl, kini.tg, jamInfo ? jam : 19, menit);
    } else if (/\bnanti sore\b/.test(t)) {
        waktuMs = targetWib(kini.th, kini.bl, kini.tg, jamInfo ? jam : 16, menit);
    } else {
        return null;
    }
    if (!waktuMs || waktuMs <= sekarangMs) return null;
    if (waktuMs - sekarangMs > 366 * 86400000) return null;
    return { waktuMs, teks: teks.slice(0, 200), adaJam: !!jamInfo };
}

function tambahRencana({ userId, scope, channelId, waktuMs, teks, adaJam }, file = FILE) {
    const d = muat(file);
    const milik = d.filter(x => x.userId === userId && x.scope === scope && !x.terkirim);
    // Dedup: rencana sama persis belum terkirim tidak disimpan dua kali.
    if (milik.some(x => x.waktuMs === waktuMs && x.teks === teks)) return null;
    if (milik.length >= MAKS_PER_USER) return null;
    const entri = {
        id: Date.now().toString(36) + Math.random().toString(36).slice(2, 7),
        userId, scope, channelId, waktuMs, teks, adaJam: !!adaJam,
        dibuat: Date.now(), terkirim: false,
    };
    d.push(entri);
    simpan(d, file);
    return entri;
}

function daftarRencana(userId, scope, file = FILE) {
    return muat(file)
        .filter(x => x.userId === userId && x.scope === scope && !x.terkirim && x.waktuMs > Date.now() - 86400000)
        .sort((a, b) => a.waktuMs - b.waktuMs);
}

function hapusRencana(userId, scope, nomor, file = FILE) {
    const daftar = daftarRencana(userId, scope, file);
    const target = daftar[nomor - 1];
    if (!target) return null;
    simpan(muat(file).filter(x => x.id !== target.id), file);
    return target;
}

// Rencana yang waktunya mengingatkan: 1 jam sebelum bila ada jam jelas,
// atau pagi hari-H (06.00 WIB) bila hanya tanggal. Idempotent: entri
// ditandai terkirim di disk SEBELUM pesan dikirim, restart tidak dobel.
function waktuIngat(entri) {
    if (entri.adaJam) return entri.waktuMs - 3600000;
    const b = bagianWib(entri.waktuMs);
    return targetWib(b.th, b.bl, b.tg, 6, 0);
}

function ambilJatuhTempo(sekarangMs = Date.now(), file = FILE) {
    const d = muat(file);
    const jatuh = d.filter(x => !x.terkirim && waktuIngat(x) <= sekarangMs && x.waktuMs > sekarangMs - 86400000);
    if (!jatuh.length) return [];
    const ids = new Set(jatuh.map(x => x.id));
    for (const x of d) if (ids.has(x.id)) { x.terkirim = true; x.terkirimPada = sekarangMs; }
    // Bersihkan entri lama terkirim > 30 hari.
    simpan(d.filter(x => !x.terkirim || sekarangMs - (x.terkirimPada || 0) < 30 * 86400000), file);
    return jatuh;
}

function formatWaktu(ms) {
    return new Date(ms).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta', weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }) + ' WIB';
}

function mulaiPengingatRencana(client, file = FILE) {
    const cek = async () => {
        let jatuh = [];
        try { jatuh = ambilJatuhTempo(Date.now(), file); } catch (e) { console.log('Rencana gagal cek:', e.message); return; }
        for (const r of jatuh) {
            const pesan = `📌 <@${r.userId}> pengingat rencana: **${r.teks}**\n🕐 ${formatWaktu(r.waktuMs)}`;
            try {
                const ch = await client.channels.fetch(r.channelId).catch(() => null);
                if (ch) { await ch.send(pesan); continue; }
                throw new Error('channel tidak ketemu');
            } catch (_) {
                try { const u = await client.users.fetch(r.userId); await u.send(pesan); }
                catch (e) { console.log('Gagal kirim pengingat rencana:', e.message); }
            }
        }
    };
    setInterval(cek, 30000);
    console.log(`Rencana aktif: ${muat(file).filter(x => !x.terkirim).length} tersimpan`);
}

module.exports = { parseRencana, tambahRencana, daftarRencana, hapusRencana, ambilJatuhTempo, waktuIngat, formatWaktu, mulaiPengingatRencana, muat };
