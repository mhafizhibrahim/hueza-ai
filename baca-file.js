// Baca file upload HuezaAI (HuezaAI dev, 1 Jan 2027): PDF + teks.
// File hanya dibaca di memori, tidak disimpan, isinya tidak dieksekusi.
const MAKS_PDF = 8 * 1024 * 1024;
const MAKS_TEKS = 512 * 1024;
const MAKS_HALAMAN = 30;
const MAKS_KARAKTER = 12000;
const EKSTENSI_TEKS = /\.(txt|md|markdown|json|js|ts|py|java|c|cpp|cs|html|css|csv|tsv|log|yml|yaml|toml|ini|xml|sh|bat|rs|go|php|sql)$/i;

function jenisFile(nama, contentType) {
    const n = String(nama || '');
    if (/\.pdf$/i.test(n) || contentType === 'application/pdf') return 'pdf';
    if (EKSTENSI_TEKS.test(n) || String(contentType || '').startsWith('text/')) return 'teks';
    return null;
}

function terlihatBinary(buf) {
    const sampel = buf.subarray(0, Math.min(buf.length, 4096));
    let kontrol = 0;
    for (const b of sampel) {
        if (b === 0) return true;
        if (b < 9 || (b > 13 && b < 32)) kontrol++;
    }
    return sampel.length > 0 && kontrol / sampel.length > 0.05;
}

async function ekstrakPdf(buf) {
    const { extractText, getDocumentProxy } = require('unpdf');
    const pdf = await getDocumentProxy(new Uint8Array(buf));
    const total = pdf.numPages;
    const halaman = Math.min(total, MAKS_HALAMAN);
    const { text } = await extractText(pdf, { mergePages: false });
    const isi = (Array.isArray(text) ? text.slice(0, halaman) : [text]).join('\n').trim();
    return { isi, halaman, totalHalaman: total };
}

// Balik { ok, isi, catatan } atau { ok:false, alasan }.
async function bacaLampiran({ nama, contentType, size, url }, fetchFn = fetch) {
    const jenis = jenisFile(nama, contentType);
    if (!jenis) return { ok: false, alasan: `file "${nama}" bukan PDF/teks yang bisa kubaca` };
    const maks = jenis === 'pdf' ? MAKS_PDF : MAKS_TEKS;
    if (size > maks) return { ok: false, alasan: `file "${nama}" terlalu besar (${(size / 1048576).toFixed(1)} MB, batas ${maks / 1048576} MB)` };
    let buf;
    try {
        const res = await fetchFn(url);
        if (!res.ok) return { ok: false, alasan: `gagal unduh file "${nama}" (HTTP ${res.status})` };
        buf = Buffer.from(await res.arrayBuffer());
    } catch (e) {
        return { ok: false, alasan: `gagal unduh file "${nama}": ${e.message}` };
    }
    if (buf.length > maks) return { ok: false, alasan: `file "${nama}" terlalu besar` };
    try {
        if (jenis === 'pdf') {
            if (!buf.subarray(0, 5).toString('latin1').startsWith('%PDF-'))
                return { ok: false, alasan: `file "${nama}" namanya PDF tapi isinya bukan PDF` };
            const { isi, halaman, totalHalaman } = await ekstrakPdf(buf);
            if (!isi) return { ok: false, alasan: `PDF "${nama}" tidak ada teks yang bisa diekstrak (mungkin hasil scan/gambar)` };
            let teks = isi;
            let catatan = totalHalaman > halaman ? ` (${halaman} dari ${totalHalaman} halaman pertama)` : '';
            if (teks.length > MAKS_KARAKTER) { teks = teks.slice(0, MAKS_KARAKTER); catatan += ' [isi dipotong, terlalu panjang]'; }
            return { ok: true, isi: teks, catatan };
        }
        if (terlihatBinary(buf)) return { ok: false, alasan: `file "${nama}" isinya binary, bukan teks` };
        let teks = buf.toString('utf8');
        let catatan = '';
        if (teks.length > MAKS_KARAKTER) { teks = teks.slice(0, MAKS_KARAKTER); catatan = ' [isi dipotong, terlalu panjang]'; }
        if (!teks.trim()) return { ok: false, alasan: `file "${nama}" kosong` };
        return { ok: true, isi: teks, catatan };
    } catch (e) {
        return { ok: false, alasan: `gagal membaca file "${nama}": ${e.message}` };
    }
}

module.exports = { bacaLampiran, jenisFile, terlihatBinary, ekstrakPdf, MAKS_PDF, MAKS_TEKS, MAKS_HALAMAN };
