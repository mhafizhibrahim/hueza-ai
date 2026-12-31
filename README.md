# HuezaAI

Bot Discord AI berbahasa Indonesia (prefix `-ai`) dengan manajemen server, pencarian internet, klasemen bola/F1, kurs, leveling, kuis, anti-spam, dan banyak fitur komunitas.

## Cara menjalankan

1. Install Node.js 18+.
2. `npm install`
3. Salin `config.example.json` menjadi `config.json`, isi token bot Discord dan API key Gemini kamu. Jangan pernah commit `config.json`.
4. Opsional: buat `groq-key.txt` berisi API key Groq untuk otak utama.
5. Ganti `OWNER_ID_DISINI` di kode dengan user ID Discord owner bot.
6. `npm start`

## Catatan

- File data pengguna dan log tidak ikut di repo ini.
- Beberapa fitur butuh izin Administrator dan role bot di posisi atas.
