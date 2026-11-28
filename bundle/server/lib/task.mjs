import path from 'node:path';
import { parseTime, resolveExisting } from './util.mjs';
import { probeMedia } from './draft.mjs';

const STYLE = {
  caption: { size: 6, align: 1, color: [1, 1, 1], border: { color: [0, 0, 0], width: 10 } },
  title: { size: 10, bold: true, align: 1, color: [1, 1, 1], border: { color: [0, 0, 0], width: 12 } },
};

function inferIntent(request = '') {
  const s = String(request);
  if (/去水|口水|停顿|重复|卡词|口误|精简|剪紧凑|保留做法/.test(s)) return 'spoken_video_cut';
  if (/批量切片|切片|分镜切|按.*切/.test(s)) return 'batch_slice';
  if (/多版本|几个版本|版本/.test(s)) return 'multi_version';
  if (/字幕改|错字|字幕纠错|校对字幕/.test(s)) return 'subtitle_correction';
  if (/包装|花字|重点|字幕特效|整体包装/.test(s)) return 'packaging';
  if (/粗剪|按稿|脚本|分镜|成片/.test(s)) return 'rough_cut';
  return 'rough_cut';
}

function readSrt(srtPath, fs) {
  const raw = fs.readFileSync(resolveExisting(srtPath, 'srt'), 'utf8').replace(/^\uFEFF/, '');
  const out = [];
  for (const block of raw.split(/\r?\n\r?\n+/)) {
    const lines = block.trim().split(/\r?\n/);
    const tl = lines.find(l => l.includes('-->'));
    if (!tl) continue;
    const m = tl.match(/(\d{2}):(\d{2}):(\d{2})[.,](\d{1,3})\s*-->\s*(\d{2}):(\d{2}):(\d{2})[.,](\d{1,3})/);
    if (!m) continue;
    const text = lines.filter(l => l !== tl).join(' ').trim();
    if (!text) continue;
    out.push({
      start: ((+m[1] * 3600) + (+m[2] * 60) + +m[3]) + Number(m[4]) / 1000,
      end: ((+m[5] * 3600) + (+m[6] * 60) + +m[7]) + Number(m[8]) / 1000,
      text,
    });
  }
  return out;
}

export async function planTask(input, opts = {}) {
  if (!input || typeof input !== 'object') throw new Error('input must be an object');
  const fs = await import('node:fs');
  const request = String(input.request || input.prompt || '');
  const intent = input.intent && input.intent !== 'auto' ? String(input.intent) : inferIntent(request);
  const sources = (input.sources || input.assets || []).map(a => typeof a === 'string' ? a : a.path).filter(Boolean);
  if (!sources.length) throw new Error('at least one local source path is required');
  const canvas = {
    width: Number(input.canvas?.width || 1920),
    height: Number(input.canvas?.height || 1080),
    fps: Number(input.canvas?.fps || 30),
  };
  const media = [];
  for (const src of sources) media.push(probeMedia(resolveExisting(src, 'source'), opts.ffprobe));

  const videoSegs = [];
  let cursor = 0;
  for (const m of media) {
    const fullDuration = m.duration_us / 1000000;
    let ranges = input.keep_ranges && input.keep_ranges.length
      ? input.keep_ranges
      : [{ start: 0, end: fullDuration }];
    for (const r of ranges) {
      const start = parseTime(r.start ?? r.start_ms ?? 0, 'range.start') / 1000000;
      const end = parseTime(r.end ?? r.end_ms ?? fullDuration, 'range.end') / 1000000;
      if (end <= start) continue;
      videoSegs.push({
        source: m.path, start: String(cursor), duration: String(end - start),
        source_start: String(start), source_duration: String(end - start),
        speed: 1,
      });
      cursor += end - start;
    }
  }
  if (!videoSegs.length) throw new Error('no valid keep ranges produced any video segment');

  const tracks = [{ type: 'video', name: input.main_track_name || '主画面', segments: videoSegs }];
  const notes = [];
  if (!input.keep_ranges?.length) notes.push('未提供剪辑区间：按素材完整时长建立主轨，未执行任何删减（不编造口播判断）。');
  if (intent === 'spoken_video_cut' && !input.keep_ranges?.length) {
    notes.push('口播去水词需要转写证据：请提供 keep_ranges，或先调用 opencut_transcribe 取得时间戳后再提交。');
  }

  let captions = [];
  if (Array.isArray(input.captions)) captions = input.captions;
  else if (input.srt_path) captions = readSrt(input.srt_path, fs);
  if (captions.length) {
    const capSegs = captions.map(c => ({
      text: String(c.text ?? ''),
      start: String(parseTime(c.start ?? 0, 'caption.start') / 1000000),
      duration: String(Math.max(0.2, (parseTime(c.end ?? 0, 'caption.end') - parseTime(c.start ?? 0, 'caption.start')) / 1000000)),
      style: STYLE.caption,
    })).filter(c => c.text.trim());
    tracks.push({ type: 'text', name: input.caption_track_name || '字幕', segments: capSegs });
  }

  if (input.title) {
    tracks.push({ type: 'text', name: '标题', segments: [{ text: String(input.title), start: '0s', duration: String(Math.min(3, cursor)), style: STYLE.title }] });
  }
  if (input.music) {
    const m = probeMedia(resolveExisting(typeof input.music === 'string' ? input.music : input.music.path, 'music'), opts.ffprobe);
    tracks.push({ type: 'audio', name: '配乐', segments: [{ source: m.path, start: '0s', duration: String(cursor), volume: Number(input.music_volume ?? 0.25) }] });
  }

  const nameBase = path.basename(sources[0], path.extname(sources[0])).slice(0, 40);
  const manifest = {
    draft: { name: input.name || (nameBase + '-' + intent), ...canvas },
    tracks,
  };
  return { ok: true, intent, request, manifest, notes, duration_estimate_us: Math.round(cursor * 1000000), source_count: media.length };
}
