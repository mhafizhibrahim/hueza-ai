// Data publik BMKG untuk HuezaAI (31 Des 2026), gratis tanpa key:
// - Gempa: data.bmkg.go.id/DataMKG/TEWS (autogempa/gempaterkini/gempadirasakan)
// - Prakiraan cuaca per kelurahan: api.bmkg.go.id/publik/prakiraan-cuaca?adm4=
// - Peringatan dini cuaca: feed RSS/CAP resmi bmkg.go.id/alerts/nowcast
// Kualitas udara (IKU) dan maritim tidak punya JSON publik yang andal
// (IKU terhalang Cloudflare), jadi tidak dipaksakan.
// Embed cuaca lengkap meniru contoh owner (31 Des 2026): kondisi saat ini
// dari BMKG; peluang hujan, prakiraan per jam hari ini, dan prakiraan
// 1 minggu dari Open-Meteo (BMKG hanya ~3 hari, slot 3 jam, tanpa peluang
// hujan), sumber tiap bagian dilabeli jujur di footer. Grafik suhu dibuat
// lokal (SVG -> sharp PNG) dan dilampirkan ke embed.
const { EmbedBuilder } = require('discord.js');
const sharp = require('sharp');
const UA = { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36', 'Accept': 'application/json' };
// UA "Mozilla/5.0" polos ditolak BMKG (403); pakai UA browser lengkap.

// Kota yang dikenal: kode adm4 terverifikasi ke API BMKG 31 Des 2026,
// koordinat untuk hitung jarak gempa.
const KOTA = {
    ponorogo:   { adm4: '35.02.17.1019', lat: -7.8671, lon: 111.4666 },
    surabaya:   { adm4: '35.78.01.1001', lat: -7.2575, lon: 112.7521 },
    malang:     { adm4: '35.73.01.1001', lat: -7.9666, lon: 112.6326 },
    madiun:     { adm4: '35.77.01.1001', lat: -7.6298, lon: 111.5239 },
    kediri:     { adm4: '35.71.01.1001', lat: -7.8166, lon: 112.0118 },
    bandung:    { adm4: '32.73.01.1001', lat: -6.9175, lon: 107.6191 },
    semarang:   { adm4: '33.74.01.1001', lat: -6.9667, lon: 110.4167 },
    yogyakarta: { adm4: '34.71.01.1001', lat: -7.7956, lon: 110.3695 },
    jogja:      { adm4: '34.71.01.1001', lat: -7.7956, lon: 110.3695 },
    jakarta:    { adm4: '31.71.01.1001', lat: -6.2088, lon: 106.8456 },
    tangerang:  { adm4: '36.71.01.1001', lat: -6.1783, lon: 106.6319 },
    medan:      { adm4: '12.71.01.1001', lat: 3.5952, lon: 98.6722 },
    palembang:  { adm4: '16.71.01.1001', lat: -2.9761, lon: 104.7754 },
    batam:      { adm4: '21.71.01.1002', lat: 1.0456, lon: 104.0305 },
    denpasar:   { adm4: '51.71.01.1001', lat: -8.6705, lon: 115.2126 },
    pontianak:  { adm4: '61.71.01.1002', lat: -0.0263, lon: 109.3425 },
    balikpapan: { adm4: '64.71.01.1001', lat: -1.2379, lon: 116.8529 },
    manado:     { adm4: '71.71.01.1001', lat: 1.4748, lon: 124.8421 },
    makassar:   { adm4: '73.71.01.1001', lat: -5.1477, lon: 119.4327 },
};

function kotaDisebut(teks) {
    const t = ' ' + String(teks || '').toLowerCase() + ' ';
    return Object.keys(KOTA).find(k => t.includes(' ' + k + ' ') || t.includes(' ' + k + '?') || t.includes(' ' + k + '.')) || '';
}

// --- Gempa -------------------------------------------------------------
// "info gempa tadi pagi di Ponorogo" -> { lokasi: 'ponorogo' }
function deteksiPermintaanGempa(teks) {
    const t = String(teks || '');
    if (!/\bgempa\b/i.test(t)) return null;
    if (/\b(countdown|hitung mundur)\b/i.test(t)) return null;
    const dikenal = kotaDisebut(t);
    if (dikenal) return { lokasi: dikenal };
    const m = t.match(/\bdi\s+([a-zA-Z]+(?:\s+[a-zA-Z]+)?)\s*[?.!]*$/i);
    let lokasi = '';
    if (m) {
        const buang = /^(tadi|pagi|siang|sore|malam|hari|ini|kemarin|terbaru|terkini|sekarang|dong|ya|kah|mana)$/i;
        lokasi = m[1].trim().split(/\s+/).filter(k => !buang.test(k)).join(' ').toLowerCase();
    }
    return { lokasi };
}

async function ambilJson(url) {
    const res = await fetch(url, { headers: UA });
    if (!res.ok) throw new Error('BMKG HTTP ' + res.status);
    return res.json();
}

async function daftarGempa() {
    const hasil = await Promise.allSettled([
        ambilJson('https://data.bmkg.go.id/DataMKG/TEWS/autogempa.json'),
        ambilJson('https://data.bmkg.go.id/DataMKG/TEWS/gempadirasakan.json'),
        ambilJson('https://data.bmkg.go.id/DataMKG/TEWS/gempaterkini.json'),
    ]);
    const peta = new Map();
    for (const h of hasil) {
        if (h.status !== 'fulfilled') continue;
        const g = h.value && h.value.Infogempa && h.value.Infogempa.gempa;
        for (const satu of (Array.isArray(g) ? g : g ? [g] : [])) {
            const kunci = satu.DateTime || (satu.Tanggal + satu.Jam + satu.Wilayah);
            if (!peta.has(kunci)) peta.set(kunci, satu);
            else Object.assign(peta.get(kunci), satu);
        }
    }
    return [...peta.values()].sort((a, b) => String(b.DateTime).localeCompare(String(a.DateTime)));
}

function cocokLokasi(gempa, lokasi) {
    if (!lokasi) return true;
    const teks = ((gempa.Wilayah || '') + ' ' + (gempa.Dirasakan || '')).toLowerCase();
    return teks.includes(lokasi);
}

// Jarak km dari pusat gempa ke kota yang dikenal, atau null.
function jarakKeKota(gempa, kota) {
    const k = KOTA[kota];
    const c = String(gempa.Coordinates || '').split(',').map(Number);
    if (!k || c.length !== 2 || c.some(isNaN)) return null;
    const rad = d => d * Math.PI / 180;
    const dLat = rad(c[0] - k.lat), dLon = rad(c[1] - k.lon);
    const a = Math.sin(dLat / 2) ** 2 + Math.cos(rad(k.lat)) * Math.cos(rad(c[0])) * Math.sin(dLon / 2) ** 2;
    return Math.round(6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}

// --- Cuaca -------------------------------------------------------------
// "cuaca di Ponorogo", "prakiraan cuaca besok", "hujan nggak di Surabaya"
function deteksiPermintaanCuaca(teks) {
    const t = String(teks || '');
    if (/\b(gempa|peringatan dini|countdown)\b/i.test(t)) return null;
    if (!/\b(cuaca|prakiraan|hujan|panas|mendung)\b/i.test(t)) return null;
    const dikenal = kotaDisebut(t);
    if (dikenal) return { kota: dikenal };
    const m = t.match(/\bdi\s+([a-zA-Z]+(?:\s+[a-zA-Z]+)?)\s*[?.!]*$/i);
    if (m) {
        const buang = /^(hari|ini|besok|sekarang|dong|ya|sini|sana|luar)$/i;
        const kota = m[1].trim().split(/\s+/).filter(k => !buang.test(k)).join(' ').toLowerCase();
        if (kota) return { kota };
    }
    return { kota: 'ponorogo' }; // tanpa kota = kota asal owner
}

async function ambilCuacaBmkg(kota) {
    const k = KOTA[kota];
    if (!k) return null;
    const d = await ambilJson('https://api.bmkg.go.id/publik/prakiraan-cuaca?adm4=' + k.adm4);
    const slot = ((d.data && d.data[0] && d.data[0].cuaca) || []).flat()
        .filter(s => s && s.local_datetime)
        .sort((a, b) => a.local_datetime.localeCompare(b.local_datetime));
    if (!slot.length) throw new Error('prakiraan BMKG kosong');
    const sekarangWib = new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 19).replace('T', ' ');
    const mulai = Math.max(0, slot.findIndex(s => s.local_datetime >= sekarangWib) - 0);
    const awal = mulai === -1 ? 0 : mulai;
    return { lokasi: d.lokasi, slot: slot.slice(awal, awal + 7), semuaSlot: slot.slice(awal) };
}

// Open-Meteo (gratis tanpa key): melengkapi bagian yang tidak diberikan
// BMKG (peluang hujan, per jam tepat 06/12/16/20, prakiraan 1 minggu) dan
// jadi sumber utama untuk kota di luar peta BMKG. Selalu dilabeli jelas.
const KODE_CUACA = { 0: 'Cerah', 1: 'Cerah berawan', 2: 'Berawan', 3: 'Mendung', 45: 'Berkabut', 48: 'Berkabut', 51: 'Gerimis ringan', 53: 'Gerimis', 55: 'Gerimis lebat', 61: 'Hujan ringan', 63: 'Hujan', 65: 'Hujan lebat', 80: 'Hujan lokal ringan', 81: 'Hujan lokal', 82: 'Hujan lokal lebat', 95: 'Hujan petir', 96: 'Hujan petir', 99: 'Hujan petir' };
const SLOT_HARI = [
    { jam: 6, label: 'Pagi', emoji: '🌅' },
    { jam: 12, label: 'Siang', emoji: '☀️' },
    { jam: 16, label: 'Sore', emoji: '🌇' },
    { jam: 20, label: 'Malam', emoji: '🌙' },
];
const ARAH_MATA_ANGIN = ['Utara', 'Timur Laut', 'Timur', 'Tenggara', 'Selatan', 'Barat Daya', 'Barat', 'Barat Laut'];

function olahOpenMeteo(d, nama) {
    const kini = d.current;
    const tanggalHariIni = String(kini.time).slice(0, 10);
    const jamKini = String(kini.time).slice(0, 13);
    const perJam = (d.hourly && d.hourly.time) || [];
    const idxPeluang = perJam.findIndex(t => String(t).slice(0, 13) === jamKini);
    const peluangHujan = idxPeluang >= 0 && d.hourly.precipitation_probability
        ? d.hourly.precipitation_probability[idxPeluang] : null;
    const hariIni = SLOT_HARI.map(s => {
        const kunci = `${tanggalHariIni}T${String(s.jam).padStart(2, '0')}:00`;
        const i = perJam.indexOf(kunci);
        if (i < 0) return null;
        return {
            ...s,
            jamLabel: `${String(s.jam).padStart(2, '0')}:00`,
            suhu: d.hourly.temperature_2m[i],
            deskripsi: KODE_CUACA[d.hourly.weather_code[i]] || 'Tidak diketahui',
        };
    }).filter(Boolean);
    const harian = d.daily || {};
    const mingguan = (harian.time || []).slice(1, 8).map((tgl, i) => {
        const [y, m, dd] = tgl.split('-').map(Number);
        return {
            hari: HARI[new Date(Date.UTC(y, m - 1, dd)).getUTCDay()],
            deskripsi: KODE_CUACA[harian.weather_code[i + 1]] || 'Tidak diketahui',
            min: harian.temperature_2m_min[i + 1],
            maks: harian.temperature_2m_max[i + 1],
        };
    });
    return {
        nama, kini,
        deskripsi: KODE_CUACA[kini.weather_code] || 'Tidak diketahui',
        arahAngin: kini.wind_direction_10m !== undefined && kini.wind_direction_10m !== null
            ? ARAH_MATA_ANGIN[Math.round(kini.wind_direction_10m / 45) % 8] : '',
        peluangHujan, hariIni, mingguan,
    };
}

async function ambilOpenMeteoKoordinat(lat, lon, nama) {
    const d = await ambilJson(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}`
        + '&current=temperature_2m,relative_humidity_2m,weather_code,wind_speed_10m,wind_direction_10m'
        + '&hourly=temperature_2m,weather_code,precipitation_probability'
        + '&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max'
        + '&timezone=auto&forecast_days=8');
    return olahOpenMeteo(d, nama);
}

async function ambilCuacaOpenMeteo(kota) {
    const geo = await ambilJson('https://geocoding-api.open-meteo.com/v1/search?count=1&language=id&name=' + encodeURIComponent(kota));
    const tempat = geo.results && geo.results[0];
    if (!tempat) return null;
    return ambilOpenMeteoKoordinat(tempat.latitude, tempat.longitude,
        tempat.name + (tempat.admin1 ? ', ' + tempat.admin1 : ''));
}

// --- Peringatan dini cuaca ---------------------------------------------
function deteksiPeringatanDini(teks) {
    const t = String(teks || '');
    if (!/\b(peringatan dini|waspada cuaca|cuaca ekstrem|nowcast)\b/i.test(t)) return null;
    return { saring: kotaDisebut(t) };
}

async function ambilPeringatanDini(saring) {
    const res = await fetch('https://www.bmkg.go.id/alerts/nowcast/id/rss.xml', { headers: UA });
    if (!res.ok) throw new Error('BMKG HTTP ' + res.status);
    const xml = await res.text();
    const ambil = (blok, tag) => {
        const m = blok.match(new RegExp('<' + tag + '>([\\s\\S]*?)</' + tag + '>'));
        return m ? m[1].replace(/<!\[CDATA\[|\]\]>/g, '').replace(/<[^>]+>/g, '').trim() : '';
    };
    let items = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].map(m => ({
        judul: ambil(m[1], 'title'),
        link: ambil(m[1], 'link'),
        deskripsi: ambil(m[1], 'description'),
        tanggal: ambil(m[1], 'pubDate'),
    })).filter(x => x.judul);
    if (saring) items = items.filter(x => (x.judul + ' ' + x.deskripsi).toLowerCase().includes(saring));
    return items;
}

// --- Embed cantik ------------------------------------------------------
// Ikon cuaca BMKG berupa SVG yang tidak dirender Discord, jadi dipakai
// emoji per kondisi + warna embed mengikuti kondisi.
function emojiCuaca(deskripsi, jam) {
    const d = String(deskripsi || '').toLowerCase();
    const malam = jam !== undefined && (jam >= 18 || jam < 5);
    if (/petir/.test(d)) return '⛈️';
    if (/hujan lebat|hujan sedang/.test(d)) return '🌧️';
    if (/hujan|gerimis/.test(d)) return '🌦️';
    if (/kabut|asap|udara kabur/.test(d)) return '🌫️';
    if (/mendung/.test(d)) return '🌥️';
    if (/cerah berawan/.test(d)) return malam ? '🌙' : '🌤️';
    if (/berawan/.test(d)) return malam ? '☁️' : '⛅';
    if (/cerah/.test(d)) return malam ? '🌙' : '☀️';
    return '🌡️';
}

function warnaCuaca(deskripsi) {
    const d = String(deskripsi || '').toLowerCase();
    if (/petir/.test(d)) return 0x8e44ad;
    if (/hujan|gerimis/.test(d)) return 0x2471a3;
    if (/kabut|asap|udara kabur/.test(d)) return 0x95a5a6;
    if (/mendung|berawan/.test(d)) return 0x5d8aa8;
    if (/cerah/.test(d)) return 0xf39c12;
    return 0x3498db;
}

const ARAH_ANGIN = { N: 'Utara', NE: 'Timur Laut', E: 'Timur', SE: 'Tenggara', S: 'Selatan', SW: 'Barat Daya', W: 'Barat', NW: 'Barat Laut' };
const BULAN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const HARI = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
const kapital = s => String(s || '').replace(/\b\w/g, c => c.toUpperCase());
const angkaId = n => String(n).replace('.', ',');

function bagianWaktu(localDatetime) {
    const [tgl, jam] = String(localDatetime || '').split(' ');
    const [y, m, d] = (tgl || '').split('-').map(Number);
    const hari = y ? HARI[new Date(Date.UTC(y, m - 1, d)).getUTCDay()] : '';
    return {
        tanggal: tgl, jam: (jam || '').slice(0, 5).replace(':', '.'),
        jamAngka: Number((jam || '0').slice(0, 2)),
        label: y ? `${hari}, ${d} ${BULAN[m - 1]} ${y}` : '',
        labelPendek: y ? `${d} ${BULAN[m - 1]}` : '',
    };
}

function buatEmbedCuaca(bmkg) {
    const kini = bmkg.slot[0];
    const w = bagianWaktu(kini.local_datetime);
    const emoji = emojiCuaca(kini.weather_desc, w.jamAngka);
    const embed = new EmbedBuilder()
        .setAuthor({ name: 'Prakiraan Cuaca BMKG' })
        .setTitle(`${emoji} Cuaca ${bmkg.lokasi.kotkab}, ${bmkg.lokasi.provinsi}`)
        .setDescription(`# ${kini.t}°C\n**${kini.weather_desc}** · ${w.label} pukul ${w.jam} WIB`)
        .setColor(warnaCuaca(kini.weather_desc))
        .addFields(
            { name: '💧 Kelembapan', value: `**${kini.hu}%**`, inline: true },
            { name: '💨 Angin', value: `**${angkaId(kini.ws)} km/jam**\ndari ${ARAH_ANGIN[kini.wd] || kini.wd || '-'}`, inline: true },
            { name: '☁️ Tutupan Awan', value: `**${kini.tcc}%**`, inline: true },
        );
    const berikut = bmkg.slot.slice(1, 7);
    if (berikut.length) {
        embed.addFields({ name: '🕐 Prakiraan Berikutnya', value: '​' });
        for (const s of berikut) {
            const ws = bagianWaktu(s.local_datetime);
            embed.addFields({
                name: `${emojiCuaca(s.weather_desc, ws.jamAngka)} ${ws.jam}${ws.tanggal !== w.tanggal ? ' · ' + ws.labelPendek : ''}`,
                value: `**${s.weather_desc}**\n🌡️ ${s.t}°C · 💧 ${s.hu}%`,
                inline: true,
            });
        }
    }
    return embed
        .setFooter({ text: `Sumber: BMKG • ${bmkg.lokasi.kecamatan}/${bmkg.lokasi.desa}` })
        .setTimestamp();
}

function buatEmbedCuacaOpenMeteo(om) {
    return new EmbedBuilder()
        .setAuthor({ name: 'Prakiraan Cuaca' })
        .setTitle(`${emojiCuaca(om.deskripsi)} Cuaca ${om.nama}`)
        .setDescription(`# ${angkaId(om.kini.temperature_2m)}°C\n**${om.deskripsi}**`)
        .setColor(warnaCuaca(om.deskripsi))
        .addFields(
            { name: '💧 Kelembapan', value: `**${om.kini.relative_humidity_2m}%**`, inline: true },
            { name: '💨 Angin', value: `**${angkaId(om.kini.wind_speed_10m)} km/jam**`, inline: true },
        )
        .setFooter({ text: 'Sumber: Open-Meteo (kota ini di luar peta BMKG bot)' })
        .setTimestamp();
}

// --- Cuaca lengkap gaya contoh owner -----------------------------------
// Kota dikenal: kondisi saat ini dari BMKG + pelengkap Open-Meteo.
// Kota lain: Open-Meteo penuh. Open-Meteo gagal tapi BMKG ada: tampil
// seadanya dari slot BMKG (tanpa peluang hujan/mingguan).
const SINGKATAN_ZONA = { 'Asia/Jakarta': 'WIB', 'Asia/Makassar': 'WITA', 'Asia/Jayapura': 'WIT' };

async function ambilCuacaLengkap(kota) {
    const dikenal = KOTA[kota];
    if (!dikenal) {
        const om = await ambilCuacaOpenMeteo(kota);
        if (!om) return null;
        return {
            nama: om.nama.split(',')[0],
            kini: {
                suhu: om.kini.temperature_2m, deskripsi: om.deskripsi,
                kelembapan: om.kini.relative_humidity_2m, angin: om.kini.wind_speed_10m,
                arah: om.arahAngin, peluangHujan: om.peluangHujan,
                jamLabel: String(om.kini.time).slice(11, 16).replace(':', '.'),
            },
            hariIni: om.hariIni, mingguan: om.mingguan,
            footer: '💡 Data: Open-Meteo • Diperbarui pada',
        };
    }
    const [hasilBmkg, hasilOm] = await Promise.allSettled([
        ambilCuacaBmkg(kota),
        ambilOpenMeteoKoordinat(dikenal.lat, dikenal.lon, kapital(kota)),
    ]);
    const bmkg = hasilBmkg.status === 'fulfilled' ? hasilBmkg.value : null;
    const om = hasilOm.status === 'fulfilled' ? hasilOm.value : null;
    if (!bmkg && !om) throw new Error('BMKG dan Open-Meteo sama-sama tidak terjangkau');
    if (!bmkg) return ambilCuacaLengkapDariOm(om, kota);
    const slot = bmkg.slot[0];
    const w = bagianWaktu(slot.local_datetime);
    const zona = SINGKATAN_ZONA[bmkg.lokasi.timezone] || 'WIB';
    let hariIni = om ? om.hariIni : [];
    if (!hariIni.length) {
        // Cadangan BMKG: slot terdekat ke 06/12/16/20 hari ini, jam apa adanya.
        const tglHariIni = w.tanggal;
        hariIni = SLOT_HARI.map(s => {
            const kandidat = bmkg.semuaSlot.filter(x => x.local_datetime.startsWith(tglHariIni));
            if (!kandidat.length) return null;
            const terdekat = kandidat.reduce((a, b) =>
                Math.abs(bagianWaktu(b.local_datetime).jamAngka - s.jam) < Math.abs(bagianWaktu(a.local_datetime).jamAngka - s.jam) ? b : a);
            const ws = bagianWaktu(terdekat.local_datetime);
            return { ...s, jamLabel: ws.jam.replace('.', ':'), suhu: terdekat.t, deskripsi: terdekat.weather_desc };
        }).filter(Boolean);
    }
    return {
        nama: bmkg.lokasi.kotkab,
        kini: {
            suhu: slot.t, deskripsi: slot.weather_desc, kelembapan: slot.hu,
            angin: slot.ws, arah: ARAH_ANGIN[slot.wd] || slot.wd || '',
            peluangHujan: om ? om.peluangHujan : null,
            jamLabel: `${w.jam} ${zona}`,
        },
        hariIni,
        mingguan: om ? om.mingguan : [],
        footer: om
            ? '💡 Data: BMKG (kondisi saat ini) • Open-Meteo (peluang hujan, per jam & mingguan) • Diperbarui pada'
            : '💡 Data: BMKG • Diperbarui pada',
    };
}

function ambilCuacaLengkapDariOm(om, kota) {
    return {
        nama: kapital(kota),
        kini: {
            suhu: om.kini.temperature_2m, deskripsi: om.deskripsi,
            kelembapan: om.kini.relative_humidity_2m, angin: om.kini.wind_speed_10m,
            arah: om.arahAngin, peluangHujan: om.peluangHujan,
            jamLabel: String(om.kini.time).slice(11, 16).replace(':', '.'),
        },
        hariIni: om.hariIni, mingguan: om.mingguan,
        footer: '💡 Data: Open-Meteo (BMKG lagi tidak terjangkau) • Diperbarui pada',
    };
}

const escXml = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// Grafik suhu hari ini (titik Pagi/Siang/Sore/Malam) dibuat lokal:
// SVG garis kuning + area, dirender sharp jadi PNG untuk dilampirkan.
async function buatGrafikSuhu(nama, hariIni) {
    const titik = hariIni.filter(s => typeof s.suhu === 'number');
    if (titik.length < 2) return null;
    const W = 800, H = 360, kiri = 96, kanan = 96, atas = 64, bawah = 56;
    const suhu = titik.map(s => s.suhu);
    let min = Math.floor(Math.min(...suhu) - 1), maks = Math.ceil(Math.max(...suhu) + 1);
    if (maks - min < 4) { min -= 1; maks += 1; }
    const x = i => kiri + i * (W - kiri - kanan) / (titik.length - 1);
    const y = v => atas + (maks - v) / (maks - min) * (H - atas - bawah);
    const garis = titik.map((s, i) => `${x(i).toFixed(1)},${y(s.suhu).toFixed(1)}`).join(' ');
    const area = `${kiri},${H - bawah} ${garis} ${x(titik.length - 1).toFixed(1)},${H - bawah}`;
    let grid = '';
    for (let v = min; v <= maks; v += Math.max(1, Math.round((maks - min) / 4))) {
        grid += `<line x1="${kiri}" y1="${y(v)}" x2="${W - kanan}" y2="${y(v)}" stroke="#4a4d55" stroke-width="1"/>`
            + `<text x="${kiri - 10}" y="${y(v) + 5}" fill="#b5bac1" font-size="17" text-anchor="end">${v}.0</text>`;
    }
    const label = titik.map((s, i) =>
        `<circle cx="${x(i)}" cy="${y(s.suhu)}" r="6" fill="#f1c40f"/>`
        + `<text x="${x(i)}" y="${y(s.suhu) - 16}" fill="#ffffff" font-size="19" font-weight="bold" text-anchor="middle">${angkaId(s.suhu)}°</text>`
        + `<text x="${x(i)}" y="${H - bawah + 34}" fill="#dbdee1" font-size="18" text-anchor="middle">${s.label} (${s.jamLabel})</text>`
    ).join('');
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">`
        + `<rect width="${W}" height="${H}" fill="#2b2d31"/>`
        + `<text x="${W / 2}" y="38" fill="#ffffff" font-size="24" font-weight="bold" text-anchor="middle">Grafik Suhu ${escXml(nama)}</text>`
        + grid
        + `<polygon points="${area}" fill="#f1c40f" fill-opacity="0.28"/>`
        + `<polyline points="${garis}" fill="none" stroke="#f1c40f" stroke-width="4" stroke-linejoin="round"/>`
        + label + `</svg>`;
    return sharp(Buffer.from(svg)).png().toBuffer();
}

async function buatEmbedCuacaLengkap(data) {
    const { kini } = data;
    const jamAngka = Number(String(kini.jamLabel).slice(0, 2));
    const emoji = emojiCuaca(kini.deskripsi, isNaN(jamAngka) ? undefined : jamAngka);
    const baris = [
        `# ${emoji} ${angkaId(kini.suhu)}°C`,
        `**Kondisi Saat Ini:** ${kini.deskripsi}`,
        `💧 Kelembapan: ${kini.kelembapan}% • 💨 Angin: ${angkaId(kini.angin)} km/jam${kini.arah ? ' dari ' + kini.arah : ''}`,
    ];
    if (kini.peluangHujan !== null && kini.peluangHujan !== undefined) {
        baris.push(`☔ Peluang hujan jam ini: **${kini.peluangHujan}%**`);
    }
    baris.push(`🕐 *Data kondisi pukul ${kini.jamLabel}*`);
    const embed = new EmbedBuilder()
        .setTitle(`${emoji} Cuaca ${data.nama}`)
        .setDescription(baris.join('\n'))
        .setColor(warnaCuaca(kini.deskripsi));
    if (data.hariIni.length) {
        embed.addFields({
            name: '📅 Prakiraan Hari Ini (Per Jam)',
            value: data.hariIni.map(s =>
                `${s.emoji} **${s.label} (${s.jamLabel}):** ${emojiCuaca(s.deskripsi, s.jam)} ${s.deskripsi} (${angkaId(s.suhu)}°C)`
            ).join('\n'),
        });
    }
    if (data.mingguan.length) {
        embed.addFields({
            name: '📅 Prakiraan 1 Minggu Kedepan',
            value: data.mingguan.map(h =>
                `• ${h.hari}: ${emojiCuaca(h.deskripsi, 12)} ${h.deskripsi} (${angkaId(h.min)}° - ${angkaId(h.maks)}°C)`
            ).join('\n'),
        });
    }
    const grafik = await buatGrafikSuhu(data.nama, data.hariIni).catch(e => {
        console.log('Grafik suhu gagal:', e.message); return null;
    });
    const files = [];
    if (grafik) {
        embed.setImage('attachment://grafik-suhu.png');
        files.push({ attachment: grafik, name: 'grafik-suhu.png' });
    }
    embed.setFooter({ text: data.footer }).setTimestamp();
    return { embed, files };
}

function titikMagnitudo(m) {
    const n = Number(m) || 0;
    return n >= 6 ? '🔴' : n >= 5 ? '🟠' : n >= 4 ? '🟡' : '🟢';
}

function buatEmbedGempa(tampil, lokasi, adaCocok) {
    const maks = Math.max(...tampil.map(g => Number(g.Magnitude) || 0));
    const embed = new EmbedBuilder()
        .setAuthor({ name: 'Info Gempa BMKG' })
        .setTitle('🌍 Info Gempa' + (lokasi ? ' — ' + kapital(lokasi) : ' Terbaru'))
        .setURL('https://www.bmkg.go.id/gempabumi')
        .setColor(maks >= 6 ? 0xc0392b : maks >= 5 ? 0xe67e22 : 0xf1c40f);
    if (lokasi && !adaCocok) {
        embed.setDescription(`Tidak ada catatan gempa untuk **${kapital(lokasi)}** di daftar terbaru BMKG. Ini gempa terbaru yang tercatat:`);
    }
    for (const g of tampil) {
        const jarak = lokasi ? jarakKeKota(g, lokasi) : null;
        const baris = [
            `📍 ${g.Wilayah}`,
            `⬇️ Kedalaman **${g.Kedalaman}**` + (jarak !== null ? ` · 📏 ±${jarak} km dari ${kapital(lokasi)}` : ''),
        ];
        if (g.Potensi) baris.push(`🌊 ${g.Potensi}`);
        if (g.Dirasakan) baris.push(`🏠 Dirasakan: ${g.Dirasakan.length > 300 ? g.Dirasakan.slice(0, 300) + '…' : g.Dirasakan}`);
        embed.addFields({
            name: `${titikMagnitudo(g.Magnitude)} M ${angkaId(g.Magnitude)} — ${g.Tanggal}, ${String(g.Jam || '').replace(/:/g, '.')}`,
            value: baris.join('\n').slice(0, 1024),
        });
    }
    if (tampil[0] && tampil[0].Shakemap) {
        embed.setImage('https://data.bmkg.go.id/DataMKG/TEWS/' + tampil[0].Shakemap);
    }
    return embed.setFooter({ text: 'Sumber: BMKG (data terbuka)' }).setTimestamp();
}

function buatEmbedPeringatan(items, saring) {
    const embed = new EmbedBuilder()
        .setAuthor({ name: 'Peringatan Dini Cuaca BMKG' })
        .setTitle('⚠️ Peringatan Dini Cuaca' + (saring ? ' — ' + kapital(saring) : ''))
        .setColor(items.some(x => /petir|lebat|ekstrem/i.test(x.judul)) ? 0xe67e22 : 0xf1c40f);
    for (const x of items.slice(0, 4)) {
        embed.addFields({
            name: `⚠️ ${x.judul}`.slice(0, 256),
            value: `${x.deskripsi.slice(0, 380)}${x.deskripsi.length > 380 ? '…' : ''}\n[Detail di BMKG](${x.link})`.slice(0, 1024),
        });
    }
    return embed.setFooter({ text: 'Sumber: BMKG (peringatan dini cuaca)' }).setTimestamp();
}

module.exports = {
    KOTA, deteksiPermintaanGempa, daftarGempa, cocokLokasi, jarakKeKota,
    deteksiPermintaanCuaca, ambilCuacaBmkg, ambilCuacaOpenMeteo,
    ambilCuacaLengkap, buatGrafikSuhu, buatEmbedCuacaLengkap,
    deteksiPeringatanDini, ambilPeringatanDini,
    emojiCuaca, warnaCuaca, buatEmbedCuaca, buatEmbedCuacaOpenMeteo,
    buatEmbedGempa, buatEmbedPeringatan,
};
