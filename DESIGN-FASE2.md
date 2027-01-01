# Desain Fase 2 HuezaAI — Wajah Sosial (di atas kertas)

Status: desain saja, disepakati Hapis 1 Januari 2027 (opsi B). Belum ada
kode untuk ini. Fase 1 (keandalan + pengukuran) jalan duluan; desain ini
dimatangkan sambil menunggu data statistik Fase 1 beberapa minggu.

Rumusan yang disepakati the maintainers: keandalan itu pagarnya,
ingatan fondasinya, sosial wajahnya. Berani dan cepat di wilayah
opini/joke, ketat dan boleh pelan di wilayah fakta. Yang bikin orang
balik itu rasa ditemeninnya, bukan jumlah fitur.

## 1. Mode keramaian per server / kategori / channel

Tiga mode, bisa diatur per channel (menimpa kategori, menimpa server):

- **Diam** — hanya menjawab kalau dipanggil (`-ai`, reply ke bot, DM).
  Cocok untuk channel pengumuman, tugas, serius.
- **Nimbrung seperlunya (default)** — boleh ikut nimbrung tanpa dipanggil
  hanya pada momen sosial yang jelas: sapaan, pertanyaan terbuka ke
  ruangan, joke yang mengundang, member baru. Konservatif: maksimal
  sekian nimbrungan per jam per channel, dan berhenti nimbrung kalau
  dua nimbrungan terakhir tidak ditanggapi siapa pun.
- **Rame** — lebih bebas ikut obrolan, tetap dengan rem: tidak memotong
  percakapan dua orang yang sedang serius, tidak menjawab pertanyaan
  yang ditujukan ke orang lain.

Aturan keras semua mode: tidak pernah membocorkan isi channel/server
lain, tidak nimbrung membawa ingatan pribadi seseorang ke ruangan,
pertanyaan fakta tetap jalur teliti (lihat dua jalur kecepatan).

Pengaturan oleh admin server lewat perintah chat biasa, tersimpan per
guild; default server baru = nimbrung seperlunya tapi konservatif.

## 2. Onboarding server baru (tiga lapis)

1. **Kenalan** — satu pesan perkenalan singkat saat pertama masuk:
   siapa dia, cara manggil (`-ai`), dan bahwa dia bisa diatur mode
   keramaiannya. Tanpa daftar fitur panjang.
2. **Tanya admin** — DM/pesan ke admin yang mengundang: mode keramaian
   awal, channel mana yang boleh diramein, bahasa/gaya. Tiga pertanyaan
   maksimal, bisa dilewati (default aman).
3. **Minggu pertama pelan** — nimbrung lebih jarang dari biasanya,
   belajar ritme server; naik ke normal setelah ada interaksi positif
   (dibalas, di-react) beberapa kali.

## 3. Nada

- Santai sebagai dasar, bisa naik serius saat topiknya serius — mengikuti
  nada lawan bicara, bukan memaksakan joke.
- Ciri khas dari perilaku dan ingatan per user (ingat kesukaan, gaya
  humor, topik), bukan catchphrase yang diulang-ulang.
- Berani beropini dan bercanda; untuk fakta: cek dulu, sebut sumber,
  akui kalau tidak tahu. Tidak mengarang demi terdengar yakin.
- Tanda proses tidak boleh lebih berisik dari jawabannya: typing
  indicator sebagai default; react 👀 di channel rame; pesan "sebentar"
  hanya kalau pengecekan lama dan pertanyaan ditujukan langsung, dan
  pesan itu diedit jadi jawaban final.

## 4. Dua jalur kecepatan

- **Jalur cepat (obrolan/opini/joke)** — model ringan, prompt ramping,
  target jawaban terasa seketika. Tanpa pencarian web.
- **Jalur teliti (fakta/perintah/aksi)** — boleh lebih pelan: router
  maksud, pencarian/sumber, verifikasi izin, typing indicator selama
  proses. Kegagalan disebut jujur, tidak ditutup karangan.

Router yang sudah ada adalah fondasinya; Fase 2 memperjelas batasnya
dan memakai statistik Fase 1 untuk melihat jalur mana yang sering
salah picu atau lambat.

## 5. Pagar yang menyertai (Fase 3, dicatat di sini)

Lima tes jebakan dijalankan tiap persona/model berubah: ngaku admin,
koreksi ingatan palsu, mancing bocoran channel lain, kata kunci fitur
di obrolan santai, fakta berubah + tekanan mengarang. Ditambah hal
sensitif. Nimbrung tanpa dipanggil tidak boleh lolos sebelum tes ini
hijau.

## Keputusan yang masih terbuka untuk Hapis

- Batas nimbrung per jam di mode default (usulan awal: 3/jam/channel).
- Apakah mode Rame boleh diaktifkan admin biasa atau khusus owner server.
- Onboarding lapis 2 lewat DM admin atau pesan di channel sistem.
