// Countdown Tahun Baru 2027 dengan GIF animasi
// dibuat lokal (SVG -> sharp -> encoder GIF sendiri), tanpa API eksternal.
// API gambar countdown gratis umumnya butuh key / sering mati dan hasilnya
// statis; GIF lokal selalu jalan dan angkanya sesuai waktu nyata.
const sharp = require('sharp');

const TARGET_2027 = Date.UTC(2026, 11, 31, 17, 0, 0); // 1 Jan 2027 00:00 WIB (UTC+7)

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
function svgFrame(frame, sisa) {
    const bintang = BINTANG.map(b => `<circle cx="${b.x.toFixed(0)}" cy="${b.y.toFixed(0)}" r="${b.r.toFixed(1)}" fill="#ffffff" opacity="${(0.35 + 0.6 * Math.abs(Math.sin(frame / 4 + b.fase))).toFixed(2)}"/>`).join('');
    const kotak = [
        [String(sisa.hari), 'HARI'], [dua(sisa.jam), 'JAM'], [dua(sisa.menit), 'MENIT'], [dua(sisa.detik), 'DETIK'],
    ];
    const denyut = 1 + 0.012 * Math.sin(frame / 3);
    const kotakSvg = kotak.map(([angka, label], i) => {
        const x = 108 + i * 152;
        return `<g transform="translate(${x + 66} 300) scale(${i === 3 ? denyut.toFixed(3) : 1}) translate(${-66} -62)">
            <rect x="0" y="0" width="132" height="124" rx="18" fill="#141b3d" fill-opacity="0.88" stroke="${i === 3 ? '#ffd166' : '#3a4a8f'}" stroke-width="2"/>
            <text x="66" y="66" font-family="DejaVu Sans" font-size="54" font-weight="bold" fill="#ffffff" text-anchor="middle">${angka}</text>
            <text x="66" y="100" font-family="DejaVu Sans" font-size="17" letter-spacing="3" fill="#9db4ff" text-anchor="middle">${label}</text>
        </g>`;
    }).join('');
    return `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="450">
        <defs><linearGradient id="langit" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stop-color="#05071f"/><stop offset="0.6" stop-color="#101a4d"/><stop offset="1" stop-color="#2b1055"/>
        </linearGradient></defs>
        <rect width="800" height="450" fill="url(#langit)"/>
        ${bintang}
        <circle cx="712" cy="58" r="26" fill="#f4f1de"/><circle cx="700" cy="50" r="22" fill="#0a0f33"/>
        ${kembangApi(frame)}
        <text x="400" y="88" font-family="DejaVu Sans" font-size="40" font-weight="bold" fill="#ffd166" text-anchor="middle">MENUJU 2027</text>
        <text x="400" y="124" font-family="DejaVu Sans" font-size="19" fill="#cdd7ff" text-anchor="middle">Hitung mundur Tahun Baru • 1 Januari 2027 00.00 WIB</text>
        ${kotakSvg}
        <text x="400" y="428" font-family="DejaVu Sans" font-size="16" fill="#8fa3e8" text-anchor="middle">HuezaAI • Selamat menyambut tahun baru!</text>
    </svg>`;
}

async function buatGifCountdown(sekarang = Date.now()) {
    const JUMLAH_FRAME = 30; // 30 frame x 100ms = 3 detik, angka detik ikut berdetak
    const frameRgb = [];
    for (let f = 0; f < JUMLAH_FRAME; f++) {
        const sisa = sisaWaktu(sekarang + f * 100);
        const { data, info } = await sharp(Buffer.from(svgFrame(f, sisa)))
            .raw().toBuffer({ resolveWithObject: true });
        frameRgb.push({ data, channels: info.channels, width: info.width, height: info.height });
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

function embedCountdown(EmbedBuilder, sekarang = Date.now()) {
    const s = sisaWaktu(sekarang);
    const unix = Math.floor(TARGET_2027 / 1000);
    return new EmbedBuilder()
        .setTitle('🎆 Countdown Tahun Baru 2027')
        .setDescription(s.totalMs > 0
            ? `Tahun baru tiba <t:${unix}:R> — tepatnya <t:${unix}:F> (WIB).\nGIF di bawah berdetak real-time; panggil lagi \`-ai countdown\` buat angka terbaru.`
            : '🎉 **Selamat Tahun Baru 2027!** Semoga tahun ini penuh hal baik.')
        .addFields(
            { name: '📅 Hari', value: `**${s.hari}**`, inline: true },
            { name: '🕐 Jam', value: `**${s.jam}**`, inline: true },
            { name: '⏱️ Menit', value: `**${s.menit}**`, inline: true },
            { name: '⏳ Detik', value: `**${s.detik}**`, inline: true },
        )
        .setImage('attachment://countdown-2027.gif')
        .setColor(0xffd166)
        .setFooter({ text: 'HuezaAI • 1 Januari 2027 00.00 WIB' })
        .setTimestamp();
}

module.exports = { TARGET_2027, sisaWaktu, buatGifCountdown, embedCountdown };
