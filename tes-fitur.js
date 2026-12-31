// Tes otomatis fitur HuezaAI: node tes-fitur.js
const { cariWeb } = require('./cari-web.js');
const { klasemen } = require('./klasemen.js');
const countdown = require('./countdown.js');
const { namaModernChannel } = require('./percantik.js');
const { deteksiPermintaanLagu } = require('./spotify.js');
(async () => {
    const hasil = [];
    const tes = async (nama, fn) => { try { const r = await fn(); hasil.push((r ? '✅' : '❌') + ' ' + nama); } catch (e) { hasil.push('❌ ' + nama + ': ' + e.message); } };
    await tes('Pencarian berita', async () => (await cariWeb('berita indonesia')).length > 0);
    await tes('Klasemen Liga Inggris', async () => (await klasemen('inggris')).includes('poin'));
    await tes('Kurs USD-IDR', async () => { const d = await (await fetch('https://api.frankfurter.dev/v1/latest?base=USD&symbols=IDR')).json(); return d.rates.IDR > 0; });
    await tes('Jadwal bola ESPN', async () => { const d = await (await fetch('https://site.api.espn.com/apis/site/v2/sports/soccer/eng.1/scoreboard')).json(); return Array.isArray(d.events); });
    const KINI = Date.UTC(2026, 11, 31, 8, 32, 0); // 31 Des 2026 15.32 WIB
    await tes('Countdown tanpa argumen = tahun baru berikutnya', async () => { const r = countdown.parseCountdown('countdown', KINI); return r.valid && r.tahun === 2027 && r.target === countdown.targetTahun(2027); });
    await tes('Countdown 2028 tahun baru', async () => { const r = countdown.parseCountdown('countdown 2028', KINI); return r.valid && r.jenis === 'tahun-baru' && r.target === countdown.targetTahun(2028); });
    await tes('Countdown durasi 10 menit/1 jam/30 detik/2 hari', async () => {
        const cek = (teks, ms) => { const r = countdown.parseCountdown(teks, KINI); return r.valid && r.jenis === 'durasi' && r.target === KINI + ms; };
        return cek('countdown 10 menit', 600000) && cek('countdown 1 jam', 3600000) && cek('countdown 30 detik', 30000) && cek('countdown 2 hari', 172800000) && cek('countdown 1 jam 30 menit', 5400000);
    });
    await tes('Countdown besok jam 7', async () => { const r = countdown.parseCountdown('countdown besok jam 7', KINI); return r.valid && r.target === countdown.targetWib(2027, 0, 1, 7, 0); });
    await tes('Countdown tanggal eksplisit', async () => { const r = countdown.parseCountdown('countdown 17 Agustus 2027 jam 19.00', KINI); return r.valid && r.target === countdown.targetWib(2027, 7, 17, 19, 0); });
    await tes('Countdown input aneh ditolak dengan bantuan', async () => ['countdown ngawur', 'countdown 2026', 'countdown 2101', 'countdown 0 menit', 'countdown 32 Januari 2027', 'countdown besok jam 25'].every(t => { const r = countdown.parseCountdown(t, KINI); return !r.valid && r.pesan.length > 10; }));
    await tes('Countdown puasa/Ramadan 1448 H', async () => { const r = countdown.parseCountdown('countdown puasa', KINI); const r2 = countdown.parseCountdown('countdown ramadan', KINI); return r.valid && r.jenis === 'ramadan' && r.tahunHijriah === 1448 && r.target === countdown.targetWib(2027, 1, 8) && r2.target === r.target && /sidang isbat/.test(r.catatan); });
    await tes('Countdown GIF durasi 10 menit', async () => { const r = countdown.parseCountdown('countdown 10 menit', Date.now()); const g = await countdown.buatGifCountdown(Date.now(), r); return g.subarray(0, 6).toString() === 'GIF89a' && g.length > 100000; });
    await tes('Countdown GIF 2028', async () => { const g = await countdown.buatGifCountdown(Date.now(), 2028); return g.subarray(0, 6).toString() === 'GIF89a' && g.length > 100000; });
    await tes('Percantik: emoji beda per fungsi channel', async () => {
        const contoh = [
            [{ name: 'ngobrol-santai', type: 0 }, '💬'], [{ name: 'pengumuman', type: 0 }, '📢'],
            [{ name: 'aturan-server', type: 0 }, '📜'], [{ name: 'mabar-roblox', type: 0 }, '🎮'],
            [{ name: 'galeri-foto', type: 0 }, '📸'], [{ name: 'bot-command', type: 0 }, '🤖'],
            [{ name: 'musik', type: 2 }, '🎵'], [{ name: 'Lobby', type: 2 }, '🔊'],
            [{ name: 'AFK', type: 2 }, '💤'], [{ name: 'tugas-sekolah', type: 0 }, '📚'],
            [{ name: 'welcome', type: 0 }, '👋'], [{ name: 'level-up', type: 0 }, '🏆'],
            [{ name: '📌・welcome', type: 0 }, '👋'], [{ name: 'INFORMASI', type: 4 }, '📢'],
            [{ name: 'xyz-abc', type: 0, parent: { name: '🎮 Gaming' } }, '🎮'],
        ];
        return contoh.every(([ch, e]) => namaModernChannel(ch).startsWith(e));
    });
    await tes('Search lagu ke Spotify, bukan berita', async () =>
        deteksiPermintaanLagu('search Dahlia - Sadewok') === 'Dahlia Sadewok'
        && deteksiPermintaanLagu('cari lagu Dahlia Sadewok') === 'Dahlia Sadewok'
        && deteksiPermintaanLagu('lagu Ambyar Didi Kempot') === 'Ambyar Didi Kempot');
    await tes('Berita eksplisit bukan permintaan lagu', async () =>
        deteksiPermintaanLagu('berita lagu viral hari ini') === null
        && deteksiPermintaanLagu('berita indonesia hari ini') === null
        && deteksiPermintaanLagu('cari tahu harga emas hari ini') === null);
    console.log(hasil.join('\n'));
})();
