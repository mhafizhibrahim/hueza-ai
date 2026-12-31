// Tes otomatis fitur HuezaAI: node tes-fitur.js
const { cariWeb } = require('./cari-web.js');
const { klasemen } = require('./klasemen.js');
(async () => {
    const hasil = [];
    const tes = async (nama, fn) => { try { const r = await fn(); hasil.push((r ? '✅' : '❌') + ' ' + nama); } catch (e) { hasil.push('❌ ' + nama + ': ' + e.message); } };
    await tes('Pencarian berita', async () => (await cariWeb('berita indonesia')).length > 0);
    await tes('Klasemen Liga Inggris', async () => (await klasemen('inggris')).includes('poin'));
    await tes('Kurs USD-IDR', async () => { const d = await (await fetch('https://api.frankfurter.dev/v1/latest?base=USD&symbols=IDR')).json(); return d.rates.IDR > 0; });
    await tes('Jadwal bola ESPN', async () => { const d = await (await fetch('https://site.api.espn.com/apis/site/v2/sports/soccer/eng.1/scoreboard')).json(); return Array.isArray(d.events); });
    console.log(hasil.join('\n'));
})();
