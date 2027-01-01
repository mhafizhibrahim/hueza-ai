// HuezaAI dev (31 Des 2026): provider NVIDIA (build.nvidia.com) sebagai otak
// utama HuezaAI. Endpoint OpenAI-compatible, key dari config.nvidiaKey atau
// file nvidia-key.txt (terkunci di panel, tidak pernah ditampilkan/dicommit).
// Tanpa key, modul ini menolak cepat supaya fallback Groq/Gemini jalan
// seperti sebelumnya.
const fs = require('fs');
const path = require('path');

// Model dipilih dari PENGUKURAN latensi prompt asli bot (31 Des 2026):
// GLM-5.3-Flash dan MiniMax-M3.1-Flash menggantung >45 detik bahkan
// untuk prompt kecil, Nemotron Lightning menghabiskan token di reasoning.
// Nemotron 3 Ultra dengan thinking mati menjawab 0,6-1,4 detik dengan
// perilaku pas (kerahasiaan owner, mantra, konteks). Qwen4-35B cadangan
// (2-4 detik). Timeout pendek + pemutus sirkuit: NVIDIA lambat tidak
// boleh menahan jawaban, langsung jatuh ke Groq.
const MODEL_UTAMA = 'nvidia/nemotron-3-ultra-550b-a55b';
const MODEL_CADANGAN = 'qwen/qwen4-35b-a3b';
const ENDPOINT = 'https://integrate.api.nvidia.com/v1/chat/completions';
// Pemutus sirkuit adaptif (1 Jan 2027): timeout pertama jeda 45 detik,
// beruntun naik 90 -> 180 detik; sukses mereset. Balasan yang berhasil
// tapi >6 detik juga dihitung lambat (2x beruntun = jeda 45 detik),
// supaya obrolan tidak terus menunggu model yang sedang berat.
let putusSampai = 0;
let gagalBeruntun = 0;
let lambatBeruntun = 0;
const JEDA_PUTUS = [45 * 1000, 90 * 1000, 180 * 1000];
function jedaBerikut() {
    const jeda = JEDA_PUTUS[Math.min(gagalBeruntun, JEDA_PUTUS.length - 1)];
    gagalBeruntun++;
    putusSampai = Date.now() + jeda;
    return jeda;
}
function statusNvidia() {
    return { putusSampai: putusSampai || null, sisaPutusMs: Math.max(0, putusSampai - Date.now()), gagalBeruntun, lambatBeruntun };
}
// Cache key per mtime: panel bisa mengganti key tanpa restart, tapi
// file tidak dibaca ulang di setiap pesan.
let cacheKey = { mtimeMs: -1, nilai: null };

function keyValid(key) {
    if (!key || typeof key !== 'string') return false;
    const k = key.trim();
    if (k.length < 10 || /\s/.test(k)) return false;
    if (/^YOUR_/i.test(k) || /placeholder/i.test(k)) return false;
    return true;
}

function bacaKeyNvidia(config, dir = __dirname) {
    if (config && keyValid(config.nvidiaKey)) return config.nvidiaKey.trim();
    try {
        const berkas = path.join(dir, 'nvidia-key.txt');
        const mtimeMs = fs.statSync(berkas).mtimeMs;
        if (cacheKey.mtimeMs === mtimeMs) return cacheKey.nilai;
        const dariFile = fs.readFileSync(berkas, 'utf8').trim();
        cacheKey = { mtimeMs, nilai: keyValid(dariFile) ? dariFile : null };
        return cacheKey.nilai;
    } catch (_) { cacheKey = { mtimeMs: -1, nilai: null }; }
    return null;
}

function adaKeyNvidia(config, dir) {
    return !!bacaKeyNvidia(config, dir);
}

function bersihkanJawaban(teks) {
    return String(teks || '')
        .replace(/<think>[\s\S]*?<\/think>/gi, '')
        .trim();
}

// Baca stream SSE OpenAI-compatible: panggil onParsial(teksKumulatif)
// tiap potongan delta masuk. Mengembalikan teks utuh. Baris rusak
// dilewati, bukan menggagalkan jawaban. onSelesai({finishReason,
// sawDone}) dipanggil sekali di akhir supaya pemanggil tahu jawaban
// terpotong batas token (finish_reason=length, kejadian nyata
// 1 Jan 2027: daftar kemampuan berhenti di tengah kalimat) atau
// stream mati tanpa [DONE]. Baris terakhir tanpa newline tetap
// diproses, tidak dibuang.
async function bacaStreamSSE(res, onParsial, onSelesai) {
    const decoder = new TextDecoder();
    let sisa = '';
    let utuh = '';
    let finishReason = null;
    let sawDone = false;
    const prosesBaris = (barisMentah) => {
        const baris = barisMentah.trim();
        if (!baris.startsWith('data:')) return;
        const muatan = baris.slice(5).trim();
        if (!muatan) return;
        if (muatan === '[DONE]') { sawDone = true; return; }
        try {
            const data = JSON.parse(muatan);
            const pilihan = data && data.choices && data.choices[0];
            if (!pilihan) return;
            if (pilihan.finish_reason) finishReason = pilihan.finish_reason;
            const delta = pilihan.delta ? pilihan.delta.content : '';
            if (delta) {
                utuh += delta;
                if (onParsial) { try { onParsial(utuh); } catch (_) {} }
            }
        } catch (_) { /* baris SSE rusak: lewati */ }
    };
    for await (const potongan of res.body) {
        sisa += decoder.decode(potongan, { stream: true });
        let idx;
        while ((idx = sisa.indexOf('\n')) >= 0) {
            prosesBaris(sisa.slice(0, idx));
            sisa = sisa.slice(idx + 1);
        }
    }
    sisa += decoder.decode();
    if (sisa.trim()) prosesBaris(sisa);
    if (onSelesai) { try { onSelesai({ finishReason, sawDone }); } catch (_) {} }
    return utuh;
}

const PESAN_LANJUTKAN = 'Jawabanmu terpotong karena batas token. Lanjutkan PERSIS dari titik terakhir jawaban di atas, tanpa mengulang dan tanpa kata pembuka, lalu selesaikan dengan ringkas.';

async function mintaModel(key, model, prompt, maxTokens, fetchImpl, timeoutMs, onParsial, thinking = false) {
    const messages = [{ role: 'user', content: prompt }];
    let utuh = '';
    // Maksimal 2x lanjutan: jawaban terpotong batas token / stream
    // mati dilanjutkan, bukan ditampilkan berhenti di tengah kalimat.
    for (let percobaan = 0; percobaan <= 2; percobaan++) {
        const body = {
            model,
            messages,
            max_tokens: percobaan === 0 ? maxTokens : Math.max(maxTokens, 900),
            temperature: 0.8,
            // Thinking mati di mode biasa (Hueza Flash): jawaban langsung
            // keluar, tidak habis di penalaran (penyebab lambat/kosong
            // terukur). Mode flagship Hueza Ultra menyalakannya untuk
            // jawaban lebih dalam; terukur tetap menjawab (1 Jan 2027).
            chat_template_kwargs: { enable_thinking: !!thinking, force_nonempty_content: true },
        };
        if (onParsial) body.stream = true;
        const res = await fetchImpl(ENDPOINT, {
            method: 'POST',
            headers: { 'Authorization': 'Bearer ' + key, 'Content-Type': 'application/json' },
            body: JSON.stringify(body),
            signal: AbortSignal.timeout(timeoutMs),
        });
        if (!res.ok) {
            const err = new Error('NVIDIA HTTP ' + res.status + ' (' + model + ')');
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
            console.log('NVIDIA jawaban tetap terpotong setelah lanjutan, ekor dirapikan (' + model + ')');
            utuh = require('./mengalir.js').rapikanTerpotong(utuh);
            break;
        }
        console.log('NVIDIA jawaban terpotong (' + (meta.finishReason || 'stream mati') + '), meminta lanjutan ' + (percobaan + 1) + ' (' + model + ')');
        messages.push({ role: 'assistant', content: utuh });
        messages.push({ role: 'user', content: PESAN_LANJUTKAN });
    }
    const teks = bersihkanJawaban(utuh);
    if (!teks) throw new Error('NVIDIA jawaban kosong (' + model + ')');
    return teks;
}

// Mengembalikan { text, model }. Melempar error rapi (tanpa isi key) bila
// key belum diisi, ditolak, timeout, atau semua model gagal.
async function tanyaNvidia(prompt, maxTokens, opsi = {}) {
    const key = opsi.key !== undefined ? (keyValid(opsi.key) ? opsi.key.trim() : null)
        : bacaKeyNvidia(opsi.config, opsi.dir);
    if (!key) throw new Error('key NVIDIA belum diisi');
    if (!opsi.abaikanPutus && Date.now() < putusSampai) {
        throw new Error('NVIDIA dilewati sementara (baru saja timeout)');
    }
    const fetchImpl = opsi.fetchImpl || fetch;
    const timeoutMs = opsi.timeoutMs || 8000;
    // Streaming token (1 Jan 2027): onParsial menerima teks kumulatif
    // untuk tampilan mengalir. Timeout total tetap sama seperti
    // sebelumnya, jadi jawaban tidak lebih lambat.
    const onParsial = typeof opsi.onParsial === 'function' ? opsi.onParsial : null;
    const thinking = !!opsi.thinking;
    const mulai = Date.now();
    try {
        let text;
        try {
            text = await mintaModel(key, MODEL_UTAMA, prompt, maxTokens, fetchImpl, timeoutMs, onParsial, thinking);
        } catch (e) {
            // 502/503 sesaat terukur sering pulih pada percobaan kedua
            // yang juga cepat; ulangi sekali sebelum menyerah.
            if (![502, 503].includes(e.status)) throw e;
            text = await mintaModel(key, MODEL_UTAMA, prompt, maxTokens, fetchImpl, timeoutMs, onParsial, thinking);
        }
        const durasi = Date.now() - mulai;
        gagalBeruntun = 0;
        if (durasi > 6000 && timeoutMs <= 8000) {
            lambatBeruntun++;
            if (lambatBeruntun >= 2) { lambatBeruntun = 0; jedaBerikut(); }
        } else lambatBeruntun = 0;
        return { text, model: 'nvidia-' + MODEL_UTAMA };
    } catch (e) {
        if (e.name === 'TimeoutError' || e.name === 'AbortError') {
            // Model menggantung: jangan tahan pesan berikutnya juga.
            jedaBerikut();
            throw new Error('NVIDIA timeout ' + Math.round(timeoutMs / 1000) + ' detik');
        }
        if (e.status === 429) { jedaBerikut(); throw e; }
        // Model utama hilang/ditolak katalog: coba cadangan sekali.
        // 401/403/429 tidak dicoba ulang — key/kuota, bukan model.
        if ([400, 404, 410].includes(e.status)) {
            const text = await mintaModel(key, MODEL_CADANGAN, prompt, maxTokens, fetchImpl, timeoutMs, onParsial, thinking);
            return { text, model: 'nvidia-' + MODEL_CADANGAN };
        }
        throw e;
    }
}

function resetPutus() { putusSampai = 0; gagalBeruntun = 0; lambatBeruntun = 0; }

module.exports = { tanyaNvidia, adaKeyNvidia, bacaKeyNvidia, keyValid, bersihkanJawaban, bacaStreamSSE, resetPutus, statusNvidia, MODEL_UTAMA, MODEL_CADANGAN, ENDPOINT };
