import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { uid, SEC, readJson, writeJsonAtomic, ensureDir, resolveExisting, safeName, parseTime, findTool } from './util.mjs';
import { resolveResource } from './resources.mjs';

const TEMPLATE = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..', 'templates');

function templateDir() {
  // Windows import.meta.url pathname starts with /D:/...
  const here = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));
  return path.resolve(here, '..', 'templates');
}

export function loadContentTemplate() {
  return readJson(path.join(templateDir(), 'draft_content.template.json'));
}

export function loadMetaTemplate() {
  return readJson(path.join(templateDir(), 'draft_meta_info.template.json'));
}

export function probeMedia(file, ffprobe) {
  const target = resolveExisting(file, 'media source');
  const exe = ffprobe || findTool('ffprobe.exe');
  if (!exe) throw new Error('ffprobe is not available; install Jianying or set OPENCUT_FFPROBE');
  let out;
  try {
    out = execFileSync(exe, ['-v', 'error', '-show_format', '-show_streams', '-of', 'json', target],
      { encoding: 'utf8', maxBuffer: 8 * 1024 * 1024, timeout: 30000 });
  } catch (error) {
    throw new Error('ffprobe failed for ' + target + ': ' + (error.stderr || error.message));
  }
  const info = JSON.parse(out);
  const video = (info.streams || []).find(s => s.codec_type === 'video');
  const audio = (info.streams || []).find(s => s.codec_type === 'audio');
  return {
    path: target,
    duration_us: Math.round(Number(info.format?.duration || video?.duration || audio?.duration || 0) * SEC),
    width: Number(video?.width || 0),
    height: Number(video?.height || 0),
    fps: video ? parseFps(video.r_frame_rate || video.avg_frame_rate) : 0,
    has_video: Boolean(video),
    has_audio: Boolean(audio),
    codecs: { video: video?.codec_name || null, audio: audio?.codec_name || null },
  };
}

function parseFps(value) {
  const m = String(value).match(/^(\d+(?:\.\d+)?)\/(\d+(?:\.\d+)?)$/);
  if (!m) return Number(value) || 0;
  const v = Number(m[1]) / Number(m[2]);
  return Math.round(v * 1000) / 1000;
}

function normalizedCLIP(input) {
  const c = input || {};
  return {
    alpha: c.alpha ?? 1.0,
    flip: { horizontal: c.flip?.horizontal ?? false, vertical: c.flip?.vertical ?? false },
    rotation: c.rotation ?? 0.0,
    scale: { x: c.scale?.x ?? 1.0, y: c.scale?.y ?? 1.0 },
    transform: { x: c.transform?.x ?? 0.0, y: c.transform?.y ?? 0.0 },
  };
}

function textContent(text, style = {}) {
  const str = String(text ?? '');
  const color = style.color || [1, 1, 1];
  const fill = style.fill?.content?.solid?.color || color;
  const content = {
    text: str,
    styles: [{
      range: [0, str.length],
      size: style.size ?? 5,
      bold: style.bold ?? false,
      italic: style.italic ?? false,
      underline: style.underline ?? false,
      fill: { alpha: style.alpha ?? 1.0, content: { render_type: 'solid', solid: { alpha: 1.0, color: fill } } },
      strokes: (style.strokes || []).map(s => ({
        alpha: s.alpha ?? 1.0, width: s.width ?? 10,
        content: { render_type: 'solid', solid: { alpha: 1.0, color: s.color || [0, 0, 0] } },
      })),
    }],
    line_max_width: style.line_max_width ?? 0.82,
    line_spacing: style.line_spacing ?? 0.02,
    words: { start_time: [], end_time: [], text: [] },
  };
  return JSON.stringify(content);
}

export function makeVideoMaterial(media, kind = 'video') {
  return {
    category_name: kind === 'image' ? '本地图片' : '本地视频',
    duration: media.duration_us || 5 * SEC,
    height: media.height || 1080,
    id: uid(),
    media_path: media.path,
    path: media.path,
    platform: 'local',
    type: 'video',
    width: media.width || 1920,
    material_name: path.basename(media.path),
  };
}

export function makeAudioMaterial(media) {
  return {
    category_name: '本地音频',
    duration: media.duration_us || 5 * SEC,
    id: uid(),
    media_path: media.path,
    path: media.path,
    platform: 'local',
    type: 'audio',
    material_name: path.basename(media.path),
  };
}

export function makeTextMaterial(text, style) {
  return {
    id: uid(),
    type: 'text',
    check_flag: style.border ? 15 : 7,
    content: textContent(text, style),
    alignment: style.align ?? 1,
    typesetting: style.vertical ? 1 : 0,
    line_max_width: style.line_max_width ?? 0.82,
    line_spacing: style.line_spacing ?? 0.02,
    letter_spacing: style.letter_spacing ?? 0,
    font_family: style.font || '',
    font_size: style.size ?? 5,
    text_alpha: style.alpha ?? 1.0,
    text_color: style.color || [1, 1, 1],
    border_color: style.border?.color || [0, 0, 0],
    border_width: style.border?.width ?? 0,
    has_border: Boolean(style.border),
    background_alpha: style.background?.alpha ?? 0,
    background_color: style.background?.color || [0, 0, 0],
    shadow_alpha: style.shadow?.alpha ?? 0,
    shadow_color: style.shadow?.color || [0, 0, 0],
    shadow_distance: style.shadow?.distance ?? 0,
    shadow_angle: style.shadow?.angle ?? 0,
  };
}

export function makeSegment(materialId, startUs, durationUs, extra = {}) {
  return {
    id: uid(),
    material_id: materialId,
    target_timerange: { start: startUs, duration: durationUs },
    source_timerange: { start: extra.source_start ?? 0, duration: extra.source_duration ?? durationUs },
    speed: extra.speed ?? 1.0,
    volume: extra.volume ?? 1.0,
    is_tone_modify: false,
    extra_material_refs: extra.extra_material_refs || [],
    clip: normalizedCLIP(extra.clip),
    uniform_scale: { on: true, value: 1.0 },
    common_keyframes: [],
    keyframe_refs: [],
    visible: extra.visible ?? true,
    enable_adjust: true,
    reverse: false,
    track_attribute: 0,
    track_render_index: 0,
  };
}

function srtToSegments(srtPath, trackName, offsetUs, style, textMaterialFactory) {
  const raw = fs.readFileSync(resolveExisting(srtPath, 'srt'), 'utf8').replace(/^\uFEFF/, '');
  const blocks = raw.split(/\r?\n\r?\n+/).map(b => b.trim()).filter(Boolean);
  const out = [];
  for (const block of blocks) {
    const lines = block.split(/\r?\n/);
    const timeLine = lines.find(l => l.includes('-->'));
    if (!timeLine) continue;
    const text = lines.filter(l => l !== timeLine).join(' ').trim();
    if (!text) continue;
    const m = timeLine.match(/(\d{2}):(\d{2}):(\d{2})[.,](\d{1,3})\s*-->\s*(\d{2}):(\d{2}):(\d{2})[.,](\d{1,3})/);
    if (!m) continue;
    const start = ((+m[1] * 3600) + (+m[2] * 60) + +m[3]) * SEC + (+m[4]) * 1000;
    const end = ((+m[5] * 3600) + (+m[6] * 60) + +m[7]) * SEC + (+m[8]) * 1000;
    out.push({ track: trackName, text, start_us: start + offsetUs, duration_us: Math.max(1, end - start), style });
  }
  return out;
}

export function buildDraft(manifest, opts = {}) {
  if (!manifest || typeof manifest !== 'object') throw new Error('manifest must be an object');
  const draft = manifest.draft || {};
  const name = safeName(draft.name || opts.name || 'opencut-draft');
  const width = Number(draft.width || 1920);
  const height = Number(draft.height || 1080);
  const fps = Number(draft.fps || 30);
  if (![width, height, fps].every(n => Number.isFinite(n) && n > 0)) throw new Error('draft width/height/fps must be positive numbers');

  const content = loadContentTemplate();
  content.id = uid();
  content.name = name;
  content.fps = fps;
  content.canvas_config = { width, height, ratio: draft.ratio || 'original' };
  content.duration = 0;
  content.tracks = [];
  for (const key of Object.keys(content.materials)) content.materials[key] = [];

  const mediaCache = new Map();
  const getMedia = (p) => {
    const abs = resolveExisting(p, 'media source');
    if (!mediaCache.has(abs)) mediaCache.set(abs, probeMedia(abs, opts.ffprobe));
    return mediaCache.get(abs);
  };

  const tracks = Array.isArray(manifest.tracks) ? manifest.tracks : [];
  const srtSegments = [];
  for (const srt of manifest.srt_imports || []) {
    srtSegments.push(...srtToSegments(srt.path, srt.track_name || '字幕', parseTime(srt.time_offset || 0), srt.style || {}, null));
  }

  let renderBase = 0;
  for (const track of tracks) {
    const type = String(track.type || '').toLowerCase();
    if (!['video', 'audio', 'text', 'image', 'effect', 'filter', 'sticker'].includes(type)) {
      throw new Error('unsupported track type: ' + type);
    }
    const trackObj = {
      id: uid(),
      type: type === 'image' ? 'video' : type,
      name: track.name || (type === 'video' ? '主画面' : type === 'text' ? '字幕' : type),
      render_index: track.render_index ?? (++renderBase) * 100,
      segments: [],
    };
    const segs = Array.isArray(track.segments) ? track.segments : [];
    for (const seg of segs) {
      const start = parseTime(seg.start ?? 0, 'segment.start');
      const duration = parseTime(seg.duration ?? 0, 'segment.duration');
      if (duration <= 0) throw new Error('segment duration must be > 0');
      if (type === 'video' || type === 'image' || type === 'audio') {
        const media = getMedia(seg.source);
        const speed = Number(seg.speed || 1);
        if (!(speed > 0)) throw new Error('speed must be positive');
        const sourceStart = parseTime(seg.source_start ?? 0, 'segment.source_start');
        const sourceDuration = parseTime(seg.source_duration ?? duration * speed, 'segment.source_duration');
        const isAudio = type === 'audio';
        const material = isAudio ? makeAudioMaterial(media) : makeVideoMaterial(media, type);
        content.materials[isAudio ? 'audios' : 'videos'].push(material);
        const speedId = uid();
        content.materials.speeds.push({ curve_speed: null, id: speedId, mode: 0, speed, type: 'speed' });
        const refs = [speedId];
        const tr = seg.transition;
        let transitionResource = null;
        if (tr) {
          transitionResource = tr.resource_id ? { resource_id: String(tr.resource_id), name: tr.name || 'transition' }
            : tr.name ? resolveResource(tr.name, 'transition') : null;
        }
        if (transitionResource) {
          const tid = uid();
          content.materials.transitions.push({
            id: tid, resource_id: String(transitionResource.resource_id), type: 'transition',
            duration: parseTime(tr.duration ?? 0.4, 'transition.duration'), name: transitionResource.name,
          });
          refs.push(tid);
        }
        const segment = makeSegment(material.id, start, duration, {
          source_start: sourceStart, source_duration: sourceDuration, speed,
          volume: seg.volume ?? 1.0, clip: seg.clip, extra_material_refs: refs,
        });
        trackObj.segments.push(segment);
        content.duration = Math.max(content.duration, start + duration);
      } else if (type === 'text') {
        const style = { ...(track.style || {}), ...(seg.style || {}) };
        const mat = makeTextMaterial(seg.text ?? '', style);
        content.materials.texts.push(mat);
        const segment = makeSegment(mat.id, start, duration, { clip: seg.clip || track.clip });
        trackObj.segments.push(segment);
        content.duration = Math.max(content.duration, start + duration);
      } else if (type === 'effect' || type === 'filter' || type === 'sticker') {
        // Resource-backed tracks require a platform resource id; refuse silently wrong drafts.
        const category = type === 'effect' ? 'video_effect' : type === 'filter' ? 'filter' : 'font';
        const resource = seg.resource_id ? { resource_id: String(seg.resource_id), name: seg.name || type }
          : seg.name ? resolveResource(seg.name, category) : null;
        if (!resource) throw new Error(type + ' segment needs resource_id or a name resolvable from the resource catalog');
        const bucket = type === 'effect' ? content.materials.video_effects : type === 'filter' ? content.materials.effects : content.materials.stickers;
        const id = uid();
        bucket.push({ id, resource_id: String(resource.resource_id), type, name: resource.name });
        trackObj.segments.push(makeSegment(id, start, duration, { clip: seg.clip }));
        content.duration = Math.max(content.duration, start + duration);
      }
    }
    content.tracks.push(trackObj);
  }

  if (srtSegments.length) {
    const srtTrack = tracks.find(t => String(t.type) === 'text' && (t.name === (manifest.srt_imports?.[0]?.track_name || '字幕')));
    const trackObj = srtTrack ? content.tracks.find(t => t.name === srtTrack.name && t.type === 'text')
      : { id: uid(), type: 'text', name: manifest.srt_imports?.[0]?.track_name || '字幕', render_index: (++renderBase) * 100, segments: [] };
    if (!srtTrack) content.tracks.push(trackObj);
    for (const item of srtSegments) {
      const mat = makeTextMaterial(item.text, item.style || {});
      content.materials.texts.push(mat);
      trackObj.segments.push(makeSegment(mat.id, item.start_us, item.duration_us, { clip: item.style?.clip }));
      content.duration = Math.max(content.duration, item.start_us + item.duration_us);
    }
  }

  const draftDir = path.resolve(opts.draftRoot, name);
  if (fs.existsSync(draftDir) && !opts.allowReplace) {
    throw new Error('draft already exists: ' + draftDir + ' (set allowReplace=true to overwrite)');
  }
  ensureDir(draftDir);
  const meta = loadMetaTemplate();
  meta.id = uid();
  meta.draft_id = content.id;
  meta.draft_name = name;
  meta.draft_root_path = path.resolve(opts.draftRoot);
  meta.draft_fold_path = draftDir;
  meta.draft_materials = [];
  meta.tm_duration = content.duration;
  meta.tm_draft_create = Math.floor(Date.now() / 1000);
  meta.tm_draft_modified = Math.floor(Date.now() / 1000);
  if (meta.draft_cover === undefined) meta.draft_cover = 'draft_cover.jpg';
  // Best-effort cover: extract the first frame of the first video segment so the
  // draft card in Jianying is recognizable. Failure never blocks draft creation.
  try {
    const firstVideo = tracks.find(t => String(t.type) === 'video')?.segments?.[0];
    if (firstVideo?.source) {
      const ffmpeg = opts.ffmpeg || findTool('ffmpeg.exe');
      if (ffmpeg) {
        const source = resolveExisting(firstVideo.source, 'cover source');
        execFileSync(ffmpeg, ['-y', '-loglevel', 'error', '-ss', String(parseTime(firstVideo.source_start || 0) / SEC), '-i', source, '-frames:v', '1', '-q:v', '5', path.join(draftDir, 'draft_cover.jpg')], { timeout: 30000 });
      }
    }
  } catch { /* cover is optional */ }
  writeJsonAtomic(path.join(draftDir, 'draft_content.json'), content);
  writeJsonAtomic(path.join(draftDir, 'draft_meta_info.json'), meta);
  registerDraft(opts.draftRoot, draftDir, name, content.id, content.duration);
  return {
    name, draft_dir: draftDir,
    content_path: path.join(draftDir, 'draft_content.json'),
    duration_us: content.duration,
    tracks: content.tracks.length,
    segments: content.tracks.reduce((n, t) => n + t.segments.length, 0),
    materials: Object.fromEntries(Object.entries(content.materials).filter(([, v]) => v.length).map(([k, v]) => [k, v.length])),
  };
}

function registerDraft(root, dir, name, id, durationUs = 0) {
  const indexFile = path.join(root, 'root_meta_info.json');
  const norm = (p) => p.replace(/\\/g, '/');
  const now = Math.floor(Date.now() / 1000);
  let idx;
  if (fs.existsSync(indexFile)) {
    try { idx = readJson(indexFile); } catch { idx = null; }
  }
  if (!idx || typeof idx !== 'object') idx = { all_draft_store: [], draft_ids: [], root_path: norm(root) };
  if (!Array.isArray(idx.all_draft_store)) idx.all_draft_store = [];
  if (!Array.isArray(idx.draft_ids)) idx.draft_ids = [];
  if (!idx.root_path) idx.root_path = norm(root);
  const entry = {
    cloud_draft_cover: false, cloud_draft_sync: false,
    draft_cloud_last_action_download: false, draft_cloud_purchase_info: '',
    draft_cloud_template_id: '', draft_cloud_tutorial_info: '', draft_cloud_videocut_purchase_info: '',
    draft_cover: norm(path.join(dir, 'draft_cover.jpg')),
    draft_fold_path: norm(dir),
    draft_id: id,
    draft_is_ai_shorts: false, draft_is_cloud_temp_draft: false,
    draft_is_infinite_canvas_draft: false, draft_is_invisible: false,
    draft_is_pippit_draft: false, draft_is_web_article_video: false,
    draft_json_file: norm(path.join(dir, 'draft_content.json')),
    draft_name: name, draft_new_version: '', draft_root_path: norm(root),
    draft_timeline_materials_size: 0, draft_type: '',
    draft_web_article_video_enter_from: '', pippit_avatar_url: '', pippit_extra_info: '',
    pippit_id: '', pippit_user_name: '', streaming_edit_draft_ready: true,
    tm_draft_cloud_completed: '', tm_draft_cloud_entry_id: -1, tm_draft_cloud_modified: 0,
    tm_draft_cloud_parent_entry_id: -1, tm_draft_cloud_space_id: -1, tm_draft_cloud_user_id: -1,
    tm_draft_create: now, tm_draft_modified: now, tm_draft_removed: 0,
    tm_duration: durationUs,
  };
  const at = idx.all_draft_store.findIndex(x => x && (x.draft_id === id || x.draft_name === name));
  if (at >= 0) idx.all_draft_store[at] = entry; else idx.all_draft_store.push(entry);
  writeJsonAtomic(indexFile, idx);
}

export function listDrafts(draftRoot) {
  ensureDir(draftRoot);
  return fs.readdirSync(draftRoot, { withFileTypes: true })
    .filter(d => d.isDirectory() && !d.name.startsWith('.'))
    .map(d => {
      const dir = path.join(draftRoot, d.name);
      const metaFile = path.join(dir, 'draft_meta_info.json');
      const contentFile = path.join(dir, 'draft_content.json');
      const result = { name: d.name, path: dir, has_meta: fs.existsSync(metaFile), has_content: fs.existsSync(contentFile) };
      if (fs.existsSync(contentFile)) {
        try {
          const c = readJson(contentFile);
          result.duration_us = c.duration;
          result.tracks = (c.tracks || []).length;
          result.canvas = c.canvas_config;
        } catch { result.read_error = 'draft_content.json is not plaintext JSON'; }
      }
      return result;
    });
}

export function inspectDraft(draftRoot, name, opts = {}) {
  const dir = path.join(draftRoot, safeName(name));
  const contentFile = path.join(dir, 'draft_content.json');
  if (!fs.existsSync(contentFile)) throw new Error('draft not found: ' + dir);
  let content;
  try { content = readJson(contentFile); }
  catch { throw new Error('draft_content.json is not plaintext JSON (encrypted or unsupported). Cannot patch safely.'); }
  const tracks = (content.tracks || []).map((t, i) => ({
    index: i, id: t.id, type: t.type, name: t.name, segments: (t.segments || []).map((s, j) => ({
      index: j, id: s.id, material_id: s.material_id,
      start_us: s.target_timerange?.start ?? 0, duration_us: s.target_timerange?.duration ?? 0,
      speed: s.speed, volume: s.volume,
    })),
  }));
  const texts = [];
  for (const m of content.materials?.texts || []) {
    try { texts.push(JSON.parse(m.content).text); } catch { texts.push(null); }
  }
  return {
    name, path: dir, duration_us: content.duration, canvas: content.canvas_config,
    fps: content.fps, tracks, texts,
    material_counts: Object.fromEntries(Object.entries(content.materials || {}).filter(([, v]) => Array.isArray(v) && v.length).map(([k, v]) => [k, v.length])),
  };
}

export function patchDraft(draftRoot, name, operations, opts = {}) {
  const dir = path.join(draftRoot, safeName(name));
  const contentFile = path.join(dir, 'draft_content.json');
  if (!fs.existsSync(contentFile)) throw new Error('draft not found: ' + dir);
  let content;
  try { content = readJson(contentFile); }
  catch { throw new Error('draft_content.json is not plaintext JSON; refusing to patch an encrypted draft'); }
  const ops = Array.isArray(operations) ? operations : [];
  const log = [];
  const findTrack = (sel) => {
    if (sel?.track_index !== undefined) return content.tracks[Number(sel.track_index)];
    if (sel?.track_id) return content.tracks.find(t => t.id === sel.track_id);
    if (sel?.track_name) return content.tracks.find(t => t.name === sel.track_name);
    return content.tracks[0];
  };
  const findSegment = (sel) => {
    const t = findTrack(sel);
    if (!t) throw new Error('track not found');
    if (sel?.segment_index !== undefined) return t.segments[Number(sel.segment_index)];
    if (sel?.segment_id) return t.segments.find(s => s.id === sel.segment_id);
    return null;
  };
  for (const op of ops) {
    const kind = String(op.op || '');
    if (kind === 'set_text') {
      const seg = findSegment(op);
      if (!seg) throw new Error('set_text: segment not found');
      const mat = (content.materials.texts || []).find(m => m.id === seg.material_id);
      if (!mat) throw new Error('set_text: text material not found');
      const parsed = JSON.parse(mat.content);
      parsed.text = String(op.text ?? '');
      parsed.styles = parsed.styles || [];
      if (parsed.styles[0]) parsed.styles[0].range = [0, parsed.text.length];
      mat.content = JSON.stringify(parsed);
      log.push('set_text -> ' + parsed.text);
    } else if (kind === 'set_timing') {
      const seg = findSegment(op);
      if (!seg) throw new Error('set_timing: segment not found');
      if (op.start !== undefined) seg.target_timerange.start = parseTime(op.start, 'start');
      if (op.duration !== undefined) seg.target_timerange.duration = parseTime(op.duration, 'duration');
      log.push('set_timing on ' + seg.id);
    } else if (kind === 'set_volume') {
      const seg = findSegment(op);
      if (!seg) throw new Error('set_volume: segment not found');
      seg.volume = Number(op.value);
      if (!Number.isFinite(seg.volume)) throw new Error('set_volume: value must be numeric');
      log.push('set_volume -> ' + seg.volume);
    } else if (kind === 'remove_segment') {
      const t = findTrack(op);
      const idx = op.segment_index !== undefined ? Number(op.segment_index)
        : t?.segments.findIndex(s => s.id === op.segment_id);
      if (!t || idx < 0 || idx >= t.segments.length) throw new Error('remove_segment: segment not found');
      t.segments.splice(idx, 1);
      log.push('remove_segment at ' + idx);
    } else if (kind === 'add_text') {
      const t = findTrack(op) || content.tracks.find(x => x.type === 'text');
      if (!t) throw new Error('add_text: no text track');
      const mat = makeTextMaterial(op.text ?? '', op.style || {});
      content.materials.texts.push(mat);
      t.segments.push(makeSegment(mat.id, parseTime(op.start || 0), parseTime(op.duration || 3), { clip: op.clip }));
      log.push('add_text -> ' + op.text);
    } else if (kind === 'set_canvas') {
      const w = Number(op.width), h = Number(op.height);
      if (!(w > 0 && h > 0)) throw new Error('set_canvas requires positive width/height');
      content.canvas_config = { ...(content.canvas_config || {}), width: w, height: h };
      log.push('set_canvas -> ' + w + 'x' + h);
    } else {
      throw new Error('unsupported operation: ' + kind);
    }
  }
  content.duration = Math.max(0, ...content.tracks.flatMap(t => (t.segments || []).map(s => (s.target_timerange?.start || 0) + (s.target_timerange?.duration || 0))));
  if (opts.dry_run) return { dry_run: true, operations: log.length, would_change: log };
  writeJsonAtomic(contentFile, content);
  const metaFile = path.join(dir, 'draft_meta_info.json');
  if (fs.existsSync(metaFile)) {
    try {
      const meta = readJson(metaFile);
      meta.tm_duration = content.duration;
      meta.tm_draft_modified = Math.floor(Date.now()/1000);
      writeJsonAtomic(metaFile, meta);
    } catch { /* metadata is optional for the patch operation */ }
  }
  return { dry_run: false, operations: log.length, applied: log, draft_path: dir };
}

export function buildBatch(templateName, jobs, opts) {
  const results = [];
  for (const job of jobs || []) {
    try {
      const manifest = JSON.parse(JSON.stringify(job.manifest || {}));
      manifest.draft = { ...(manifest.draft || {}), name: job.name || manifest.draft?.name };
      results.push({ name: job.name, ok: true, result: buildDraft(manifest, { ...opts, allowReplace: job.allowReplace ?? opts.allowReplace }) });
    } catch (e) {
      results.push({ name: job.name, ok: false, error: e.message });
    }
  }
  return results;
}
