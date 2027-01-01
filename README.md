# HuezaAI

Bot Discord AI berbahasa Indonesia (prefix `-ai`) dengan manajemen server, pencarian internet, klasemen bola/F1, kurs, leveling, kuis, anti-spam, dan banyak fitur komunitas.

## Cara menjalankan

1. Install Node.js 18+.
2. `npm install`
3. Salin `config.example.json` menjadi `config.json`:

   ```bash
   cp config.example.json config.json
   ```

4. Isi `config.json`:

   | Field | Isi |
   | --- | --- |
   | `token` | Token bot Discord kamu (Discord Developer Portal → aplikasi kamu → Bot → Reset Token). |
   | `geminiKey` | API key Google Gemini kamu. |
   | `nvidiaKey` | Opsional. API key NVIDIA (build.nvidia.com) untuk otak utama; kosongkan atau biarkan placeholder kalau tidak pakai. Alternatifnya, taruh key di file `nvidia-key.txt`. Tanpa key ini bot memakai Groq/Gemini. |
   | `inferwayKey` | Opsional. API key inferway (https://api.inferway.ai/v1, OpenAI-compatible) untuk otak cadangan sesudah Groq; kosongkan atau biarkan placeholder kalau tidak pakai. Alternatifnya, taruh key di file `inferway-key.txt`. `inferwayModel` opsional untuk memaksa model tertentu; kosong = dipilih otomatis dari katalog `/models` (preferensi model uncensored bila tersedia). |
  | `groqKey` | Opsional. API key Groq untuk otak cadangan; kosongkan atau biarkan placeholder kalau tidak pakai. Alternatifnya, taruh key di file `groq-key.txt`. |
   | `ownerId` | User ID Discord pemilik bot (kamu). Aktifkan Developer Mode di Discord, klik kanan profilmu, lalu Copy User ID. Hanya ID ini yang diakui sebagai owner. |

   Jangan pernah commit `config.json`, `groq-key.txt`, atau `nvidia-key.txt` — semuanya sudah masuk `.gitignore`.
5. `npm start`

## Mode AI

- **Hueza Flash** — mode biasa, cepat.
- **Hueza Ultra** — mode flagship, mikir lebih dalam (lebih lambat, lencana Ultra di jawaban). Pakai dengan awalan `flagship:` atau `pakai flagship`, mis. `-ai flagship: jelaskan ...`. Jatah 25x per user per hari (reset tengah malam WIB) plus rem global harian; jatah habis otomatis turun ke Hueza Flash. Owner bot tidak dibatasi. Ketik `-ai flagship` untuk bantuan dan sisa jatah.
- **Hueza Unc** — mode uncensored, jawaban langsung dari model uncensored Inferway (GLM 5.4 Uncensored, turun ke Qwen4 35B Uncensored bila provider menolak; lencana Unc menyebut model yang menjawab). Hanya bisa dibuka dengan frasa menyalakan: `mode unc nyalakan`, `mode unc aktif`, `mode unc on`, atau `nyalakan mode uncensored`; `unc:` polos tanpa kata menyalakan bukan pemicu. Sekali nyala, mode ini nempel per user per channel/DM sampai dimatikan pakai `mode unc matikan` atau diganti `mode flash`/`flagship:`; model lain tidak mengambil alih diam-diam — Inferway gagal atau jatah habis dijawab jujur sebagai kegagalan mode unc dengan tawaran Hueza Flash. Jatah 25x per user per hari (reset tengah malam WIB) plus rem global harian. Owner bot tidak dibatasi. Aturan rahasia owner, hukum, dan Discord tetap berlaku.

## Catatan

- File data pengguna dan log tidak ikut di repo ini.
- Beberapa fitur butuh izin Administrator dan role bot di posisi atas.
