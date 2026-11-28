import path from 'node:path';
import { parseTime } from './util.mjs';

export function planStoryboard(input = {}) {
  const script = String(input.script || input.text || '').trim();
  if (!script) throw new Error('script is required');
  const rawShots = Array.isArray(input.shots) && input.shots.length
    ? input.shots
    : script.split(/\n+/).map(s => s.trim()).filter(Boolean).map(text => ({ text }));
  const defaultDuration = Number(input.default_duration_s || 3);
  const sources = Array.isArray(input.sources) ? input.sources : [];
  const shots = [];
  let cursor = 0;
  for (let i = 0; i < rawShots.length; i++) {
    const raw = rawShots[i];
    const text = String(raw.text ?? raw.description ?? '').trim();
    const duration = Number(raw.duration_s ?? raw.duration ?? defaultDuration);
    if (!(duration > 0)) throw new Error('shot ' + i + ' duration must be positive');
    shots.push({
      index: i,
      text,
      start_s: cursor,
      duration_s: duration,
      source: typeof raw.source === 'string' ? raw.source : (sources[i] || null),
      camera_hint: String(raw.camera_hint || ''),
      first_frame_prompt: String(raw.first_frame_prompt || text.slice(0, 60)),
      caption: text,
    });
    cursor += duration;
  }
  const tracks = [];
  const videoSegments = shots.filter(s => s.source).map(s => ({
    source: s.source, start: String(s.start_s), duration: String(s.duration_s), speed: 1,
  }));
  if (videoSegments.length) tracks.push({ type: 'video', name: input.main_track_name || '主画面', segments: videoSegments });
  tracks.push({
    type: 'text', name: input.caption_track_name || '分镜字幕',
    segments: shots.map(s => ({
      text: s.caption, start: String(s.start_s), duration: String(s.duration_s),
      style: { size: 6, align: 1, color: [1, 1, 1], border: { color: [0, 0, 0], width: 10 } },
    })),
  });
  const manifest = {
    draft: {
      name: input.name || ('storyboard-' + String(script).slice(0, 12).replace(/[^\p{L}\p{N}]/gu, '_')),
      width: input.width || 1920, height: input.height || 1080, fps: input.fps || 30,
    },
    tracks,
  };
  return {
    ok: true, shot_count: shots.length, duration_s: cursor, shots, manifest,
    notes: videoSegments.length
      ? ['已按分镜顺序映射到时间线；无 source 的分镜只生成字幕占位。']
      : ['未提供素材；仅产出结构化分镜与字幕轨。要生成画面需本地 AIGC 后端或用户提供素材。'],
  };
}
