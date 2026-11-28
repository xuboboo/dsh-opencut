#!/usr/bin/env node
// Dependency-free procedural BGM generator. Outputs 16-bit PCM WAV.
// Usage: node bgm/bgm.js --output out.wav --duration 30 --style ambient --bpm 90 --seed 7
const fs = require('node:fs');
const path = require('node:path');

const SR = 22050;
const STYLES = {
  ambient: { chords: [[57, 60, 64], [55, 59, 62], [53, 57, 60], [55, 59, 62]], wave: 'sine', beat: 0.35, arp: 0.05 },
  upbeat: { chords: [[60, 64, 67], [57, 60, 64], [65, 69, 72], [67, 71, 74]], wave: 'tri', beat: 0.9, arp: 0.35 },
  calm: { chords: [[55, 59, 62], [53, 57, 60], [57, 60, 64], [52, 55, 59]], wave: 'sine', beat: 0.25, arp: 0.12 },
  cinematic: { chords: [[50, 53, 57], [55, 58, 62], [53, 57, 60], [48, 52, 55]], wave: 'saw', beat: 0.5, arp: 0.08 },
};

function parse(argv) {
  const o = { output: '', duration: 30, style: 'ambient', bpm: 90, seed: 7 };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--output') o.output = argv[++i];
    else if (a === '--duration') o.duration = Number(argv[++i]);
    else if (a === '--style') o.style = argv[++i];
    else if (a === '--bpm') o.bpm = Number(argv[++i]);
    else if (a === '--seed') o.seed = Number(argv[++i]);
  }
  if (!o.output) throw new Error('Missing --output');
  if (!(o.duration > 0 && o.duration <= 3600)) throw new Error('duration must be 0..3600');
  if (!STYLES[o.style]) throw new Error('Unknown style: ' + o.style);
  return o;
}

function rng(seed) { let s = seed >>> 0 || 1; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
function noteHz(midi) { return 440 * Math.pow(2, (midi - 69) / 12); }
function wave(kind, phase) {
  if (kind === 'tri') return 2 / Math.PI * Math.asin(Math.sin(phase));
  if (kind === 'saw') return 2 * ((phase / (2 * Math.PI)) % 1) - 1;
  return Math.sin(phase);
}
function envelope(t, len) {
  const a = Math.min(1, t / 0.12), r = Math.min(1, (len - t) / 0.4);
  return Math.max(0, Math.min(a, r));
}

function generate(o) {
  const style = STYLES[o.style];
  const n = Math.floor(SR * o.duration);
  const data = new Float32Array(n);
  const rand = rng(o.seed);
  const beatLen = 60 / o.bpm;
  const chordLen = beatLen * 4;
  const total = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    const chordIndex = Math.floor(t / chordLen) % style.chords.length;
    const chord = style.chords[chordIndex];
    const phaseInChord = t % chordLen;
    let v = 0;
    for (const midi of chord) {
      const f = noteHz(midi);
      v += wave(style.wave, 2 * Math.PI * f * t) * 0.16;
      v += Math.sin(2 * Math.PI * f * 2 * t) * 0.03;
    }
    // arpeggio
    const step = Math.floor(t / (beatLen / 2));
    const note = chord[(step + o.seed) % chord.length] + 12;
    const local = (t % (beatLen / 2));
    v += Math.sin(2 * Math.PI * noteHz(note) * t) * Math.exp(-local * 6) * style.arp;
    // soft percussion on beats
    const bt = t % beatLen;
    if (style.beat > 0.3 && bt < 0.06) v += (Math.sin(2 * Math.PI * 90 * bt) * Math.exp(-bt * 60)) * 0.25 * style.beat;
    if (style.beat > 0.3 && Math.abs(bt - beatLen / 2) < 0.03) v += (rand() * 2 - 1) * 0.04 * style.beat;
    // slow breathing pad
    v *= 0.85 + 0.15 * Math.sin(2 * Math.PI * t / 8);
    v *= envelope(phaseInChord, chordLen) * 0.9 + 0.1;
    total[i] = v;
  }
  let peak = 0; for (const v of total) peak = Math.max(peak, Math.abs(v));
  const gain = peak > 0 ? 0.82 / peak : 1;
  for (let i = 0; i < n; i++) data[i] = total[i] * gain;
  return data;
}

function writeWav(file, samples) {
  const len = samples.length * 2;
  const buf = Buffer.alloc(44 + len);
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + len, 4); buf.write('WAVE', 8);
  buf.write('fmt ', 12); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(SR, 24); buf.writeUInt32LE(SR * 2, 28); buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34);
  buf.write('data', 36); buf.writeUInt32LE(len, 40);
  for (let i = 0; i < samples.length; i++) buf.writeInt16LE(Math.round(samples[i] * 32767), 44 + i * 2);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, buf);
}

(async () => {
  const o = parse(process.argv.slice(2));
  const samples = generate(o);
  writeWav(o.output, samples);
  console.log(JSON.stringify({ ok: true, output: o.output, sample_rate: SR, duration_ms: Math.round(samples.length / SR * 1000), style: o.style, bpm: o.bpm, seed: o.seed }));
})().catch(e => { console.error(String(e && e.stack || e)); process.exit(1); });
