// HuezaAI dev (1 Jan 2027): provider vleee (https://my.vleee.net/v1),
// endpoint OpenAI-compatible milik Hapis. Key dari config.vleeeKey atau
// file vleee-key.txt (write-only lewat panel, terkunci, tidak pernah
// ditampilkan/dicommit). Tanpa key modul menolak cepat dan rantai otak
// lama (NVIDIA -> Groq -> Gemini) jalan persis seperti sebelumnya.
// Posisi rantai: sesudah Groq, sebelum Gemini — belum terukur
// kecepatan/kualitasnya, jadi tidak boleh memperlambat mode biasa.
// Naikkan posisi hanya setelah key terisi dan terukur.
const fs = require('fs');
const path = require('path');
const { bacaStreamSSE, bersihkanJawaban, keyValid } = require('./nvidia.js');

const BASE = 'https://my.vleee.net/v1';
const ENDPOINT = BASE + '/chat/completions';
const ENDPOINT_MODELS = BASE + '/models';

// Pemutus sirkuit sama pola NVIDIA: timeout/429 = jeda bertingkat,
// sukses mereset. Provider lambat tidak boleh menahan jawaban.
let putusSampai = 0;
let gagalBeruntun = 0;
const JEDA_PUTUS = [45 * 1000, 90 * 1000, 180 * 1000];
function jedaBerikut() {
    const jeda = JEDA_PUTUS[Math.min(gagalBeruntun, JEDA_PUTUS.length - 1)];
    gagalBeruntun++;
    putusSampai = Date.now() + jeda;
    return jeda;
}
function statusVleee() {
    return { putusSampai: putusSampai || null, sisaPutusMs: Math.max(0, putusSampai - Date.now()), gagalBeruntun };
}
function resetPutus() { putusSampai = 0; gagalBeruntun = 0; }

let cacheKey = { mtimeMs: -1, nilai: null };
function bacaKeyVleee(config, dir = __dirname) {
    if (config && keyValid(config.vleeeKey)) return config.vleeeKey.trim();
    try {
        const berkas = path.join(dir, 'vleee-key.txt');
        const mtimeMs = fs.statSync(berkas).mtimeMs;
        if (cacheKey.mtimeMs === mtimeMs) return cacheKey.nilai;
        // Key diganti lewat panel: rem lama (mis. key mati) dibuang.
        resetPutus();
        const dariFile = fs.readFileSync(berkas, 'utf8').trim();
        cacheKey = { mtimeMs, nilai: keyValid(dariFile) ? dariFile : null };
        return cacheKey.nilai;
    } catch (_) { cacheKey = { mtimeMs: -1, nilai: null }; }
    return null;
}
function adaKeyVleee(config, dir) { return !!bacaKeyVleee(config, dir); }

// Daftar model dari /models, cache 1 jam. Model pilihan: config.vleeeModel
// bila diisi; selain itu heuristik nama yang dikenal bagus, lalu model
// pertama katalog. Katalog asli baru ketahuan setelah key terisi.
let cacheModel = { sampai: 0, daftar: [], pilihan: null };
const PREFERENSI = [/gpt-5/i, /claude/i, /gemini.*pro/i, /deepseek/i, /qwen.*(max|plus|235|72)/i, /gpt-4/i, /gemini/i, /qwen/i, /llama/i];
function pilihModel(daftar, config) {
    if (config && typeof config.vleeeModel === 'string' && config.vleeeModel.trim()
        && !/^YOUR_/i.test(config.vleeeModel.trim())) return config.vleeeModel.trim();
    for (const pola of PREFERENSI) {
        const cocok = daftar.find((m) => pola.test(m));
        if (cocok) return cocok;
    }
    return daftar[0] || null;
}
async function daftarModelVleee(opsi = {}) {
    const key = opsi.key !== undefined ? (keyValid(opsi.key) ? opsi.key.trim() : null)
        : bacaKeyVleee(opsi.config, opsi.dir);
    if (!key) throw new Error('key vleee belum diisi');
    if (!opsi.fetchImpl && Date.now() < cacheModel.sampai && cacheModel.daftar.length) {
        return { daftar: cacheModel.daftar, pilihan: pilihModel(cacheModel.daftar, opsi.config) };
    }
    const fetchImpl = opsi.fetchImpl || fetch;
    const res = await fetchImpl(ENDPOINT_MODELS, {
        headers: { 'Authorization': 'Bearer ' + key },
        signal: AbortSignal.timeout(opsi.timeoutMs || 10000),
    });
    if (!res.ok) {
        const err = new Error('vleee /models HTTP ' + res.status);
        err.status = res.status;
        throw err;
    }
    const data = await res.json();
    const daftar = (Array.isArray(data && data.data) ? data.data : [])
        .map((m) => m && m.id).filter((id) => typeof id === 'string' && id);
    if (!daftar.length) throw new Error('vleee /models kosong');
    cacheModel = { sampai: Date.now() + 60 * 60 * 1000, daftar, pilihan: null };
    return { daftar, pilihan: pilihModel(daftar, opsi.config) };
}

const PESAN_LANJUTKAN = 'Jawabanmu terpotong karena batas token. Lanjutkan PERSIS dari titik terakhir jawaban di atas, tanpa mengulang dan tanpa kata pembuka, lalu selesaikan dengan ringkas.';

async function mintaModel(key, model, prompt, maxTokens, fetchImpl, timeoutMs, onParsial) {
    const messages = [{ role: 'user', content: prompt }];
    let utuh = '';
    for (let percobaan = 0; percobaan <= 2; percobaan++) {
        const body = {
            model,
            messages,
            max_tokens: percobaan === 0 ? maxTokens : Math.max(maxTokens, 900),
            temperature: 0.8,
        };
        if (onParsial) body.stream = true;
        const res = await fetchImpl(ENDPOINT, {
            method: 'POST',
            headers: { 'Authorization': 'Bearer ' + key, 'Content-Type': 'application/json' },
            body: JSON.stringify(body),
            signal: AbortSignal.timeout(timeoutMs),
        });
        if (!res.ok) {
            const err = new Error('vleee HTTP ' + res.status + ' (' + model + ')');
            err.status = res.status;
            throw err;
        }
        let isi = '';
        let meta = { finishReason: null, sawDone: true };
        if (onParsial && res.body && /text\/event-stream/.test(res.headers.get('content-type') || '')) {
            const dasar = utuh;
            isi = await bacaStreamSSE(res,
                (parsial) => { try { onParsial(dasar + parsial); } catch (_) {} },
                (m) => { meta = m; });
        } else {
            const data = await res.json();
            const pilihan = data && data.choices && data.choices[0];
            isi = pilihan && pilihan.message ? pilihan.message.content || '' : '';
            meta = { finishReason: pilihan ? pilihan.finish_reason : null, sawDone: true };
            if (onParsial && isi) { try { onParsial(utuh + isi); } catch (_) {} }
        }
        utuh += isi;
        const terpotong = meta.finishReason === 'length' || (onParsial && !meta.sawDone && !meta.finishReason);
        if (!terpotong || !utuh.trim()) break;
        if (percobaan === 2) {
            utuh = require('./mengalir.js').rapikanTerpotong(utuh);
            break;
        }
        messages.push({ role: 'assistant', content: utuh });
        messages.push({ role: 'user', content: PESAN_LANJUTKAN });
    }
    const teks = bersihkanJawaban(utuh);
    if (!teks) throw new Error('vleee jawaban kosong (' + model + ')');
    return teks;
}

// Mengembalikan { text, model }. Error rapi tanpa isi key.
async function tanyaVleee(prompt, maxTokens, opsi = {}) {
    const key = opsi.key !== undefined ? (keyValid(opsi.key) ? opsi.key.trim() : null)
        : bacaKeyVleee(opsi.config, opsi.dir);
    if (!key) throw new Error('key vleee belum diisi');
    if (!opsi.abaikanPutus && Date.now() < putusSampai) {
        throw new Error('vleee dilewati sementara (baru saja timeout)');
    }
    const fetchImpl = opsi.fetchImpl || fetch;
    const timeoutMs = opsi.timeoutMs || 10000;
    const onParsial = typeof opsi.onParsial === 'function' ? opsi.onParsial : null;
    try {
        const model = opsi.model || (await daftarModelVleee({ ...opsi, key, fetchImpl })).pilihan;
        if (!model) throw new Error('vleee tidak ada model tersedia');
        const text = await mintaModel(key, model, prompt, maxTokens, fetchImpl, timeoutMs, onParsial);
        gagalBeruntun = 0;
        return { text, model: 'vleee-' + model };
    } catch (e) {
        if (e.name === 'TimeoutError' || e.name === 'AbortError') {
            jedaBerikut();
            throw new Error('vleee timeout ' + Math.round(timeoutMs / 1000) + ' detik');
        }
        if (e.status === 429) jedaBerikut();
        // Key ditolak (401/403, terbukti 1 Jan 2027): jangan buang
        // 1-3 detik di tiap fallback, lewati vleee 30 menit. Key baru
        // dari panel mereset rem ini lewat mtime file.
        if (e.status === 401 || e.status === 403) putusSampai = Date.now() + 30 * 60 * 1000;
        throw e;
    }
}

module.exports = { tanyaVleee, daftarModelVleee, pilihModel, adaKeyVleee, bacaKeyVleee, resetPutus, statusVleee, BASE, ENDPOINT, ENDPOINT_MODELS };
