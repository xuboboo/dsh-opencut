import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { ensureDir, parseTime, resolveExisting, safeName, findTool } from './util.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));

function renderTextPng(text, file, width, height, size) {
  const txt = file + '.txt';
  fs.writeFileSync(txt, text, 'utf8');
  const ps = path.join(HERE, 'text-win.ps1');
  execFileSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', ps, '-TextFile', txt, '-OutFile', file, '-Width', String(width), '-Height', String(height), '-FontSize', String(size)], { encoding: 'utf8', timeout: 30000 });
  return file;
}

export function renderPreview(manifest, opts = {}) {
  const draft = manifest.draft || {};
  const width = Number(draft.width || 1920);
  const height = Number(draft.height || 1080);
  const fps = Number(draft.fps || 30);
  const outFile = path.resolve(opts.output || path.join(process.cwd(), '.opencut', 'renders', safeName(draft.name || 'preview') + '.mp4'));
  ensureDir(path.dirname(outFile));
  const ffmpeg = opts.ffmpeg || findTool('ffmpeg.exe');
  if (!ffmpeg) throw new Error('ffmpeg is not available; install Jianying or set OPENCUT_FFMPEG');
  const tracks = Array.isArray(manifest.tracks) ? manifest.tracks : [];
  const videos = [];
  const audios = [];
  const texts = [];
  for (const track of tracks) {
    const type = String(track.type || '');
    for (const seg of track.segments || []) {
      const duration = parseTime(seg.duration ?? 0, 'duration') / 1000000;
      if (duration <= 0.05) continue;
      const start = parseTime(seg.start ?? 0, 'start') / 1000000;
      if (type === 'video' || type === 'image') {
        const src = resolveExisting(seg.source, 'source');
        const speed = Number(seg.speed || 1) || 1;
        const ss = parseTime(seg.source_start ?? 0, 'source_start') / 1000000;
        videos.push({ src, start, duration, speed, ss, image: type === 'image' });
      } else if (type === 'audio') {
        const src = resolveExisting(seg.source, 'source');
        const ss = parseTime(seg.source_start ?? 0, 'source_start') / 1000000;
        audios.push({ src, start, duration, ss, volume: Number(seg.volume ?? 1) });
      } else if (type === 'text' && seg.text) {
        texts.push({ text: String(seg.text), start, duration, style: { ...(track.style || {}), ...(seg.style || {}) } });
      }
    }
  }
  if (!videos.length) throw new Error('renderPreview requires at least one video/image segment');
  videos.sort((a, b) => a.start - b.start);
  const tmp = ensureDir(path.join(process.cwd(), '.opencut', 'tmp'));
  const args = ['-y', '-loglevel', 'error'];
  for (const v of videos) {
    if (v.image) args.push('-loop', '1');
    args.push('-ss', String(v.ss), '-t', String(v.duration / v.speed), '-i', v.src);
  }
  for (const a of audios) args.push('-ss', String(a.ss), '-t', String(a.duration), '-i', a.src);
  const pngs = [];
  if (process.platform === 'win32') {
    texts.forEach((t, i) => {
      const file = path.join(tmp, 'caption-' + process.pid + '-' + i + '.png');
      const size = Math.max(20, Math.round((t.style.size || 5) * 10));
      renderTextPng(t.text, file, width, Math.min(height, 200), size);
      pngs.push({ file, ...t });
      args.push('-loop', '1', '-t', String(t.duration), '-i', file);
    });
  }
  const filters = [];
  videos.forEach((v, i) => {
    filters.push('[' + i + ':v]setpts=(PTS-STARTPTS)/' + v.speed + ',scale=' + width + ':' + height + ':force_original_aspect_ratio=decrease,pad=' + width + ':' + height + ':(ow-iw)/2:(oh-ih)/2,setsar=1,fps=' + fps + '[v' + i + ']');
  });
  const n = videos.length;
  let vLabel = n === 1 ? 'v0' : 'vcat';
  if (n > 1) filters.push(videos.map((_, i) => '[v' + i + ']').join('') + 'concat=n=' + n + ':v=1:a=0[vcat]');
  audios.forEach((a, i) => {
    filters.push('[' + (n + i) + ':a]atrim=0:' + a.duration + ',asetpts=PTS-STARTPTS,volume=' + a.volume + '[a' + i + ']');
  });
  const ac = audios.length;
  if (ac > 1) filters.push(audios.map((_, i) => '[a' + i + ']').join('') + 'concat=n=' + ac + ':v=0:a=1[acat]');
  pngs.forEach((p, i) => {
    const inputIndex = n + ac + i;
    const outLabel = 'cap' + i;
    filters.push('[' + vLabel + '][' + inputIndex + ':v]overlay=x=(W-w)/2:y=H-h-60:enable=between(t\\,' + p.start + '\\,' + (p.start + p.duration) + ')[' + outLabel + ']');
    vLabel = outLabel;
  });
  const maps = ['[' + vLabel + ']'];
  if (ac) maps.push('[a' + (ac > 1 ? 'cat' : '0') + ']');
  const mapArgs = [];
  for (const m of maps) mapArgs.push('-map', m);
  args.push('-filter_complex', filters.join(';'), ...mapArgs, '-c:v', opts.codec || 'mpeg4', '-q:v', '5', '-c:a', 'aac', '-shortest', outFile);
  try {
    execFileSync(ffmpeg, args, { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024, timeout: opts.timeoutMs || 600000 });
  } catch (e) {
    throw new Error('render failed: ' + ((e.stderr && String(e.stderr).slice(-2000)) || e.message));
  }
  return { output: outFile, bytes: fs.statSync(outFile).size, segments: videos.length, texts: texts.length, captions_burned: pngs.length };
}
