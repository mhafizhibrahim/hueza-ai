// HuezaAI dev (31 Des 2026): video lirik multi-gaya, dibuat lokal.
// Gaya: karaoke (highlight per kata), neon, minimalis, retro.
// Animasi teks halus + background gradien/partikel dirender frame
// demi frame (SVG -> PNG via sharp -> ffmpeg). Suara tetap narasi
// TTS per baris + musik latar sintetis bebas hak cipta; tidak ada
// lagu berhak cipta dan tidak ada scraper layanan pihak ketiga.
const { execFile } = require('child_process');
const fs = require('fs');
const https = require('https');
const os = require('os');
const path = require('path');
const sharp = require('sharp');
const ffmpegPath = require('ffmpeg-static');

const W = 1280, H = 720, FPS = 15;
// Tujuh gaya setara generator populer (karakter mirip, desain sendiri):
// v1 karaoke, v2 neon, v3 minimalis, v4 retro, v5 sinematik, v6 pop, v7 lofi.
const GAYA = ['karaoke', 'neon', 'minimalis', 'retro', 'sinematik', 'pop', 'lofi'];
const ALIAS_GAYA = {
    v1: 'karaoke', karaoke: 'karaoke', 'word-highlight': 'karaoke', highlight: 'karaoke',
    v2: 'neon', neon: 'neon', glow: 'neon', cyber: 'neon',
    v3: 'minimalis', minimalis: 'minimalis', minimal: 'minimalis', simpel: 'minimalis', clean: 'minimalis',
    v4: 'retro', retro: 'retro', vintage: 'retro', vhs: 'retro', jadul: 'retro',
    v5: 'sinematik', sinematik: 'sinematik', cinematic: 'sinematik', film: 'sinematik',
    v6: 'pop', pop: 'pop', ceria: 'pop', warna: 'pop',
    v7: 'lofi', lofi: 'lofi', estetik: 'lofi', aesthetic: 'lofi', pastel: 'lofi',
    foto: 'karaoke',
};

function normalGaya(g) {
    return ALIAS_GAYA[String(g || '').trim().toLowerCase()] || 'karaoke';
}

// Perintah langsung, contoh:
// "video lirik neon: baris 1 | baris 2"
// "video lirik v6 tema hitam durasi 3: ..."  (tema hitam/putih, durasi detik/baris)
// "video lirik karaoke duet Rani & Budi: ..." (baris bergantian dua penyanyi)
// "video lirik foto: ..." + lampiran foto sebagai latar
function deteksiVideoLirik(teks) {
    const t = String(teks || '').trim();
    const kepala = t.match(/^(?:tolong\s+)?(?:buat(?:kan)?|bikin(?:kan)?|generate)?\s*video\s+lirik\b([\s\S]*)$/i);
    if (!kepala) return null;
    const sisa = kepala[1];
    const titikDua = sisa.indexOf(':');
    const opsiTeks = titikDua >= 0 ? sisa.slice(0, titikDua) : sisa;
    const isi = titikDua >= 0 ? sisa.slice(titikDua + 1).trim() : '';
    const gayaM = opsiTeks.match(/\b(v[1-7]|karaoke|neon|minimalis|minimal|retro|vintage|vhs|sinematik|cinematic|pop|lofi|estetik|foto)\b/i);
    const temaM = opsiTeks.match(/\btema\s+(hitam|putih|gelap|terang)\b/i)
        || opsiTeks.match(/\b(hitam|putih)\b/i);
    const durasiM = opsiTeks.match(/\bdurasi\s*(\d+(?:[.,]\d+)?)\s*(?:detik|s)?\b/i);
    const duetM = opsiTeks.match(/\bduet\s+([^:&|]+?)\s*&\s*([^:&|]+?)\s*$/i);
    const baris = isi.split(/\s*\|\s*|\n+/).map(b => b.trim()).filter(Boolean).slice(0, 6);
    return {
        gaya: normalGaya(gayaM && gayaM[1]),
        gayaDiminta: gayaM ? gayaM[1].toLowerCase() : null,
        foto: /\bfoto\b/i.test(opsiTeks),
        tema: temaM ? (/hitam|gelap/i.test(temaM[1]) ? 'hitam' : 'putih') : null,
        durasiBaris: durasiM ? Math.max(1.5, Math.min(8, parseFloat(durasiM[1].replace(',', '.')))) : null,
        duet: duetM ? [duetM[1].trim().slice(0, 24), duetM[2].trim().slice(0, 24)] : null,
        baris,
    };
}

function escapeXml(t) {
    return String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
const jepit = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const easeOut = t => 1 - Math.pow(1 - jepit(t, 0, 1), 3);
const easeInOut = t => { t = jepit(t, 0, 1); return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; };
// Acak deterministik (partikel/grain sama di tiap render).
function acak(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }

function unduhSuara(teks) {
    const url = 'https://translate.google.com/translate_tts?ie=UTF-8&tl=id&client=tw-ob&q=' + encodeURIComponent(teks.slice(0, 180));
    return new Promise((resolve, reject) => {
        const req = https.get(url, { headers: { 'User-Agent': 'Mozilla/5.0' } }, res => {
            if (res.statusCode !== 200) { res.resume(); return reject(new Error('TTS HTTP ' + res.statusCode)); }
            const chunks = [];
            res.on('data', c => chunks.push(c));
            res.on('end', () => resolve(Buffer.concat(chunks)));
        });
        req.on('error', reject);
        req.setTimeout(15000, () => req.destroy(new Error('TTS timeout')));
    });
}

function durasiAudio(file) {
    return new Promise(resolve => {
        execFile(ffmpegPath, ['-i', file], (err, stdout, stderr) => {
            const m = String(stderr).match(/Duration: (\d+):(\d+):([\d.]+)/);
            resolve(m ? (+m[1]) * 3600 + (+m[2]) * 60 + parseFloat(m[3]) : 2.5);
        });
    });
}

function jalankan(args) {
    return new Promise((resolve, reject) => {
        execFile(ffmpegPath, args, { timeout: 180000 }, err => err ? reject(err) : resolve());
    });
}

// Tata letak kata: bungkus ke maks 3 baris visual, posisi x per kata.
function tataKata(teks) {
    const kata = teks.split(/\s+/).filter(Boolean);
    const ukuran = kata.join(' ').length > 42 ? 46 : kata.join(' ').length > 28 ? 56 : 66;
    const lebarKata = k => k.length * ukuran * 0.72;
    const spasi = ukuran * 0.40, maksLebar = W - 220;
    const barisVisual = [[]];
    let lebar = 0;
    for (const k of kata) {
        const lk = lebarKata(k);
        if (lebar > 0 && lebar + spasi + lk > maksLebar && barisVisual.length < 3) {
            barisVisual.push([]); lebar = 0;
        }
        barisVisual[barisVisual.length - 1].push(k);
        lebar += (lebar ? spasi : 0) + lk;
    }
    const hasil = [];
    const tinggiBaris = ukuran * 1.35;
    const yAwal = H / 2 - (barisVisual.length - 1) * tinggiBaris / 2;
    barisVisual.forEach((bk, bi) => {
        const total = bk.reduce((s, k) => s + lebarKata(k), 0) + spasi * (bk.length - 1);
        let x = (W - total) / 2;
        bk.forEach(k => {
            hasil.push({ kata: k, x, y: yAwal + bi * tinggiBaris, lebar: lebarKata(k) });
            x += lebarKata(k) + spasi;
        });
    });
    return { kata: hasil, ukuran };
}

// Indeks kata aktif menurut progres baris (bobot panjang kata).
function kataAktif(kata, progres) {
    const bobot = kata.map(k => k.kata.length + 2);
    const total = bobot.reduce((a, b) => a + b, 0);
    let jalan = 0;
    for (let i = 0; i < kata.length; i++) {
        jalan += bobot[i] / total;
        if (progres < jalan) return { indeks: i, dalam: 1 - (jalan - progres) / (bobot[i] / total) };
    }
    return { indeks: kata.length - 1, dalam: 1 };
}

function partikel(seed, jumlah, t, warna, naik) {
    const r = acak(seed);
    let s = '';
    for (let i = 0; i < jumlah; i++) {
        const x0 = r() * W, y0 = r() * H, rad = 1 + r() * 3, kec = 12 + r() * 30, fase = r() * 6.28;
        const y = ((y0 - t * kec * (naik ? 1 : -0.4)) % H + H) % H;
        const x = x0 + Math.sin(t * 0.7 + fase) * 14;
        const op = 0.25 + 0.55 * (0.5 + 0.5 * Math.sin(t * 2 + fase));
        s += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${rad.toFixed(1)}" fill="${warna}" opacity="${op.toFixed(2)}"/>`;
    }
    return s;
}

function latar(gaya, t, tema) {
    if (tema === 'hitam' || tema === 'putih') {
        const gelap = tema === 'hitam';
        return `<defs><linearGradient id="bg" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stop-color="${gelap ? '#0a0a0a' : '#ffffff'}"/><stop offset="1" stop-color="${gelap ? '#232323' : '#e9e9e9'}"/></linearGradient></defs>
            <rect width="${W}" height="${H}" fill="url(#bg)"/>
            ${partikel(gelap ? 9 : 10, 46, t, gelap ? '#ffffff' : '#111111', true)}`;
    }
    if (gaya === 'neon') {
        let grid = '';
        for (let x = 0; x <= W; x += 80) grid += `<line x1="${x}" y1="0" x2="${x}" y2="${H}" stroke="#0e2a3a" stroke-width="1"/>`;
        for (let y = 0; y <= H; y += 80) grid += `<line x1="0" y1="${y}" x2="${W}" y2="${y}" stroke="#0e2a3a" stroke-width="1"/>`;
        const geser = (t * 24) % 80;
        return `<rect width="${W}" height="${H}" fill="#05060f"/>
            <ellipse cx="${W / 2}" cy="${H * 0.98}" rx="620" ry="170" fill="#123a5e" opacity="0.35"/>
            <g transform="translate(0 ${geser.toFixed(1)})">${grid}</g>${partikel(77, 42, t, '#37e6ff', true)}`;
    }
    if (gaya === 'minimalis') {
        return `<rect width="${W}" height="${H}" fill="#f4efe6"/>
            <circle cx="${W - 150}" cy="130" r="190" fill="#e8ddc9" opacity="0.7"/>
            <circle cx="120" cy="${H - 90}" r="130" fill="#e8ddc9" opacity="0.55"/>`;
    }
    if (gaya === 'retro') {
        let garis = '';
        for (let y = 0; y < H; y += 6) garis += `<rect x="0" y="${y}" width="${W}" height="2" fill="#000" opacity="0.10"/>`;
        const r = acak(1000 + Math.floor(t * FPS));
        let grain = '';
        for (let i = 0; i < 90; i++) grain += `<rect x="${(r() * W).toFixed(0)}" y="${(r() * H).toFixed(0)}" width="2" height="2" fill="#fff" opacity="${(r() * 0.25).toFixed(2)}"/>`;
        const tracking = ((t * 90) % (H + 160)) - 80;
        return `<defs><linearGradient id="bg" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stop-color="#2b1055"/><stop offset="0.55" stop-color="#7597de"/><stop offset="0.78" stop-color="#ff7e5f"/><stop offset="1" stop-color="#feb47b"/></linearGradient></defs>
            <rect width="${W}" height="${H}" fill="url(#bg)"/>
            <circle cx="${W / 2}" cy="${H * 0.80}" r="185" fill="#ffd319" opacity="0.85"/>
            ${[0, 1, 2, 3, 4].map(i => `<rect x="0" y="${H * 0.80 + i * 26}" width="${W}" height="${5 + i * 3}" fill="#2b1055" opacity="0.85"/>`).join('')}
            <rect x="0" y="${tracking.toFixed(0)}" width="${W}" height="46" fill="#fff" opacity="0.10"/>${garis}${grain}`;
    }
    if (gaya === 'sinematik') {
        return `<defs><radialGradient id="bg" cx="0.5" cy="0.42" r="0.95">
            <stop offset="0" stop-color="#3a2c22"/><stop offset="0.6" stop-color="#17110d"/><stop offset="1" stop-color="#000000"/></radialGradient></defs>
            <rect width="${W}" height="${H}" fill="url(#bg)"/>
            ${partikel(31, 36, t, '#e8c98a', true)}
            <rect width="${W}" height="86" fill="#000"/><rect y="${H - 86}" width="${W}" height="86" fill="#000"/>`;
    }
    if (gaya === 'pop') {
        const goyang = Math.sin(t * 2.2) * 18;
        return `<defs><linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stop-color="#ff5e8a"/><stop offset="0.55" stop-color="#ff8a3d"/><stop offset="1" stop-color="#ffc93d"/></linearGradient></defs>
            <rect width="${W}" height="${H}" fill="url(#bg)"/>
            <circle cx="${190 + goyang}" cy="150" r="120" fill="#ffffff" opacity="0.28"/>
            <circle cx="${W - 170 - goyang}" cy="${H - 150}" r="150" fill="#7b2ff7" opacity="0.30"/>
            <circle cx="${W * 0.78}" cy="120" r="64" fill="#37e6ff" opacity="0.45"/>
            ${partikel(55, 40, t, '#ffffff', true)}`;
    }
    if (gaya === 'lofi') {
        const r = acak(2000 + Math.floor(t * FPS));
        let grain = '';
        for (let i = 0; i < 60; i++) grain += `<rect x="${(r() * W).toFixed(0)}" y="${(r() * H).toFixed(0)}" width="2" height="2" fill="#5b4a68" opacity="${(r() * 0.18).toFixed(2)}"/>`;
        return `<defs><linearGradient id="bg" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stop-color="#e6d9f2"/><stop offset="0.6" stop-color="#f2dcd2"/><stop offset="1" stop-color="#d9e6dd"/></linearGradient></defs>
            <rect width="${W}" height="${H}" fill="url(#bg)"/>
            <circle cx="${W - 210}" cy="150" r="86" fill="#f7c8d8" opacity="0.8"/>
            <rect x="${W / 2 - 230}" y="${H - 168}" width="460" height="86" rx="14" fill="#fffaf2" opacity="0.85"/>
            <circle cx="${W / 2 - 130}" cy="${H - 125}" r="26" fill="none" stroke="#5b4a68" stroke-width="5"/>
            <circle cx="${W / 2 + 130}" cy="${H - 125}" r="26" fill="none" stroke="#5b4a68" stroke-width="5"/>
            <rect x="${W / 2 - 130}" y="${H - 132}" width="260" height="14" fill="#5b4a68" opacity="0.5"/>${grain}`;
    }
    // karaoke
    const hueGeser = Math.sin(t * 0.25) * 40;
    return `<defs><linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stop-color="#141433"/><stop offset="0.55" stop-color="#2a1a5e"/><stop offset="1" stop-color="#0d2b4d"/></linearGradient></defs>
        <rect width="${W}" height="${H}" fill="url(#bg)"/>
        <ellipse cx="${(W * 0.22 + hueGeser).toFixed(0)}" cy="${H * 0.2}" rx="380" ry="210" fill="#5b3df0" opacity="0.35"/>
        <ellipse cx="${(W * 0.82 - hueGeser).toFixed(0)}" cy="${H * 0.85}" rx="420" ry="230" fill="#0e7cc4" opacity="0.30"/>
        ${partikel(42, 70, t, '#ffffff', true)}`;
}

const PALET = {
    karaoke: { font: 'DejaVu Sans', tebal: 'bold', aktif: '#ffd93d', lewat: '#ffffff', belum: 'rgba(255,255,255,0.45)', label: 'KARAOKE', labelWarna: 'rgba(255,255,255,0.55)', bar: '#ffd93d', barLatar: 'rgba(255,255,255,0.18)' },
    neon: { font: 'DejaVu Sans', tebal: 'bold', aktif: '#ff2fd6', lewat: '#37e6ff', belum: 'rgba(55,230,255,0.40)', label: 'NEON', labelWarna: 'rgba(55,230,255,0.7)', bar: '#ff2fd6', barLatar: 'rgba(55,230,255,0.20)' },
    minimalis: { font: 'DejaVu Sans', tebal: 'bold', aktif: '#c05621', lewat: '#22201c', belum: 'rgba(34,32,28,0.35)', label: 'MINIMALIS', labelWarna: 'rgba(34,32,28,0.5)', bar: '#c05621', barLatar: 'rgba(34,32,28,0.15)' },
    retro: { font: 'DejaVu Serif', tebal: 'bold', aktif: '#ffe45e', lewat: '#fff7e6', belum: 'rgba(255,247,230,0.45)', label: 'RETRO', labelWarna: 'rgba(255,247,230,0.75)', bar: '#ffe45e', barLatar: 'rgba(0,0,0,0.25)' },
    sinematik: { font: 'DejaVu Serif', tebal: 'bold', aktif: '#e8c98a', lewat: '#f5ead9', belum: 'rgba(245,234,217,0.42)', label: 'SINEMATIK', labelWarna: 'rgba(232,201,138,0.75)', bar: '#e8c98a', barLatar: 'rgba(255,255,255,0.16)' },
    pop: { font: 'DejaVu Sans', tebal: 'bold', aktif: '#7b2ff7', lewat: '#ffffff', belum: 'rgba(255,255,255,0.55)', label: 'POP', labelWarna: 'rgba(255,255,255,0.85)', bar: '#ffffff', barLatar: 'rgba(0,0,0,0.18)' },
    lofi: { font: 'DejaVu Sans Mono', tebal: 'bold', aktif: '#b83a6e', lewat: '#3d2f47', belum: 'rgba(61,47,71,0.38)', label: 'LOFI', labelWarna: 'rgba(61,47,71,0.55)', bar: '#b83a6e', barLatar: 'rgba(61,47,71,0.15)' },
};
const PALET_TEMA = {
    hitam: { aktif: '#ffffff', lewat: '#f2f2f2', belum: 'rgba(255,255,255,0.40)', labelWarna: 'rgba(255,255,255,0.6)', bar: '#ffffff', barLatar: 'rgba(255,255,255,0.18)' },
    putih: { aktif: '#111111', lewat: '#1c1c1c', belum: 'rgba(0,0,0,0.35)', labelWarna: 'rgba(0,0,0,0.5)', bar: '#111111', barLatar: 'rgba(0,0,0,0.14)' },
};
const WARNA_PENYANYI = ['#ffd93d', '#37e6ff'];

// Satu frame SVG. tBaris = detik dalam baris ini, durasi baris,
// progresTotal 0..1 untuk progress bar keseluruhan.
function frameSvg(gaya, teks, tBaris, durasi, progresTotal, tGlobal, opsi = {}) {
    const p = { ...PALET[gaya], ...(opsi.tema ? PALET_TEMA[opsi.tema] : {}) };
    if (opsi.foto) Object.assign(p, { lewat: '#ffffff', belum: 'rgba(255,255,255,0.5)', labelWarna: 'rgba(255,255,255,0.8)', barLatar: 'rgba(255,255,255,0.25)' });
    const { kata, ukuran } = tataKata(teks);
    const progres = jepit(tBaris / Math.max(durasi - 0.35, 0.5), 0, 1);
    const aktif = kataAktif(kata, progres);
    const masuk = easeOut(tBaris / 0.35);
    const keluar = 1 - easeInOut((tBaris - (durasi - 0.3)) / 0.3);
    const opasitas = jepit(Math.min(masuk, keluar), 0, 1);
    const geserY = (1 - masuk) * 26;

    let teksSvg = '';
    kata.forEach((k, i) => {
        const status = i < aktif.indeks ? 'lewat' : i === aktif.indeks ? 'aktif' : 'belum';
        const warna = status === 'aktif' && opsi.duet ? WARNA_PENYANYI[opsi.penyanyiAktif || 0] : p[status];
        // Kata aktif membesar halus (pop) lalu menetap.
        const pop = status === 'aktif' ? 1 + 0.16 * Math.sin(jepit(aktif.dalam, 0, 1) * Math.PI) : 1;
        const fs = ukuran * pop;
        const cx = k.x + k.lebar / 2, cy = k.y - ukuran * 0.35;
        if ((gaya === 'karaoke' || gaya === 'pop') && status === 'aktif' && !opsi.tema && !opsi.duet) {
            teksSvg += `<rect x="${(k.x - 12).toFixed(1)}" y="${(k.y - ukuran * 1.02).toFixed(1)}" width="${(k.lebar + 24).toFixed(1)}" height="${(ukuran * 1.38).toFixed(1)}" rx="${(ukuran * 0.32).toFixed(1)}" fill="${gaya === 'pop' ? '#7b2ff7' : '#ffd93d'}" opacity="0.95"/>`;
        }
        const gayaTeks = `font-family="${p.font}" font-size="${fs.toFixed(1)}" font-weight="${p.tebal}" text-anchor="middle"`;
        if (gaya === 'neon') {
            const kedip = status === 'aktif' ? 0.85 + 0.15 * Math.sin(tGlobal * 18) : 1;
            teksSvg += `<text x="${cx}" y="${k.y}" ${gayaTeks} fill="${warna}" opacity="${(0.55 * kedip).toFixed(2)}" filter="url(#glow)">${escapeXml(k.kata)}</text>`;
        }
        if (gaya === 'retro') {
            teksSvg += `<text x="${cx - 3}" y="${k.y}" ${gayaTeks} fill="#ff3860" opacity="0.55">${escapeXml(k.kata)}</text>`
                + `<text x="${cx + 3}" y="${k.y}" ${gayaTeks} fill="#37e6ff" opacity="0.55">${escapeXml(k.kata)}</text>`;
        }
        const isi = (gaya === 'karaoke' || gaya === 'pop') && status === 'aktif' && !opsi.tema && !opsi.duet ? (gaya === 'pop' ? '#ffffff' : '#1a1a2e') : warna;
        teksSvg += `<text x="${cx.toFixed(1)}" y="${k.y.toFixed(1)}" ${gayaTeks} fill="${isi}">${escapeXml(k.kata)}</text>`;
        void cy;
    });

    const lebarBar = (W - 240) * jepit(progresTotal, 0, 1);
    const aksen = gaya === 'minimalis'
        ? `<rect x="${W / 2 - 60}" y="${H / 2 + 120}" width="${(120 * masuk).toFixed(1)}" height="4" fill="#c05621"/>` : '';
    return `<svg width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg">
        <defs><filter id="glow" x="-40%" y="-40%" width="180%" height="180%">
            <feGaussianBlur stdDeviation="7" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge>
        </filter></defs>
        ${opsi.transparan ? '' : latar(gaya, tGlobal, opsi.tema)}
        <text x="70" y="${gaya === 'sinematik' ? 140 : 84}" font-family="DejaVu Sans" font-size="24" font-weight="bold" letter-spacing="6" fill="${p.labelWarna}">HUEZAAI · ${p.label}${opsi.tema ? ' · ' + opsi.tema.toUpperCase() : ''}${opsi.foto ? ' · FOTO' : ''}</text>
        ${opsi.duet ? opsi.duet.map((nama, ni) => {
            const aktifNi = ni === (opsi.penyanyiAktif || 0);
            const cx = W / 2 + (ni === 0 ? -170 : 170);
            return `<g opacity="${aktifNi ? 1 : 0.45}"><rect x="${cx - 150}" y="104" width="300" height="52" rx="26" fill="${aktifNi ? WARNA_PENYANYI[ni] : 'rgba(127,127,127,0.35)'}"/><text x="${cx}" y="139" font-family="DejaVu Sans" font-size="26" font-weight="bold" text-anchor="middle" fill="${aktifNi ? '#14141f' : p.lewat}">🎤 ${escapeXml(nama)}</text></g>`;
        }).join('') : ''}
        <g opacity="${opasitas.toFixed(3)}" transform="translate(0 ${geserY.toFixed(1)})">${teksSvg}${aksen}</g>
        <rect x="120" y="${gaya === 'lofi' ? H - 44 : H - 64}" width="${W - 240}" height="8" rx="4" fill="${p.barLatar}"/>
        <rect x="120" y="${gaya === 'lofi' ? H - 44 : H - 64}" width="${lebarBar.toFixed(1)}" height="8" rx="4" fill="${p.bar}"/>
    </svg>`;
}

async function buatVideo(baris, gayaMentah, opsi = {}) {
    const gaya = normalGaya(gayaMentah);
    const daftar = (Array.isArray(baris) ? baris : [baris])
        .map(b => String(b).trim()).filter(Boolean).slice(0, 6);
    if (!daftar.length) throw new Error('teks video kosong');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hueza-video-'));
    try {
        // Narasi dulu supaya durasi tiap baris pas dengan suaranya.
        const info = [];
        for (let i = 0; i < daftar.length; i++) {
            let audio = null, durasi = 2.6;
            try {
                const bufSuara = await unduhSuara(daftar[i]);
                audio = path.join(dir, `suara${i}.mp3`);
                fs.writeFileSync(audio, bufSuara);
                durasi = Math.max(1.8, await durasiAudio(audio) + 0.45);
                if (opsi.durasiBaris) durasi = opsi.durasiBaris;
            } catch (e) { console.log('TTS video gagal, pakai diam:', e.message); if (opsi.durasiBaris) durasi = opsi.durasiBaris; }
            info.push({ teks: daftar[i].slice(0, 90), audio, durasi });
        }
        const totalDurasi = info.reduce((s, x) => s + x.durasi, 0);

        let latarFoto = null;
        if (opsi.fotoBuffer) {
            const fotoDasar = await sharp(opsi.fotoBuffer)
                .resize(W, H, { fit: 'cover', position: 'centre' }).png().toBuffer();
            const overlay = Buffer.from(`<svg width="${W}" height="${H}"><defs><linearGradient id="o" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#000" stop-opacity="0.45"/><stop offset="0.5" stop-color="#000" stop-opacity="0.25"/><stop offset="1" stop-color="#000" stop-opacity="0.6"/></linearGradient></defs><rect width="${W}" height="${H}" fill="url(#o)"/></svg>`);
            latarFoto = await sharp(fotoDasar).composite([{ input: overlay }]).png().toBuffer();
        }
        const segmen = [];
        let tGlobal = 0;
        for (let i = 0; i < info.length; i++) {
            const { teks, audio, durasi } = info[i];
            const jumlahFrame = Math.max(2, Math.round(durasi * FPS));
            const pola = path.join(dir, `f${i}_%04d.png`);
            for (let f = 0; f < jumlahFrame; f++) {
                const tBaris = f / FPS;
                const svg = frameSvg(gaya, teks, tBaris, durasi,
                    (tGlobal + tBaris) / totalDurasi, tGlobal + tBaris,
                    { tema: opsi.tema, duet: opsi.duet, penyanyiAktif: i % 2, foto: !!latarFoto, transparan: !!latarFoto });
                const berkasFrame = path.join(dir, `f${i}_${String(f).padStart(4, '0')}.png`);
                if (latarFoto) await sharp(latarFoto).composite([{ input: Buffer.from(svg) }]).png().toFile(berkasFrame);
                else await sharp(Buffer.from(svg)).png().toFile(berkasFrame);
            }
            const seg = path.join(dir, `seg${i}.mp4`);
            const args = ['-y', '-framerate', String(FPS), '-i', pola];
            if (audio) args.push('-i', audio);
            else args.push('-f', 'lavfi', '-i', 'anullsrc=channel_layout=stereo:sample_rate=44100');
            args.push('-t', String(durasi), '-vf', 'format=yuv420p', '-af', 'apad',
                '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20',
                '-c:a', 'aac', '-ar', '44100', '-ac', '2', seg);
            await jalankan(args);
            segmen.push(seg);
            tGlobal += durasi;
        }
        const listFile = path.join(dir, 'list.txt');
        fs.writeFileSync(listFile, segmen.map(f => `file '${f}'`).join('\n'));
        const gabung = path.join(dir, 'gabung.mp4');
        await jalankan(['-y', '-f', 'concat', '-safe', '0', '-i', listFile, '-c', 'copy', gabung]);
        // Musik latar: pad akor lembut hasil sintesis (bebas hak cipta),
        // volume kecil di bawah narasi. Progresi akor per gaya.
        const akorPerGaya = {
            karaoke: '0.12*sin(2*PI*261.63*t)+0.12*sin(2*PI*329.63*t)+0.12*sin(2*PI*392*t)+0.08*sin(2*PI*523.25*t)',
            neon: '0.10*sin(2*PI*220*t)+0.10*sin(2*PI*261.63*t)+0.10*sin(2*PI*329.63*t)+0.06*sin(2*PI*440*t*(1+0.002*sin(2*PI*5*t)))',
            minimalis: '0.10*sin(2*PI*349.23*t)+0.10*sin(2*PI*440*t)+0.08*sin(2*PI*523.25*t)',
            retro: '0.11*sin(2*PI*196*t)+0.11*sin(2*PI*246.94*t)+0.11*sin(2*PI*293.66*t)+0.07*sin(2*PI*392*t)',
            sinematik: '0.11*sin(2*PI*174.61*t)+0.11*sin(2*PI*220*t)+0.09*sin(2*PI*261.63*t)+0.06*sin(2*PI*349.23*t)',
            pop: '0.11*sin(2*PI*293.66*t)+0.11*sin(2*PI*369.99*t)+0.11*sin(2*PI*440*t)+0.07*sin(2*PI*587.33*t)',
            lofi: '0.10*sin(2*PI*233.08*t)+0.10*sin(2*PI*293.66*t)+0.09*sin(2*PI*349.23*t)+0.06*sin(2*PI*466.16*t)',
        };
        const out = path.join(dir, 'out.mp4');
        await jalankan(['-y', '-i', gabung, '-f', 'lavfi', '-i', `aevalsrc='${akorPerGaya[gaya]}':s=44100`,
            '-filter_complex', '[0:a]volume=1.0[narasi];[1:a]volume=0.32,afade=t=in:st=0:d=1[musik];[narasi][musik]amix=inputs=2:duration=first:dropout_transition=0[a]',
            '-map', '0:v', '-map', '[a]', '-c:v', 'copy', '-c:a', 'aac', '-shortest', out]);
        return fs.readFileSync(out);
    } finally {
        fs.rmSync(dir, { recursive: true, force: true });
    }
}
module.exports = { buatVideo, deteksiVideoLirik, normalGaya, GAYA, frameSvg };
