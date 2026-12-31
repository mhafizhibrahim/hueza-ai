// HuezaAI dev (31 Des 2026): video MP4 teks + suara narasi per baris,
// durasi tiap baris mengikuti suara TTS-nya supaya teks dan suara pas.
const { execFile } = require('child_process');
const fs = require('fs');
const https = require('https');
const os = require('os');
const path = require('path');
const sharp = require('sharp');
const ffmpegPath = require('ffmpeg-static');

function escapeXml(t) {
    return String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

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
        execFile(ffmpegPath, args, { timeout: 90000 }, err => err ? reject(err) : resolve());
    });
}

async function buatVideo(baris) {
    const daftar = baris.map(b => String(b).trim()).filter(Boolean).slice(0, 6);
    if (!daftar.length) throw new Error('teks video kosong');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hueza-video-'));
    try {
        const segmen = [];
        for (let i = 0; i < daftar.length; i++) {
            const teks = daftar[i].slice(0, 60);
            const svg = `<svg width="1280" height="720"><rect width="1280" height="720" fill="#1a1a2e"/><text x="640" y="375" font-family="DejaVu Sans" font-size="54" font-weight="bold" fill="white" text-anchor="middle">${escapeXml(teks)}</text></svg>`;
            const img = path.join(dir, `frame${i}.png`);
            await sharp(Buffer.from(svg)).png().toFile(img);
            let audio = null, durasi = 2.5;
            try {
                const bufSuara = await unduhSuara(daftar[i]);
                audio = path.join(dir, `suara${i}.mp3`);
                fs.writeFileSync(audio, bufSuara);
                durasi = Math.max(1.5, await durasiAudio(audio) + 0.4);
            } catch (e) { console.log('TTS video gagal, pakai diam:', e.message); }
            const seg = path.join(dir, `seg${i}.mp4`);
            const args = ['-y', '-loop', '1', '-i', img];
            if (audio) args.push('-i', audio);
            else args.push('-f', 'lavfi', '-i', 'anullsrc=channel_layout=stereo:sample_rate=44100');
            args.push('-t', String(durasi), '-vf', 'fps=30,format=yuv420p', '-c:v', 'libx264', '-c:a', 'aac', '-ar', '44100', '-ac', '2', seg);
            await jalankan(args);
            segmen.push(seg);
        }
        const listFile = path.join(dir, 'list.txt');
        fs.writeFileSync(listFile, segmen.map(f => `file '${f}'`).join('\n'));
        const gabung = path.join(dir, 'gabung.mp4');
        await jalankan(['-y', '-f', 'concat', '-safe', '0', '-i', listFile, '-c', 'copy', gabung]);
        // Musik latar: pad akor lembut hasil sintesis (bebas hak cipta),
        // volume kecil di bawah narasi.
        const out = path.join(dir, 'out.mp4');
        const akor = "0.12*sin(2*PI*261.63*t)+0.12*sin(2*PI*329.63*t)+0.12*sin(2*PI*392*t)+0.08*sin(2*PI*523.25*t)";
        await jalankan(['-y', '-i', gabung, '-f', 'lavfi', '-i', `aevalsrc='${akor}':s=44100`,
            '-filter_complex', '[0:a]volume=1.0[narasi];[1:a]volume=0.35,afade=t=in:st=0:d=1[musik];[narasi][musik]amix=inputs=2:duration=first:dropout_transition=0[a]',
            '-map', '0:v', '-map', '[a]', '-c:v', 'copy', '-c:a', 'aac', '-shortest', out]);
        return fs.readFileSync(out);
    } finally {
        fs.rmSync(dir, { recursive: true, force: true });
    }
}
module.exports = { buatVideo };
