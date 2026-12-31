// HuezaAI dev (31 Des 2026): provider NVIDIA (build.nvidia.com) sebagai otak
// utama HuezaAI. Endpoint OpenAI-compatible, key dari config.nvidiaKey atau
// file nvidia-key.txt (terkunci di panel, tidak pernah ditampilkan/dicommit).
// Tanpa key, modul ini menolak cepat supaya fallback Groq/Gemini jalan
// seperti sebelumnya.
const fs = require('fs');
const path = require('path');

// Model dipilih dari katalog live /v1/models (31 Des 2026): GLM-5.3-Flash
// cepat, kuat, dan multibahasa (termasuk Indonesia). Nemotron 3 Ultra
// jadi cadangan di dalam NVIDIA bila model utama hilang dari katalog.
const MODEL_UTAMA = 'z-ai/glm-5.3-flash';
const MODEL_CADANGAN = 'nvidia/nemotron-3-ultra-550b-a55b';
const ENDPOINT = 'https://integrate.api.nvidia.com/v1/chat/completions';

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
        const dariFile = fs.readFileSync(path.join(dir, 'nvidia-key.txt'), 'utf8').trim();
        if (keyValid(dariFile)) return dariFile;
    } catch (_) { /* file belum ada = belum diisi */ }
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

async function mintaModel(key, model, prompt, maxTokens, fetchImpl, timeoutMs) {
    const body = {
        model,
        messages: [{ role: 'user', content: prompt }],
        max_tokens: maxTokens,
        temperature: 0.8,
    };
    // Nemotron adalah model reasoning: matikan thinking supaya jawaban
    // langsung keluar sebagai content, bukan habis di penalaran.
    if (model.startsWith('nvidia/nemotron')) {
        body.chat_template_kwargs = { enable_thinking: false, force_nonempty_content: true };
    }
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
    const data = await res.json();
    const isi = data && data.choices && data.choices[0] && data.choices[0].message
        ? data.choices[0].message.content : '';
    const teks = bersihkanJawaban(isi);
    if (!teks) throw new Error('NVIDIA jawaban kosong (' + model + ')');
    return teks;
}

// Mengembalikan { text, model }. Melempar error rapi (tanpa isi key) bila
// key belum diisi, ditolak, timeout, atau semua model gagal.
async function tanyaNvidia(prompt, maxTokens, opsi = {}) {
    const key = opsi.key !== undefined ? (keyValid(opsi.key) ? opsi.key.trim() : null)
        : bacaKeyNvidia(opsi.config, opsi.dir);
    if (!key) throw new Error('key NVIDIA belum diisi');
    const fetchImpl = opsi.fetchImpl || fetch;
    const timeoutMs = opsi.timeoutMs || 25000;
    try {
        const text = await mintaModel(key, MODEL_UTAMA, prompt, maxTokens, fetchImpl, timeoutMs);
        return { text, model: 'nvidia-' + MODEL_UTAMA };
    } catch (e) {
        // Model utama hilang/ditolak katalog: coba cadangan sekali.
        // 401/403/429 tidak dicoba ulang — key/kuota, bukan model.
        if ([400, 404, 410].includes(e.status)) {
            const text = await mintaModel(key, MODEL_CADANGAN, prompt, maxTokens, fetchImpl, timeoutMs);
            return { text, model: 'nvidia-' + MODEL_CADANGAN };
        }
        throw e;
    }
}

module.exports = { tanyaNvidia, adaKeyNvidia, bacaKeyNvidia, keyValid, bersihkanJawaban, MODEL_UTAMA, MODEL_CADANGAN, ENDPOINT };
