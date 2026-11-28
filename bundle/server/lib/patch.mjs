import fs from 'node:fs';
import path from 'node:path';
import { uid, SEC, readJson, writeJsonAtomic, safeName, parseTime, resolveExisting, findTool } from './util.mjs';
import { probeMedia, makeVideoMaterial, makeAudioMaterial, makeTextMaterial, makeSegment } from './draft.mjs';
import { resolveResource } from './resources.mjs';

const OP_ALIASES = {
  add_clip: 'add_clip', remove_clip: 'remove_clip', update_clip: 'update_clip',
  move_clip: 'move_clip', trim_clip: 'trim_clip', split_clip: 'split_clip',
  add_track: 'add_track', remove_track: 'remove_track', update_track: 'update_track',
  add_effect: 'add_effect', remove_effect: 'remove_effect', update_effect: 'update_effect',
  add_transition: 'add_transition', remove_transition: 'remove_transition',
  set_timeline_property: 'set_timeline_property',
  set_text: 'set_text', set_timing: 'set_timing', set_volume: 'set_volume',
  remove_segment: 'remove_clip', add_text: 'add_text', set_canvas: 'set_canvas',
};

export function patchDraft(draftRoot, name, operations, opts = {}) {
  const dir = path.join(draftRoot, safeName(name));
  const contentFile = path.join(dir, 'draft_content.json');
  if (!fs.existsSync(contentFile)) throw new Error('draft not found: ' + dir);
  let c;
  try { c = readJson(contentFile); }
  catch { throw new Error('draft_content.json is not plaintext JSON; refusing to patch an encrypted draft'); }
  const ops = Array.isArray(operations) ? operations : [];
  const log = [];
  const mimeCache = new Map();

  const getMedia = (p) => {
    const abs = resolveExisting(p, 'source');
    if (!mimeCache.has(abs)) mimeCache.set(abs, probeMedia(abs, opts.ffprobe));
    return mimeCache.get(abs);
  };
  const tracks = () => Array.isArray(c.tracks) ? c.tracks : (c.tracks = []);
  const findTrack = (sel = {}) => {
    if (sel.track_index !== undefined) return tracks()[Number(sel.track_index)];
    if (sel.track_id) return tracks().find(t => t.id === sel.track_id);
    if (sel.track_name) return tracks().find(t => t.name === sel.track_name);
    return tracks()[0];
  };
  const findSeg = (sel = {}) => {
    const t = findTrack(sel);
    if (!t) return null;
    if (sel.segment_index !== undefined) return t.segments?.[Number(sel.segment_index)];
    if (sel.segment_id) return t.segments?.find(s => s.id === sel.segment_id);
    return t.segments?.[0] || null;
  };
  const needTrack = (sel) => { const t = findTrack(sel); if (!t) throw new Error('track not found'); return t; };
  const needSeg = (sel) => { const s = findSeg(sel); if (!s) throw new Error('segment not found'); return s; };
  const materialOf = (seg) => {
    for (const [bucket, list] of Object.entries(c.materials || {})) {
      if (!Array.isArray(list)) continue;
      const m = list.find(x => x.id === seg.material_id);
      if (m) return { bucket, material: m };
    }
    return {};
  };
  const recomputeDuration = () => {
    c.duration = Math.max(0, ...tracks().flatMap(t => (t.segments || []).map(s =>
      (s.target_timerange?.start || 0) + (s.target_timerange?.duration || 0))));
  };

  for (const op of ops) {
    const kind = OP_ALIASES[String(op.op || '')];
    if (!kind) throw new Error('unsupported operation: ' + op.op);

    if (kind === 'set_text') {
      const seg = needSeg(op);
      const mat = materialOf(seg).material;
      if (!mat || mat.type !== 'text') throw new Error('set_text: target is not a text segment');
      const parsed = JSON.parse(mat.content || '{}');
      parsed.text = String(op.text ?? '');
      if (parsed.styles?.[0]) parsed.styles[0].range = [0, parsed.text.length];
      mat.content = JSON.stringify(parsed);
      log.push({ op: kind, segment_id: seg.id, text: parsed.text });
    } else if (kind === 'set_timing' || kind === 'update_clip' || kind === 'trim_clip') {
      const seg = needSeg(op);
      if (op.start !== undefined) seg.target_timerange.start = parseTime(op.start, 'start');
      if (op.duration !== undefined) seg.target_timerange.duration = parseTime(op.duration, 'duration');
      if (op.source_start !== undefined) seg.source_timerange.start = parseTime(op.source_start, 'source_start');
      if (op.source_duration !== undefined) seg.source_timerange.duration = parseTime(op.source_duration, 'source_duration');
      if (op.speed !== undefined) seg.speed = Number(op.speed);
      if (op.volume !== undefined) seg.volume = Number(op.volume);
      log.push({ op: kind, segment_id: seg.id, timing: { ...seg.target_timerange } });
    } else if (kind === 'set_volume') {
      const seg = needSeg(op);
      seg.volume = Number(op.value);
      if (!Number.isFinite(seg.volume)) throw new Error('set_volume: value must be numeric');
      log.push({ op: kind, segment_id: seg.id, volume: seg.volume });
    } else if (kind === 'move_clip') {
      const seg = needSeg(op);
      const oldStart = seg.target_timerange.start;
      const newStart = parseTime(op.start ?? op.target_start ?? 0, 'start');
      seg.target_timerange.start = newStart;
      if (op.ripple) {
        const delta = newStart - oldStart;
        for (const t of tracks()) {
          for (const s of t.segments || []) {
            if (s.id !== seg.id && s.target_timerange.start >= oldStart) s.target_timerange.start += delta;
          }
        }
      }
      log.push({ op: kind, segment_id: seg.id, start_us: newStart, ripple: Boolean(op.ripple) });
    } else if (kind === 'split_clip') {
      const t = needTrack(op);
      const idx = op.segment_index !== undefined ? Number(op.segment_index)
        : t.segments.findIndex(s => s.id === op.segment_id);
      const seg = t.segments[idx];
      if (!seg) throw new Error('split_clip: segment not found');
      const at = parseTime(op.at ?? op.time ?? 0, 'at');
      const first = seg.target_timerange.start;
      if (at <= first || at >= first + seg.target_timerange.duration) throw new Error('split_clip: at must be inside segment');
      const leftDuration = at - first;
      const rightDuration = seg.target_timerange.duration - leftDuration;
      const right = JSON.parse(JSON.stringify(seg));
      right.id = uid();
      seg.target_timerange.duration = leftDuration;
      right.target_timerange = { start: at, duration: rightDuration };
      right.source_timerange = { start: seg.source_timerange.start + Math.round(leftDuration * (seg.speed || 1)), duration: rightDuration * (seg.speed || 1) };
      if (Array.isArray(right.extra_material_refs)) right.extra_material_refs = right.extra_material_refs.map(() => uid());
      right.material_id = seg.material_id;
      t.segments.splice(idx + 1, 0, right);
      log.push({ op: kind, original_id: seg.id, new_id: right.id, at_us: at });
    } else if (kind === 'remove_clip') {
      const t = needTrack(op);
      const idx = op.segment_index !== undefined ? Number(op.segment_index)
        : t.segments.findIndex(s => s.id === op.segment_id);
      if (idx < 0 || idx >= t.segments.length) throw new Error('remove_clip: segment not found');
      if (op.ripple) {
        const removed = t.segments[idx].target_timerange.duration;
        for (const s of t.segments.slice(idx + 1)) s.target_timerange.start -= removed;
      }
      t.segments.splice(idx, 1);
      log.push({ op: kind, index: idx, ripple: Boolean(op.ripple) });
    } else if (kind === 'add_clip') {
      const t = needTrack(op);
      const start = parseTime(op.start ?? 0, 'start');
      const duration = parseTime(op.duration ?? 3, 'duration');
      const type = String(op.track_type || t.type || 'video');
      if (type === 'text') {
        const mat = makeTextMaterial(op.text ?? '', op.style || {});
        c.materials.texts.push(mat);
        t.segments.push(makeSegment(mat.id, start, duration, { clip: op.clip }));
        log.push({ op: kind, text: op.text });
      } else {
        const media = getMedia(op.source);
        const isAudio = type === 'audio';
        const mat = isAudio ? makeAudioMaterial(media) : makeVideoMaterial(media, type);
        c.materials[isAudio ? 'audios' : 'videos'].push(mat);
        const speedId = uid();
        c.materials.speeds.push({ curve_speed: null, id: speedId, mode: 0, speed: 1, type: 'speed' });
        t.segments.push(makeSegment(mat.id, start, duration, {
          source_start: parseTime(op.source_start ?? 0, 'source_start'),
          source_duration: parseTime(op.source_duration ?? duration, 'source_duration'),
          speed: 1, extra_material_refs: [speedId], clip: op.clip,
        }));
        log.push({ op: kind, source: media.path, start_us: start });
      }
    } else if (kind === 'add_text') {
      let t = findTrack(op);
      if (!t || t.type !== 'text') t = tracks().find(x => x.type === 'text');
      if (!t) { t = { id: uid(), type: 'text', name: op.track_name || '字幕', render_index: 900, segments: [] }; tracks().push(t); }
      const mat = makeTextMaterial(op.text ?? '', op.style || {});
      c.materials.texts.push(mat);
      t.segments.push(makeSegment(mat.id, parseTime(op.start ?? 0, 'start'), parseTime(op.duration ?? 3, 'duration'), { clip: op.clip }));
      log.push({ op: kind, text: op.text });
    } else if (kind === 'add_track') {
      const type = String(op.type || 'video');
      if (!['video', 'audio', 'text', 'effect', 'filter', 'sticker'].includes(type)) throw new Error('add_track: unsupported type ' + type);
      const t = { id: uid(), type, name: op.name || type, render_index: Number(op.render_index ?? (tracks().length + 1) * 100), segments: [] };
      tracks().push(t);
      log.push({ op: kind, track_id: t.id, type, name: t.name });
    } else if (kind === 'remove_track') {
      const t = needTrack(op);
      const idx = tracks().indexOf(t);
      if (idx < 0) throw new Error('remove_track: track not found');
      tracks().splice(idx, 1);
      log.push({ op: kind, index: idx });
    } else if (kind === 'update_track') {
      const t = needTrack(op);
      if (op.name !== undefined) t.name = String(op.name);
      if (op.render_index !== undefined) t.render_index = Number(op.render_index);
      if (op.enabled !== undefined) t.enabled = Boolean(op.enabled);
      log.push({ op: kind, track_id: t.id });
    } else if (kind === 'add_effect' || kind === 'add_transition') {
      const category = kind === 'add_transition' ? 'transition' : 'video_effect';
      const resource = op.resource_id ? { resource_id: String(op.resource_id), name: op.name || kind }
        : op.name ? resolveResource(op.name, category) : null;
      if (!resource) throw new Error(kind + ' requires resource_id or a resolvable name');
      const seg = needSeg(op);
      const bucket = kind === 'add_transition' ? c.materials.transitions : c.materials.video_effects;
      const id = uid();
      bucket.push({ id, resource_id: String(resource.resource_id), type: kind === 'add_transition' ? 'transition' : 'effect', name: resource.name });
      seg.extra_material_refs = seg.extra_material_refs || [];
      seg.extra_material_refs.push(id);
      log.push({ op: kind, resource_id: op.resource_id, segment_id: seg.id });
    } else if (kind === 'remove_effect' || kind === 'remove_transition') {
      const seg = needSeg(op);
      const bucket = kind === 'remove_transition' ? c.materials.transitions : c.materials.video_effects;
      const before = new Set((seg.extra_material_refs || []));
      if (op.effect_id) { before.delete(op.effect_id); }
      else if (op.resource_id) {
        const ids = bucket.filter(m => String(m.resource_id) === String(op.resource_id)).map(m => m.id);
        ids.forEach(id => before.delete(id));
      } else { before.clear(); }
      seg.extra_material_refs = [...before];
      log.push({ op: kind, segment_id: seg.id });
    } else if (kind === 'update_effect') {
      const id = op.effect_id;
      const candidates = [...(c.materials.video_effects || []), ...(c.materials.effects || [])];
      const mat = candidates.find(m => m.id === id);
      if (!mat) throw new Error('update_effect: effect not found');
      if (op.resource_id !== undefined) mat.resource_id = String(op.resource_id);
      if (op.params && typeof op.params === 'object') mat.params = { ...(mat.params || {}), ...op.params };
      log.push({ op: kind, effect_id: id });
    } else if (kind === 'set_timeline_property' || kind === 'set_canvas') {
      if (op.width !== undefined && op.height !== undefined) {
        const w = Number(op.width), h = Number(op.height);
        if (!(w > 0 && h > 0)) throw new Error('set_timeline_property: width/height must be positive');
        c.canvas_config = { ...(c.canvas_config || {}), width: w, height: h };
      }
      if (op.fps !== undefined) c.fps = Number(op.fps);
      log.push({ op: kind, canvas: c.canvas_config, fps: c.fps });
    }
  }

  recomputeDuration();
  if (opts.dry_run) return { dry_run: true, operations: log.length, would_change: log };
  writeJsonAtomic(contentFile, c);
  const metaFile = path.join(dir, 'draft_meta_info.json');
  if (fs.existsSync(metaFile)) {
    try {
      const meta = readJson(metaFile);
      meta.tm_duration = c.duration;
      meta.tm_draft_modified = Math.floor(Date.now() / 1000);
      writeJsonAtomic(metaFile, meta);
    } catch { /* metadata is optional */ }
  }
  return { dry_run: false, operations: log.length, applied: log, draft_path: dir, duration_us: c.duration };
}
