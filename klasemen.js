// Klasemen liga dari ESPN (gratis, tanpa key)
const LIGA = { inggris: 'eng.1', spanyol: 'esp.1', italia: 'ita.1', jerman: 'ger.1', prancis: 'fra.1', indonesia: 'idn.1' };
async function klasemen(liga = 'inggris') {
    const kode = LIGA[liga] || 'eng.1';
    const res = await fetch(`https://site.api.espn.com/apis/v2/sports/soccer/${kode}/standings`, { headers: { 'User-Agent': 'Mozilla/5.0' } });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const data = await res.json();
    const entries = data.children[0].standings.entries;
    const baris = entries.map((e, i) => {
        const stat = {};
        for (const s of e.stats) stat[s.name] = s.displayValue;
        return `${i + 1}. ${e.team.displayName} — ${stat.gamesPlayed || 0} main, ${stat.wins || 0}M ${stat.ties || 0}S ${stat.losses || 0}K, ${stat.points || 0} poin`;
    });
    return baris.join('\n');
}
module.exports = { klasemen, LIGA };
