// Kata kunci HuezaAI — file khusus, isinya banyak tapi dipilih biar nggak salah paham.
// Kata yang terlalu umum/ambigu (mis. "main", "gas", "oke") sengaja TIDAK dimasukkan.
const KATEGORI = {
    perintahServer: ['buat channel','bikin channel','hapus channel','ganti nama channel','rename channel','buat kategori','hapus kategori','buat role','bikin role','hapus role','pasang role','kasih role','setup server','bangun server','sesuaikan server','rapikan server','hapus isi server','kunci channel','buka channel','slowmode','purge','bersihkan chat','timeout','mute','unmute','kick','ban','unban','nickname','ganti nama','emoji server','ikon server','icon server','umumkan','pengumuman','broadcast','kirim ke channel','masuk vc','keluar vc','join voice','leave voice'],
    media: ['buatkan gambar','bikin gambar','gambar','lukiskan','lukis','foto','edit foto','hapus background','background transparan','buatkan video','video lirik','lirik lagu','cari lagu','putar lagu','preview lagu','spotify','stiker','jadikan stiker','ngomong pakai suara','suarakan','tts','voice note','pesan suara','screenshot','tangkapan layar','pantau web','monitor web','klik tombol'],
    info: ['berita terbaru','berita hari ini','fakta','cari tahu','cari tau','klasemen','peringkat tim','posisi tim','jadwal pertandingan','hasil pertandingan','skor akhir','kurs dollar','kurs dolar','harga emas','harga bitcoin','cuaca hari ini','prakiraan cuaca','gempa terbaru','profil','profile','levelku','leaderboard','papan peringkat','siapa yang menang','kapan rilis','tanggal rilis'],
    hiburan: ['kuis','tebak-tebakan','tebak lagu','tebak gambar','joke','lelucon','pantun','puisi','cerita pendek','dongeng','acak','random','lempar dadu','lempar koin','pilih salah satu','polling','voting','survei'],
    belajar: ['terjemahkan','translate','artinya apa','bahasa inggrisnya','bahasa jepangnya','jelaskan','apa itu','bagaimana cara','kenapa bisa','hitung','kalkulator','matematika','fisika','kimia','biologi','sejarah','geografi','grammar','vocabulary','resep masakan','cara membuat'],
    pengingat: ['ingatkan aku','ingatkan saya','pengingat','alarm','timer','jadwalkan','nanti jam','besok jam'],
    profilBot: ['ubah bio','ganti bio','bio kamu','bio display','ganti avatar','ubah avatar','foto profil kamu','ganti banner','ubah banner','display name kamu','username kamu'],
};
const SEMUA = Object.values(KATEGORI).flat();
function cocokKataKunci(teks) {
    const t = String(teks || '').toLowerCase();
    return SEMUA.some(k => t.includes(k));
}
function kategoriDari(teks) {
    const t = String(teks || '').toLowerCase();
    for (const [nama, daftar] of Object.entries(KATEGORI)) {
        if (daftar.some(k => t.includes(k))) return nama;
    }
    return null;
}
module.exports = { KATEGORI, SEMUA, cocokKataKunci, kategoriDari };
