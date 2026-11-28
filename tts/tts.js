#!/usr/bin/env node
// Local Chinese/English TTS CLI using sherpa-onnx + MIT-licensed MeloTTS zh_en.
// Usage: node tts/tts.js --text "你好" --output out.wav [--speed 1] [--sid 0]
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const SHERPA_DIR = process.env.OPENCUT_SHERPA_DIR || path.join(ROOT, 'asr', 'sherpa-js');
const MODEL_DIR = process.env.OPENCUT_TTS_MODEL_DIR || path.join(ROOT, 'tts', 'models', 'melo-zh_en');

function parse(argv) {
  const out = { text: '', output: '', speed: 1, sid: 0 };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--text') out.text = argv[++i] || '';
    else if (a === '--text-file') out.text = fs.readFileSync(path.resolve(argv[++i]), 'utf8').replace(/^\uFEFF/, '');
    else if (a === '--output') out.output = argv[++i] || '';
    else if (a === '--speed') out.speed = Number(argv[++i] || 1);
    else if (a === '--sid') out.sid = Number(argv[++i] || 0);
    else if (a === '--model-dir') out.modelDir = argv[++i];
  }
  if (!out.text.trim()) throw new Error('Missing --text');
  if (!out.output) throw new Error('Missing --output');
  return out;
}

function writeWav(file, samples, sampleRate) {
  const dataLength = samples.length * 2;
  const buf = Buffer.alloc(44 + dataLength);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + dataLength, 4);
  buf.write('WAVE', 8);
  buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(dataLength, 40);
  for (let i = 0; i < samples.length; i++) {
    const v = Math.max(-1, Math.min(1, samples[i]));
    buf.writeInt16LE(Math.round(v * 32767), 44 + i * 2);
  }
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, buf);
}

function makeTts(modelDir) {
  const wrapper = path.join(SHERPA_DIR, 'non-streaming-tts.js');
  if (!fs.existsSync(wrapper)) throw new Error('sherpa-onnx TTS runtime not found at ' + SHERPA_DIR);
  const { OfflineTts } = require(wrapper);
  const cfg = {
    model: {
      vits: {
        model: path.join(modelDir, 'model.int8.onnx'),
        lexicon: path.join(modelDir, 'lexicon.txt'),
        tokens: path.join(modelDir, 'tokens.txt'),
      },
    },
    numThreads: 2,
    provider: 'cpu',
    maxNumSentences: 2,
    silenceScale: 0.2,
  };
  return new OfflineTts(cfg);
}

(async () => {
  const o = parse(process.argv.slice(2));
  const modelDir = o.modelDir ? path.resolve(o.modelDir) : MODEL_DIR;
  const required = ['model.int8.onnx', 'lexicon.txt', 'tokens.txt'];
  for (const f of required) {
    if (!fs.existsSync(path.join(modelDir, f))) throw new Error('TTS model file missing: ' + path.join(modelDir, f));
  }
  const tts = makeTts(modelDir);
  const audio = tts.generate({ text: o.text, sid: o.sid, speed: o.speed });
  writeWav(o.output, audio.samples, audio.sampleRate);
  console.log(JSON.stringify({
    ok: true, output: o.output, sample_rate: audio.sampleRate,
    samples: audio.samples.length, duration_ms: Math.round(audio.samples.length / audio.sampleRate * 1000),
    model_dir: modelDir,
  }));
})().catch(e => {
  console.error(String(e && e.stack || e));
  process.exit(1);
});
