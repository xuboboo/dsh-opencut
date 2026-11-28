import path from 'node:path';
import { execFileSync } from 'node:child_process';

const FILLER_ONLY = /^(嗯+|额+|呃+|啊+|这个|那个|然后|就是|所以说|其实|可能|大概|怎么说|嗯嗯|呃嗯|那个那个|然后然后)[，,。、！？!?\s]*$/u;
const LEADING_FILLER = /^(?:嗯+|额+|呃+|啊+|这个|那个|然后|就是|所以说|其实)[，,。、\s]*/u;

export function transcribeLocal(file, opts = {}) {
  const asrRoot = opts.asrRoot || path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..', '..', '..', 'asr');
  const script = path.join(asrRoot, 'transcribe.js');
  const engines = opts.engine ? [opts.engine] : ['sherpa', 'whisper'];
  const failures = [];
  for (const engine of engines) {
    try {
      const out = execFileSync(process.execPath, [script, file, '--engine', engine], {
        encoding: 'utf8', maxBuffer: 32 * 1024 * 1024, timeout: opts.timeoutMs || 1800000, cwd: asrRoot,
      });
      const json = JSON.parse(out.trim().split('\n').slice(-1)[0]);
      return {
        duration_ms: Number(json.duration_ms || 0),
        segments: (json.segments || []).map(s => ({
          start_ms: Number(s.start_ms || 0), end_ms: Number(s.end_ms || 0), text: String(s.text || ''),
        })).filter(s => s.text.trim() && s.end_ms > s.start_ms),
        engine,
      };
    } catch (e) { failures.push(engine + ': ' + String(e.stderr || e.message).slice(0, 300)); }
  }
  throw new Error('ASR failed: ' + failures.join(' | '));
}

function normalized(text) {
  return String(text || '').replace(/[，,。、！？!?\s]/g, '');
}

export function planSpokenCleanup(input, opts = {}) {
  const source = String(input.source || '');
  if (!source) throw new Error('source is required');
  const transcript = input.transcript && Array.isArray(input.transcript.segments)
    ? input.transcript
    : transcribeLocal(source, opts);
  const segments = transcript.segments.map(s => ({ ...s }));
  const maxGap = Number(input.max_gap_ms ?? 700);
  const minKeep = Number(input.min_keep_ms ?? 300);
  const pad = Number(input.pad_ms ?? 120);
  const dropFillers = input.drop_fillers !== false;
  const dropRepeats = input.drop_repeats !== false;
  const removals = [];
  const keptFlags = segments.map(() => true);

  segments.forEach((s, i) => {
    const clean = s.text.trim();
    if (dropFillers && FILLER_ONLY.test(clean)) {
      keptFlags[i] = false;
      removals.push({ start_ms: s.start_ms, end_ms: s.end_ms, reason: 'filler', text: clean });
    } else if (dropFillers && LEADING_FILLER.test(clean) && clean.length > 4) {
      const stripped = clean.replace(LEADING_FILLER, '');
      if (stripped.length >= 2) {
        const removedChars = clean.length - stripped.length;
        const proportion = Math.min(1, removedChars / clean.length);
        const delta = Math.round((s.end_ms - s.start_ms) * proportion);
        removals.push({ start_ms: s.start_ms, end_ms: s.start_ms + delta, reason: 'leading_filler', text: clean.slice(0, removedChars) });
        s.start_ms += delta;
        s.text = stripped;
      }
    }
    if (keptFlags[i] && dropRepeats && i > 0 && keptFlags[i - 1]) {
      const a = normalized(segments[i - 1].text);
      const b = normalized(s.text);
      if (a && b && (a === b || a.includes(b) && b.length >= 3 || b.includes(a) && a.length >= 3)) {
        keptFlags[i] = false;
        removals.push({ start_ms: s.start_ms, end_ms: s.end_ms, reason: 'repeat', text: s.text });
      }
    }
  });

  const duration = Number(transcript.duration_ms || (segments.at(-1)?.end_ms || 0));
  for (let i = 1; i < segments.length; i++) {
    const prev = segments[i - 1], cur = segments[i];
    if (!keptFlags[i - 1] || !keptFlags[i]) continue;
    const gap = cur.start_ms - prev.end_ms;
    if (gap > maxGap) {
      removals.push({ start_ms: prev.end_ms, end_ms: cur.start_ms, reason: 'long_silence', text: '' });
    }
  }

  const keepRanges = [];
  for (let i = 0; i < segments.length; i++) {
    if (!keptFlags[i]) continue;
    const s = segments[i];
    if (s.end_ms - s.start_ms < minKeep) continue;
    const start = Math.max(0, s.start_ms - pad);
    const end = Math.min(duration, s.end_ms + pad);
    const last = keepRanges.at(-1);
    if (last && start <= last.end_ms) last.end_ms = Math.max(last.end_ms, end);
    else keepRanges.push({ start_ms: start, end_ms: end });
  }

  const videoSegments = keepRanges.map((r, i) => ({
    source,
    start: String(keepRanges.slice(0, i).reduce((n, x) => n + (x.end_ms - x.start_ms), 0) / 1000),
    duration: String((r.end_ms - r.start_ms) / 1000),
    source_start: String(r.start_ms / 1000),
    source_duration: String((r.end_ms - r.start_ms) / 1000),
    speed: 1,
  }));
  const manifest = {
    draft: { name: input.name || (path.basename(source, path.extname(source)) + '-cleaned'), width: input.width || 1920, height: input.height || 1080, fps: input.fps || 30 },
    tracks: [{ type: 'video', name: input.main_track_name || '主画面', segments: videoSegments }],
  };
  if (input.captions !== false) {
    manifest.tracks.push({
      type: 'text', name: '字幕',
      segments: segments.filter((_, i) => keptFlags[i]).map((s) => {
        const ri = keepRanges.findIndex(r => s.start_ms >= r.start_ms && s.start_ms <= r.end_ms);
        const before = ri < 0 ? 0 : keepRanges.slice(0, ri).reduce((n, r) => n + (r.end_ms - r.start_ms), 0);
        const editedStart = ri < 0 ? s.start_ms : before + Math.max(0, s.start_ms - keepRanges[ri].start_ms);
        return {
          text: s.text,
          start: String(editedStart / 1000),
          duration: String((s.end_ms - s.start_ms) / 1000),
          style: { size: 6, align: 1, color: [1, 1, 1], border: { color: [0, 0, 0], width: 10 } },
        };
      }),
    });
  }
  return {
    ok: true, engine: transcript.engine, duration_ms: duration,
    transcript: segments, removals, keep_ranges: keepRanges,
    removed_ms: removals.reduce((n, r) => n + Math.max(0, r.end_ms - r.start_ms), 0),
    manifest,
    notes: [
      '所有删减均来自真实转写证据（填充词/重复/长停顿），未凭画面猜测。',
      'dry_run 默认开启；请让用户确认删减清单后再发布。',
    ],
  };
}

export function planSmartPackage(input, opts = {}) {
  const source = String(input.source || '');
  if (!source) throw new Error('source is required');
  const transcript = input.transcript && Array.isArray(input.transcript.segments)
    ? input.transcript
    : transcribeLocal(source, opts);
  const segments = transcript.segments.filter(s => s.text.trim());
  const keywords = (input.keywords || []).map(k => String(k));
  const maxHighlights = Number(input.max_highlights || 3);
  const score = (s) => {
    let n = 0;
    if (/[！!？?]/.test(s.text)) n += 3;
    if (keywords.some(k => s.text.includes(k))) n += 5;
    if (normalized(s.text).length >= 8) n += 2;
    if (/重要|关键|记住|一定|首先|其次|最后|结论|推荐/.test(s.text)) n += 3;
    return n;
  };
  const ranked = [...segments].sort((a, b) => score(b) - score(a) || b.end_ms - b.start_ms - (a.end_ms - a.start_ms));
  const highlights = ranked.filter(s => score(s) > 0).slice(0, maxHighlights);
  const highlightIds = new Set(highlights.map(s => s.start_ms + ':' + s.end_ms));
  const offset = Number(input.time_offset_ms || 0);
  const captionSegments = segments.map(s => {
    const emph = highlightIds.has(s.start_ms + ':' + s.end_ms);
    return {
      text: s.text,
      start: String((s.start_ms + offset) / 1000),
      duration: String((s.end_ms - s.start_ms) / 1000),
      style: emph
        ? { size: 9, bold: true, align: 1, color: [1, 0.92, 0.2], border: { color: [0, 0, 0], width: 16 } }
        : { size: 6, align: 1, color: [1, 1, 1], border: { color: [0, 0, 0], width: 10 } },
    };
  });
  const totalMs = Number(transcript.duration_ms || segments.at(-1)?.end_ms || 0);
  const manifest = {
    draft: { name: input.name || (path.basename(source, path.extname(source)) + '-packaged'), width: input.width || 1920, height: input.height || 1080, fps: input.fps || 30 },
    tracks: [
      {
        type: 'video', name: input.main_track_name || '主画面',
        segments: [{ source, start: '0s', duration: String(totalMs / 1000), source_start: '0s', source_duration: String(totalMs / 1000), speed: 1 }],
      },
      { type: 'text', name: '智能字幕', segments: captionSegments },
    ],
  };
  if (input.title) {
    manifest.tracks.push({ type: 'text', name: '标题', segments: [{ text: String(input.title).slice(0, 24), start: '0s', duration: '3s', style: { size: 12, bold: true, align: 1, color: [1, 1, 1], border: { color: [0, 0, 0], width: 16 } } }] });
  }
  if (input.music) {
    manifest.tracks.push({ type: 'audio', name: '配乐', segments: [{ source: String(input.music), start: '0s', duration: String(totalMs / 1000), volume: Number(input.music_volume ?? 0.2) }] });
  }
  return {
    ok: true, engine: transcript.engine, duration_ms: totalMs,
    highlights: highlights.map(s => ({ start_ms: s.start_ms, end_ms: s.end_ms, text: s.text, score: score(s) })),
    manifest,
    notes: ['重点句由转写文本的规则评分选出（关键词/语气/长度），不声称语义理解；用户可调整 keywords 后重跑。'],
  };
}
