// TTS manusiawi HuezaAI via suara neural Microsoft Edge (gratis, tanpa key)
const { MsEdgeTTS, OUTPUT_FORMAT } = require('msedge-tts');
async function buatSuara(teks) {
    const bersih = String(teks).replace(/[*_`#>\[\]]/g, '').slice(0, 600);
    const tts = new MsEdgeTTS();
    await tts.setMetadata('id-ID-ArdiNeural', OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3);
    const { audioStream } = tts.toStream(bersih);
    const chunks = [];
    await new Promise((resolve, reject) => {
        audioStream.on('data', c => chunks.push(c));
        audioStream.on('end', resolve);
        audioStream.on('error', reject);
    });
    return Buffer.concat(chunks);
}
module.exports = { buatSuara };
