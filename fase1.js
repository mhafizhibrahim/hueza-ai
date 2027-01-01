// Fase 1 (1 Jan 2027): keandalan + pengukuran HuezaAI.
// - Statistik agregat per fitur: jumlah pakai, gagal, bucket latensi.
//   Isi pesan TIDAK pernah disimpan, hanya nama fitur + angka.
// - Anti jawaban dobel: ID pesan yang sudah ditangani disimpan persisten,
//   jadi restart/ganti mesin tidak menjawab pesan yang sama dua kali.
// - Backup berkala profil-user.json + statistik ke folder backup/
//   dengan rotasi, supaya ingatan tidak hilang saat mesin diganti.
const fs = require('fs');
const path = require('path');

function bacaJson(file, bawaan) {
    try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (_) { return bawaan; }
}
function tulisAtomik(file, data) {
    const tmp = file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(data));
    fs.renameSync(tmp, file);
}
function bucket(ms) {
    if (ms < 1000) return '<1d';
    if (ms < 3000) return '1-3d';
    if (ms < 10000) return '3-10d';
    return '>10d';
}

function buatFase1({ dir, profilFile }) {
    const fileStatistik = path.join(dir, 'statistik.json');
    const fileDitangani = path.join(dir, 'pesan-ditangani.json');
    const dirBackup = path.join(dir, 'backup');
    let statistik = bacaJson(fileStatistik, { sejak: new Date().toISOString(), fitur: {} });
    if (!statistik.fitur) statistik = { sejak: new Date().toISOString(), fitur: {} };
    // Format v2: { klaim: [...], selesai: [...] }. Klaim = sedang
    // diproses (ditandai sebelum jalan), selesai = jawaban tuntas.
    // Pesan terklaim-tapi-belum-selesai dari proses sebelumnya berarti
    // terputus restart dan boleh diulang sekali saat startup.
    // Format lama (array polos) dianggap semua selesai, supaya
    // riwayat lama tidak dijawab ulang.
    const mentahDitangani = bacaJson(fileDitangani, []);
    let ditangani = Array.isArray(mentahDitangani)
        ? { klaim: [], selesai: mentahDitangani }
        : { klaim: mentahDitangani.klaim || [], selesai: mentahDitangani.selesai || [] };
    const setKlaim = new Set(ditangani.klaim);
    const setSelesai = new Set(ditangani.selesai);
    function simpanDitangani() {
        ditangani.klaim = [...setKlaim].slice(-1000);
        ditangani.selesai = [...setSelesai].slice(-1000);
        try { tulisAtomik(fileDitangani, ditangani); } catch (e) { console.log('Simpan pesan-ditangani gagal:', e.message); }
    }
    let timerSimpan = null;

    function simpanStatistikNanti() {
        if (timerSimpan) return;
        timerSimpan = setTimeout(() => {
            timerSimpan = null;
            try { tulisAtomik(fileStatistik, statistik); } catch (e) { console.log('Simpan statistik gagal:', e.message); }
        }, 2000);
        if (timerSimpan.unref) timerSimpan.unref();
    }

    function catat(fitur, ok, ms) {
        const nama = String(fitur || 'LAINNYA').slice(0, 40);
        const f = statistik.fitur[nama] || (statistik.fitur[nama] = { pakai: 0, gagal: 0, latensi: {} });
        f.pakai++;
        if (!ok) f.gagal++;
        const b = bucket(ms || 0);
        f.latensi[b] = (f.latensi[b] || 0) + 1;
        simpanStatistikNanti();
    }

    function ringkasan() {
        const baris = Object.entries(statistik.fitur)
            .sort((a, b) => b[1].pakai - a[1].pakai)
            .map(([nama, f]) => {
                const lat = Object.entries(f.latensi).map(([b, n]) => `${b}:${n}`).join(' ');
                return `• **${nama}** — ${f.pakai}x pakai, ${f.gagal} gagal${lat ? ` (${lat})` : ''}`;
            });
        if (!baris.length) return '📊 Belum ada statistik tercatat sejak ' + statistik.sejak.slice(0, 10) + '.';
        return `📊 **Statistik HuezaAI** sejak ${statistik.sejak.slice(0, 10)} (agregat, isi pesan tidak disimpan):\n` + baris.join('\n');
    }

    // Tandai SEBELUM diproses dan simpan sinkron. Selesai ditandai
    // setelah handler tuntas; selisih keduanya = terputus restart.
    function klaimPesan(id) {
        if (!id || String(id).startsWith('web-')) return true;
        if (setSelesai.has(id) || setKlaim.has(id)) return false;
        setKlaim.add(id);
        simpanDitangani();
        return true;
    }
    function tandaiSelesai(id) {
        if (!id || String(id).startsWith('web-')) return;
        setKlaim.delete(id);
        setSelesai.add(id);
        simpanDitangani();
    }
    function lepasKlaim(id) {
        if (setKlaim.delete(id)) simpanDitangani();
    }
    const sudahSelesai = (id) => setSelesai.has(id);
    const terklaimBelumSelesai = (id) => setKlaim.has(id) && !setSelesai.has(id);

    function backupSekali() {
        try { tulisAtomik(fileStatistik, statistik); } catch (_) {}
        try {
            fs.mkdirSync(dirBackup, { recursive: true });
            const cap = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
            const sumber = [
                { dari: profilFile, nama: 'profil-user' },
                { dari: fileStatistik, nama: 'statistik' },
            ];
            for (const s of sumber) {
                if (!s.dari || !fs.existsSync(s.dari)) continue;
                // Validasi JSON dulu: backup file rusak tidak ada gunanya.
                JSON.parse(fs.readFileSync(s.dari, 'utf8'));
                fs.copyFileSync(s.dari, path.join(dirBackup, `${s.nama}-${cap}.json`));
                const lama = fs.readdirSync(dirBackup)
                    .filter(n => n.startsWith(s.nama + '-') && n.endsWith('.json'))
                    .sort();
                while (lama.length > 14) fs.unlinkSync(path.join(dirBackup, lama.shift()));
            }
            console.log('Backup ingatan+statistik selesai:', cap);
        } catch (e) { console.log('Backup gagal:', e.message); }
    }

    function mulaiBackup() {
        backupSekali();
        const t = setInterval(backupSekali, 6 * 60 * 60 * 1000);
        if (t.unref) t.unref();
    }

    return { catat, ringkasan, klaimPesan, tandaiSelesai, lepasKlaim, sudahSelesai, terklaimBelumSelesai, mulaiBackup, backupSekali };
}

module.exports = { buatFase1 };
