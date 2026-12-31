// HuezaAI dev (31 Des 2026): screenshot tampilan web + klik elemen, pakai
// Chrome headless di komputer Muse. Profil selalu baru tanpa login, hanya
// URL publik. Satu browser dalam satu waktu supaya memori tidak jebol.
const fs = require('fs');
const path = require('path');
const puppeteer = require('puppeteer-core');
const { urlAman } = require('./pantau-web.js');

function cariChrome() {
    const dasar = path.join(__dirname, '..', 'browser', 'chrome-headless-shell');
    try {
        for (const versi of fs.readdirSync(dasar)) {
            const kandidat = path.join(dasar, versi, 'chrome-headless-shell-linux64', 'chrome-headless-shell');
            if (fs.existsSync(kandidat)) return kandidat;
        }
    } catch {}
    return null;
}

let antrean = Promise.resolve();

async function jalankan(rawUrl, klikTeks) {
    const url = await urlAman(rawUrl);
    const executablePath = cariChrome();
    if (!executablePath) throw new Error('browser headless belum terpasang');
    // Chrome tidak bisa CONNECT langsung ke proxy keluar Muse (IPv6),
    // jadi buat relay lokal sebentar: Chrome -> 127.0.0.1 -> proxy keluar.
    const net = require('net');
    const relay = net.createServer((client) => {
        client.once('data', (buf) => {
            const upstream = net.connect(3128, 'hatch-egress-proxy', () => {
                upstream.write(buf);
                client.pipe(upstream);
                upstream.pipe(client);
            });
            upstream.on('error', () => client.destroy());
            client.on('error', () => upstream.destroy());
        });
    });
    await new Promise((resolve, reject) => { relay.once('error', reject); relay.listen(0, '127.0.0.1', resolve); });
    const proxyArg = '--proxy-server=http://127.0.0.1:' + relay.address().port;
    let browser;
    try {
        browser = await puppeteer.launch({
        executablePath,
        headless: true,
        args: [
            '--no-sandbox',
            '--disable-dev-shm-usage',
            '--disable-gpu',
            proxyArg,
            '--ignore-certificate-errors',
            '--window-size=1280,800'
        ]
    });
    try {
        const page = await browser.newPage();
        await page.setViewport({ width: 1280, height: 800 });
        await page.setUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 HuezaAI-Screenshot');
        await page.goto(url, { waitUntil: 'networkidle2', timeout: 30000 }).catch(async (e) => {
            if (!/timeout/i.test(e.message)) throw e;
        });
        let klikBerhasil = null;
        if (klikTeks) {
            const target = klikTeks.trim();
            const selectorLike = /^[.#\[]/.test(target) || target.includes('>');
            if (selectorLike) {
                const el = await page.$(target).catch(() => null);
                if (!el) throw new Error('elemen "' + target + '" tidak ditemukan');
                await el.click();
                klikBerhasil = target;
            } else {
                const ketemu = await page.evaluate((teks) => {
                    const kandidat = [...document.querySelectorAll('a, button, [role="button"], input[type="submit"], input[type="button"]')];
                    const cocok = kandidat.find(el => (el.innerText || el.value || '').trim().toLowerCase() === teks.toLowerCase())
                        || kandidat.find(el => (el.innerText || el.value || '').trim().toLowerCase().includes(teks.toLowerCase()));
                    if (!cocok) return null;
                    cocok.scrollIntoView({ block: 'center' });
                    const label = (cocok.innerText || cocok.value || '').trim().slice(0, 80);
                    cocok.click();
                    return label;
                }, target);
                if (!ketemu) throw new Error('tombol/link bertuliskan "' + target + '" tidak ditemukan');
                klikBerhasil = ketemu;
            }
            await Promise.race([
                page.waitForNavigation({ waitUntil: 'networkidle2', timeout: 8000 }).catch(() => null),
                new Promise(r => setTimeout(r, 3000))
            ]);
        }
        await urlAman(page.url());
        const buffer = Buffer.from(await page.screenshot({ type: 'png' }));
        return { buffer, judul: await page.title().catch(() => ''), urlAkhir: page.url(), klikBerhasil };
    } finally {
        await browser.close().catch(() => {});
    }
    } finally {
        relay.close();
    }
}

function screenshotWeb(rawUrl, klikTeks) {
    const tugas = antrean.then(() => jalankan(rawUrl, klikTeks));
    antrean = tugas.catch(() => {});
    return tugas;
}

module.exports = { screenshotWeb };
