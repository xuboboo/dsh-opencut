import readline from 'node:readline';
import fs from 'node:fs';
import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process';
import { defaultDraftRoot, defaultWorkRoot, findJianying, findTool, ensureDir, safeName, parseTime, truncate, writeJsonAtomic } from './lib/util.mjs';
import { buildDraft, inspectDraft, listDrafts, probeMedia } from './lib/draft.mjs';
import { patchDraft } from './lib/patch.mjs';
import { planTask } from './lib/task.mjs';
import { planSpokenCleanup, planSmartPackage } from './lib/automation.mjs';
import { findResources, CATEGORIES } from './lib/resources.mjs';
import { planStoryboard } from './lib/storyboard.mjs';
import { BACKENDS, planGeneration } from '../../aigc/adapters.mjs';
import { renderPreview } from './lib/render.mjs';
import { readJson } from './lib/util.mjs';

const VERSION = '1.0.0';
const draftRoot = defaultDraftRoot();
const workRoot = defaultWorkRoot();

const tools = [
  { name: 'opencut_resources', description: 'Search the bundled open-source resource catalog by name for real resource ids of transitions, filters, fonts, video animations and effects. Use instead of inventing resource_id values. Returns ids plus license/source attribution.', inputSchema: { type: 'object', properties: { query: { type: 'string' }, category: { type: 'string', enum: ['all', ...CATEGORIES] }, limit: { type: 'number' } } } },
  { name: 'opencut_tts', description: 'Synthesize Chinese/English speech locally with sherpa-onnx MeloTTS. Returns a WAV path usable as an audio track in build_draft. Requires local model/runtime; never calls a cloud service.', inputSchema: { type: 'object', properties: { text: { type: 'string' }, output: { type: 'string' }, speed: { type: 'number' }, sid: { type: 'number' } }, required: ['text'] } },
  { name: 'opencut_translate', description: 'Translate text offline with Argos Translate (zh<->en). Returns the translated string and optional output file. Requires locally installed Argos packages.', inputSchema: { type: 'object', properties: { text: { type: 'string' }, from: { type: 'string' }, to: { type: 'string' }, output: { type: 'string' } }, required: ['text'] } },
  { name: 'opencut_bgm', description: 'Generate a deterministic royalty-free instrumental WAV locally with no dependencies. Styles: ambient, upbeat, calm, cinematic. Use as an audio track in build_draft.', inputSchema: { type: 'object', properties: { duration: { type: 'number' }, style: { type: 'string' }, bpm: { type: 'number' }, seed: { type: 'number' }, output: { type: 'string' } } } },
  { name: 'opencut_canvas', description: 'Return the local Konva.js storyboard canvas URL from the SaaS web app. The canvas edits shots, exports JSON and builds a draft; start the SaaS server first.', inputSchema: { type: 'object', properties: {} } },
  { name: 'opencut_aigc_backends', description: 'List declared AIGC generation backends with license, minimum VRAM and CPU feasibility. Does not run inference.', inputSchema: { type: 'object', properties: {} } },
  { name: 'opencut_aigc_generate', description: 'Generate one storyboard shot as an MP4 with an explicitly selected backend. Models are not bundled; GPU backends fail clearly without CUDA and CPU AnimateDiff is limited to short low-resolution loops. Never fabricates a generated clip.', inputSchema: { type: 'object', properties: { backend: { type: 'string' }, prompt: { type: 'string' }, seconds: { type: 'number' }, fps: { type: 'number' }, width: { type: 'number' }, height: { type: 'number' }, image: { type: 'string' }, output: { type: 'string' } }, required: ['backend', 'prompt'] } },
  { name: 'opencut_status', description: 'Report dsh-opencut capability, detected Jianying installation, draft root, ffprobe/ffmpeg availability and version compatibility notice. Call this before other editing tools.', inputSchema: { type: 'object', properties: {} } },
  { name: 'opencut_spoken_cleanup', description: 'ASR-driven spoken-video cleanup: detect filler words, adjacent repeats and long silences from a real transcript, propose exact keep ranges and a draft manifest. dry_run by default; publish only after the user confirms the removal list. Never invents cuts.', inputSchema: { type: 'object', properties: { source: { type: 'string' }, drop_fillers: { type: 'boolean' }, drop_repeats: { type: 'boolean' }, max_gap_ms: { type: 'number' }, captions: { type: 'boolean' }, name: { type: 'string' }, publish: { type: 'boolean' }, render: { type: 'boolean' } }, required: ['source'] } },
  { name: 'opencut_smart_package', description: 'ASR-driven packaging: build a multi-track draft with full captions and rule-scored highlighted key sentences (keywords/exclamation/length), optional title and music. Use when the user asks for 智能包装/口播包装. Explicitly rule-based, not semantic understanding.', inputSchema: { type: 'object', properties: { source: { type: 'string' }, keywords: { type: 'array', items: { type: 'string' } }, max_highlights: { type: 'number' }, title: { type: 'string' }, music: { type: 'string' }, name: { type: 'string' }, publish: { type: 'boolean' }, render: { type: 'boolean' } }, required: ['source'] } },
  { name: 'opencut_storyboard', description: 'Turn a script or shot list into a structured storyboard (shots with start/duration/caption/first-frame prompt) and optionally a draft manifest when local sources are supplied. Does not generate video frames; that requires an external generator.', inputSchema: { type: 'object', properties: { script: { type: 'string' }, shots: { type: 'array', items: { type: 'object' } }, sources: { type: 'array', items: { type: 'string' } }, name: { type: 'string' }, publish: { type: 'boolean' } }, required: ['script'] } },
  { name: 'opencut_task', description: 'One-shot natural-language editing task: infer intent from the request, build a deterministic Jianying manifest from local sources and optional keep ranges/captions/title/music, optionally publish the draft and render an MP4. Prefer this for user requests. Never invents cuts without evidence: when keep ranges are absent it keeps full sources and reports the limitation.', inputSchema: { type: 'object', properties: { request: { type: 'string' }, sources: { type: 'array', items: { type: 'string' } }, keep_ranges: { type: 'array', items: { type: 'object' } }, captions: { type: 'array', items: { type: 'object' } }, srt_path: { type: 'string' }, name: { type: 'string' }, title: { type: 'string' }, music: { type: 'string' }, canvas: { type: 'object' }, publish: { type: 'boolean' }, render: { type: 'boolean' } }, required: ['request', 'sources'] } },
  { name: 'opencut_guide', description: 'Load the editing workflow for a specific intent: spoken_video_cut, packaging, rough_cut, subtitle_correction, batch_slice, multi_version, hub_style. Returns step-by-step instructions and which tools to call.', inputSchema: { type: 'object', properties: { task: { type: 'string', description: 'One of spoken_video_cut, packaging, rough_cut, subtitle_correction, batch_slice, multi_version, hub_style' } }, required: ['task'] } },
  { name: 'opencut_probe_media', description: 'Probe a local video/audio/image file with Jianying-bundled ffprobe. Returns duration in microseconds, width, height, fps, stream codecs. Use before planning segment durations.', inputSchema: { type: 'object', properties: { path: { type: 'string', description: 'Absolute local media path' } }, required: ['path'] } },
  { name: 'opencut_list_projects', description: 'List local Jianying drafts (draft folders) with duration, tracks and canvas when plaintext. Read-only.', inputSchema: { type: 'object', properties: { query: { type: 'string', description: 'Optional name substring filter' } } } },
  { name: 'opencut_create_project', description: 'Create an empty Jianying draft folder with valid draft_content.json and draft_meta_info.json. Does not launch Jianying.', inputSchema: { type: 'object', properties: { name: { type: 'string' }, width: { type: 'number' }, height: { type: 'number' }, fps: { type: 'number' }, allow_replace: { type: 'boolean' } }, required: ['name'] } },
  { name: 'opencut_inspect_project', description: 'Read a draft timeline: tracks, segments with exact start/duration, all text strings, canvas and material counts. Refuses encrypted drafts.', inputSchema: { type: 'object', properties: { name: { type: 'string' } }, required: ['name'] } },
  { name: 'opencut_build_draft', description: 'Deterministically build a new multi-track draft from a compact manifest. Supports video, image, audio, text tracks, SRT imports, speed, volume, clip transform, transitions with resource_id, and effect/filter/sticker tracks with resource_id. dry_run defaults to true: validate and stage without publishing.', inputSchema: { type: 'object', properties: { manifest: { type: 'object', description: 'Draft manifest: {draft:{name,width,height,fps},tracks:[{type,name,segments:[...]}],srt_imports:[...]}' }, dry_run: { type: 'boolean', description: 'Default true. false publishes into the Jianying draft root.' }, allow_replace: { type: 'boolean' } }, required: ['manifest'] } },
  { name: 'opencut_patch_project', description: 'Apply bounded patch operations to an existing plaintext draft: set_text, set_timing, set_volume, remove_segment, add_text, set_canvas. dry_run defaults to true. Refuses encrypted drafts.', inputSchema: { type: 'object', properties: { name: { type: 'string' }, operations: { type: 'array', items: { type: 'object' } }, dry_run: { type: 'boolean' } }, required: ['name', 'operations'] } },
  { name: 'opencut_batch', description: 'Build multiple drafts from one list of manifests. Each job: {name, manifest, allow_replace?}. Returns per-job success or error.', inputSchema: { type: 'object', properties: { jobs: { type: 'array', items: { type: 'object' } }, dry_run: { type: 'boolean' } }, required: ['jobs'] } },
  { name: 'opencut_render', description: 'Render a playable MP4 preview/final video from a manifest using the bundled Jianying ffmpeg. Burns text as captions and concatenates media segments. Use for preview or when a standalone video file is required.', inputSchema: { type: 'object', properties: { manifest: { type: 'object' }, output: { type: 'string', description: 'Absolute output .mp4 path' }, codec: { type: 'string' } }, required: ['manifest'] } },
  { name: 'opencut_render_project', description: 'Render an existing plaintext draft into an MP4 preview/final file by reading its timeline and reusing the bundled ffmpeg. Use when the user asks for a video file from a published draft.', inputSchema: { type: 'object', properties: { name: { type: 'string' }, output: { type: 'string' }, codec: { type: 'string' } }, required: ['name'] } },
  { name: 'opencut_slice_plan', description: 'Compute deterministic slice timelines for batch cutting: even split or random split, with optional start and count.', inputSchema: { type: 'object', properties: { duration: { type: 'string', description: 'Total duration, e.g. 30s' }, num: { type: 'number' }, start: { type: 'string' }, type: { type: 'string', enum: ['even', 'random'] }, seed: { type: 'number' } }, required: ['duration', 'num'] } },
  { name: 'opencut_transcribe', description: 'Transcribe a local audio/video file with timestamped segments. Uses bundled local Chinese ASR (SenseVoice/sherpa-onnx, fallback faster-whisper) when no endpoint is configured; OPENCUT_ASR_URL can override with an HTTP service. Never fabricates text.', inputSchema: { type: 'object', properties: { path: { type: 'string' }, endpoint: { type: 'string' }, language: { type: 'string' } }, required: ['path'] } },
  { name: 'opencut_srt_from_transcript', description: 'Write an SRT file from timestamped transcript segments, merging short lines up to max_chars_per_line. Use for subtitle correction workflows.', inputSchema: { type: 'object', properties: { segments: { type: 'array', items: { type: 'object', description: '{start,end,text} in seconds or time strings' } }, output: { type: 'string' }, max_chars_per_line: { type: 'number' } }, required: ['segments', 'output'] } },
  { name: 'opencut_open_project', description: 'Launch the installed Jianying Pro application so the user can inspect or continue editing drafts. Cannot select a specific draft reliably; tell the user to open it from the draft list.', inputSchema: { type: 'object', properties: {} } },
];

const GUIDES = {
  spoken_video_cut: '口播去水词：1) opencut_probe_media 取得时长；2) 用转写或用户提供的时间点确定保留区间；3) opencut_build_draft 用 video 段的 source_start/source_duration 逐段保留，speed=1，保持原声；4) dry_run=false 发布；5) opencut_render 生成预览。不要凭空删除未确认的段落。',
  packaging: '智能包装：先按原素材顺序建立完整主轨，再用 text 轨添加重点字幕/花字（style.size、border、clip.transform_y），如需音乐用 audio 轨并保持原声；有资源 id 时可加 effect/filter/sticker 轨。最后 inspect_project 回读并 render 预览。',
  rough_cut: '按稿粗剪：把脚本拆成镜头区间，用 opencut_slice_plan 或用户指定时间点，build_draft 的 video 段用 source_start/source_duration 排列；可配 audio 轨 BGM；发布后 inspect_project 核对总时长。',
  subtitle_correction: '字幕改误：先 inspect_project 读取 texts 与片段时间，再用 patch_project 的 set_text 逐条修正；批量改字可用 build_draft + srt_imports 重新生成。修改后必须 inspect_project 回读确认。',
  batch_slice: '批量切片：opencut_slice_plan 得到区间，再用 opencut_batch 为每个区间生成一条草稿或同一草稿多段，dry_run 校验后发布。',
  multi_version: '多版本剪辑：固定一份 manifest 模板，只改 draft.name、canvas 或 style，用 opencut_batch 一次生成多份草稿；逐份 inspect_project 核对。',
  hub_style: 'Hub 风格成片（文稿/脚本转视频）：当前插件不提供云端 AIGC 生成；用本地素材与文字轨道完成确定性成片。若需要 Seedance/图生视频，请明确告知该能力未接入，不要伪造生成结果。',
};

function result(obj, isError = false) {
  return { content: [{ type: 'text', text: truncate(JSON.stringify(obj, null, 2), 20000) }], isError };
}

async function callTool(name, args = {}) {
  try {
    switch (name) {
      case 'opencut_tts': {
        const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..', '..');
        const script = path.join(root, 'tts', 'tts.js');
        if (!fs.existsSync(script)) return result({ ok: false, error: 'TTS script missing: ' + script }, true);
        const tmp = ensureDir(path.join(workRoot, 'tmp'));
        const txt = path.join(tmp, 'tts-' + process.pid + '-' + Date.now() + '.txt');
        fs.writeFileSync(txt, String(args.text || ''), 'utf8');
        const out = args.output ? path.resolve(args.output) : path.join(tmp, 'tts-' + process.pid + '-' + Date.now() + '.wav');
        const argv = [script, '--text-file', txt, '--output', out];
        if (args.speed !== undefined) argv.push('--speed', String(args.speed));
        if (args.sid !== undefined) argv.push('--sid', String(args.sid));
        try {
          const stdout = execFileSync(process.execPath, argv, { encoding: 'utf8', maxBuffer: 8 * 1024 * 1024, timeout: 600000 });
          return result({ ok: true, ...JSON.parse(stdout.trim().split('\n').slice(-1)[0]) });
        } catch (e) { return result({ ok: false, error: String(e.stderr || e.message).slice(0, 1200) }, true); }
      }
      case 'opencut_translate': {
        const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..', '..');
        const script = path.join(root, 'translate', 'translate.py');
        if (!fs.existsSync(script)) return result({ ok: false, error: 'Translate script missing: ' + script }, true);
        const tmp = ensureDir(path.join(workRoot, 'tmp'));
        const txt = path.join(tmp, 'translate-' + process.pid + '-' + Date.now() + '.txt');
        fs.writeFileSync(txt, String(args.text || ''), 'utf8');
        const argv = [script, '--text-file', txt, '--from', args.from || 'zh', '--to', args.to || 'en'];
        if (args.output) { argv.push('--output', path.resolve(args.output)); }
        const python = process.env.OPENCUT_PYTHON || 'python';
        try {
          const stdout = execFileSync(python, argv, { encoding: 'utf8', maxBuffer: 8 * 1024 * 1024, timeout: 600000, env: { ...process.env, PYTHONUTF8: '1', ARGOS_CHUNK_TYPE: 'MINISBD', OPENCUT_TRANSLATE_PYENV: process.env.OPENCUT_TRANSLATE_PYENV || path.join(root, '.scratch', 'translate-pyenv') } });
          return result({ ok: true, ...JSON.parse(stdout.trim().split('\n').slice(-1)[0]) });
        } catch (e) { return result({ ok: false, error: String(e.stderr || e.stdout || e.message).slice(0, 1200) }, true); }
      }
      case 'opencut_bgm': {
        const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..', '..');
        const script = path.join(root, 'bgm', 'bgm.js');
        if (!fs.existsSync(script)) return result({ ok: false, error: 'BGM script missing: ' + script }, true);
        const tmp = ensureDir(path.join(workRoot, 'tmp'));
        const out = args.output ? path.resolve(args.output) : path.join(tmp, 'bgm-' + process.pid + '-' + Date.now() + '.wav');
        const argv = [script, '--output', out, '--duration', String(args.duration || 30), '--style', args.style || 'ambient', '--bpm', String(args.bpm || 90), '--seed', String(args.seed || 7)];
        try {
          const stdout = execFileSync(process.execPath, argv, { encoding: 'utf8', maxBuffer: 8 * 1024 * 1024, timeout: 600000 });
          return result({ ok: true, ...JSON.parse(stdout.trim().split('\n').slice(-1)[0]) });
        } catch (e) { return result({ ok: false, error: String(e.stderr || e.message).slice(0, 1200) }, true); }
      }
      case 'opencut_canvas': {
        const port = Number(process.env.OPENCUT_SAAS_PORT || 8790);
        return result({ ok: true, url: 'http://127.0.0.1:' + port + '/canvas', note: 'Start the SaaS server first (node saas/server.mjs). Shots can be exported as JSON or built into a draft from the canvas.' });
      }
      case 'opencut_aigc_backends': {
        return result({ ok: true, backends: Object.fromEntries(Object.entries(BACKENDS).map(([k, v]) => [k, { label: v.label, license: v.codeLicense, min_vram_gb: v.minVramGb, cpu: v.cpu, practical: v.practical }])) });
      }
      case 'opencut_aigc_generate': {
        const plan = planGeneration(args);
        const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..', '..');
        const worker = path.join(root, 'aigc', 'worker.py');
        const python = process.env.OPENCUT_AIGC_PYTHON || process.env.OPENCUT_PYTHON || 'python';
        const out = args.output ? path.resolve(args.output) : path.join(ensureDir(path.join(workRoot, 'aigc')), 'shot-' + Date.now() + '.mp4');
        const job = { backend: plan.backend, prompt: args.prompt, seconds: plan.frames / plan.fps, fps: plan.fps,
          width: plan.width, height: plan.height, frames: plan.frames, output: out,
          image: args.image ? path.resolve(args.image) : undefined, model: args.model, steps: args.steps };
        try {
          const stdout = execFileSync(python, [worker, '--json', JSON.stringify(job)], {
            encoding: 'utf8', maxBuffer: 16 * 1024 * 1024, timeout: 7200000,
            cwd: root, env: { ...process.env, PYTHONUTF8: '1' },
          });
          const outJson = JSON.parse(stdout.trim().split('\n').slice(-1)[0]);
          return result({ ok: true, plan: { backend: plan.backend, license: plan.license, min_vram_gb: plan.min_vram_gb, warnings: plan.warnings }, ...outJson });
        } catch (e) {
          const text = String(e.stderr || e.stdout || e.message).slice(0, 2000);
          let parsed = null;
          try { parsed = JSON.parse(text.trim().split('\n').slice(-1)[0]); } catch {}
          return result({ ok: false, error: parsed?.error || text, plan: { backend: plan.backend, license: plan.license, min_vram_gb: plan.min_vram_gb } }, true);
        }
      }
      case 'opencut_resources': {
        const found = findResources(args.query || '', args.category || 'all', Math.min(100, Number(args.limit || 20)));
        return result({ ok: true, categories: CATEGORIES, source: 'pyJianYingDraft metadata', license: 'Apache-2.0', ...found });
      }
      case 'opencut_status': {
        const exe = findJianying();
        return result({
          ok: true, version: VERSION, protocol: 'mcp-stdio',
          jianying_exe: exe, jianying_version: exe ? path.basename(path.dirname(exe)) : null,
          draft_root: draftRoot, work_root: workRoot,
          ffprobe: findTool('ffprobe.exe'), ffmpeg: findTool('ffmpeg.exe'),
          compatibility: 'Draft engine is validated against the installed Jianying build by smoke test; always inspect the generated draft before claiming success.',
        });
      }
      case 'opencut_spoken_cleanup': {
        const plan = planSpokenCleanup(args, {});
        const out = { ok: true, engine: plan.engine, duration_ms: plan.duration_ms, removals: plan.removals,
          keep_ranges: plan.keep_ranges, removed_ms: plan.removed_ms, notes: plan.notes };
        if (args.publish) out.draft = buildDraft(plan.manifest, { draftRoot, allowReplace: Boolean(args.allow_replace) });
        else { out.manifest = plan.manifest; out.notice = 'Plan only. Confirm removals, then re-run with publish=true.'; }
        if (args.render) out.render = renderPreview(plan.manifest, { output: args.output });
        return result(out);
      }
      case 'opencut_smart_package': {
        const plan = planSmartPackage(args, {});
        const out = { ok: true, engine: plan.engine, duration_ms: plan.duration_ms, highlights: plan.highlights, notes: plan.notes };
        if (args.publish) out.draft = buildDraft(plan.manifest, { draftRoot, allowReplace: Boolean(args.allow_replace) });
        else { out.manifest = plan.manifest; out.notice = 'Plan only. Re-run with publish=true to write the draft.'; }
        if (args.render) out.render = renderPreview(plan.manifest, { output: args.output });
        return result(out);
      }
      case 'opencut_storyboard': {
        const plan = planStoryboard(args);
        const out = { ok: true, shot_count: plan.shot_count, duration_s: plan.duration_s, shots: plan.shots, notes: plan.notes };
        if (args.publish) out.draft = buildDraft(plan.manifest, { draftRoot, allowReplace: Boolean(args.allow_replace) });
        else out.manifest = plan.manifest;
        return result(out);
      }
      case 'opencut_task': {
        const planned = await planTask(args, {});
        const out = { ok: true, plan: { intent: planned.intent, notes: planned.notes, duration_estimate_us: planned.duration_estimate_us, source_count: planned.source_count, tracks: planned.manifest.tracks.length } };
        if (args.publish) {
          out.draft = buildDraft(planned.manifest, { draftRoot, allowReplace: Boolean(args.allow_replace) });
        } else {
          out.manifest = planned.manifest;
          out.notice = 'Plan only. Re-run with publish=true to write the draft into Jianying.';
        }
        if (args.render) {
          out.render = renderPreview(planned.manifest, { output: args.output });
        }
        return result(out);
      }
      case 'opencut_guide': {
        const guide = GUIDES[String(args.task || '')];
        if (!guide) return result({ ok: false, error: 'unknown task', available: Object.keys(GUIDES) }, true);
        return result({ ok: true, task: args.task, workflow: guide });
      }
      case 'opencut_probe_media': return result({ ok: true, media: probeMedia(args.path) });
      case 'opencut_list_projects': {
        const all = listDrafts(draftRoot);
        const q = String(args.query || '').toLowerCase();
        return result({ ok: true, count: all.length, drafts: q ? all.filter(d => d.name.toLowerCase().includes(q)) : all });
      }
      case 'opencut_create_project': {
        const name = safeName(args.name);
        const dir = path.join(draftRoot, name);
        if (fs.existsSync(dir) && !args.allow_replace) return result({ ok: false, error: 'draft exists; set allow_replace=true' }, true);
        const built = buildDraft({ draft: { name, width: args.width || 1920, height: args.height || 1080, fps: args.fps || 30 }, tracks: [] }, { draftRoot, allowReplace: Boolean(args.allow_replace) });
        return result({ ok: true, project: built });
      }
      case 'opencut_inspect_project': return result({ ok: true, project: inspectDraft(draftRoot, args.name) });
      case 'opencut_build_draft': {
        const dry = args.dry_run !== false;
        const root = dry ? path.join(workRoot, 'staging') : draftRoot;
        const built = buildDraft(args.manifest, { draftRoot: root, allowReplace: Boolean(args.allow_replace), dry_run: dry });
        return result({ ok: true, dry_run: dry, draft: built, notice: dry ? 'Staged only. Re-run with dry_run=false to publish into Jianying draft root.' : 'Published. Inspect the draft in Jianying before claiming success.' });
      }
      case 'opencut_patch_project': {
        const out = patchDraft(draftRoot, args.name, args.operations, { dry_run: args.dry_run !== false });
        return result({ ok: true, patch: out });
      }
      case 'opencut_batch': {
        const dry = args.dry_run !== false;
        const root = dry ? path.join(workRoot, 'batch') : draftRoot;
        const results = [];
        for (const job of args.jobs || []) {
          try {
            const manifest = job.manifest || {};
            manifest.draft = { ...(manifest.draft || {}), name: job.name || manifest.draft?.name };
            results.push({ name: job.name, ok: true, draft: buildDraft(manifest, { draftRoot: root, allowReplace: Boolean(job.allow_replace) }) });
          } catch (e) { results.push({ name: job.name, ok: false, error: e.message }); }
        }
        return result({ ok: true, dry_run: dry, count: results.length, results });
      }
      case 'opencut_render': return result({ ok: true, render: renderPreview(args.manifest, { output: args.output, codec: args.codec }) });
      case 'opencut_render_project': {
        const dir = path.join(draftRoot, safeName(args.name));
        const file = path.join(dir, 'draft_content.json');
        if (!fs.existsSync(file)) return result({ ok: false, error: 'draft not found: ' + dir }, true);
        let c;
        try { c = readJson(file); } catch { return result({ ok: false, error: 'draft_content.json is not plaintext JSON' }, true); }
        const bucketFor = (type) => type === 'audio' ? (c.materials?.audios || []) : type === 'text' ? (c.materials?.texts || []) : (c.materials?.videos || []);
        const manifest = { draft: { name: args.name, width: c.canvas_config?.width || 1920, height: c.canvas_config?.height || 1080, fps: c.fps || 30 }, tracks: [] };
        for (const t of c.tracks || []) {
          const type = String(t.type || 'video');
          const track = { type, name: t.name || '', segments: [] };
          for (const seg of t.segments || []) {
            const mat = bucketFor(type).find(m => m.id === seg.material_id);
            const start = (seg.target_timerange?.start || 0) / 1000000;
            const duration = (seg.target_timerange?.duration || 0) / 1000000;
            if (type === 'text') {
              let text = '';
              try { text = JSON.parse(mat?.content || '{}').text || ''; } catch {}
              track.segments.push({ text, start: String(start), duration: String(duration) });
            } else if (mat?.path) {
              track.segments.push({ source: mat.path, start: String(start), duration: String(duration),
                source_start: String((seg.source_timerange?.start || 0) / 1000000), speed: seg.speed || 1, volume: seg.volume ?? 1 });
            }
          }
          manifest.tracks.push(track);
        }
        const rendered = renderPreview(manifest, { output: args.output, codec: args.codec });
        return result({ ok: true, render: rendered, tracks: manifest.tracks.length });
      }
      case 'opencut_slice_plan': {
        const total = parseTime(args.duration, 'duration');
        const num = Number(args.num);
        if (!(num >= 2 && num <= 200)) return result({ ok: false, error: 'num must be 2..200' }, true);
        const start = parseTime(args.start || 0, 'start');
        const usable = total - start;
        if (usable <= 0) return result({ ok: false, error: 'start must be before duration' }, true);
        const raw = [];
        if (args.type === 'random') {
          let seed = Number(args.seed || 42) >>> 0;
          const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
          for (let i = 0; i < num; i++) raw.push(0.5 + rnd());
        } else { for (let i = 0; i < num; i++) raw.push(1); }
        const sum = raw.reduce((a, b) => a + b, 0);
        let cursor = start;
        const slices = raw.map((w, i) => {
          const d = i === num - 1 ? start + usable - cursor : Math.round(usable * w / sum);
          const s = { index: i, start_us: cursor, duration_us: d };
          cursor += d;
          return s;
        });
        return result({ ok: true, type: args.type || 'even', total_us: total, slices });
      }
      case 'opencut_transcribe': {
        const file = path.resolve(args.path);
        if (!fs.existsSync(file)) return result({ ok: false, error: 'media file not found: ' + file }, true);
        const endpoint = args.endpoint || process.env.OPENCUT_ASR_URL;
        if (endpoint) {
          let response;
          try {
            const res = await fetch(endpoint, {
              method: 'POST',
              headers: { 'content-type': 'application/json', ...(process.env.OPENCUT_ASR_KEY ? { authorization: 'Bearer ' + process.env.OPENCUT_ASR_KEY } : {}) },
              body: JSON.stringify({ file_path: file, language: args.language || 'zh' }),
            });
            if (!res.ok) throw new Error('ASR HTTP ' + res.status);
            response = await res.json();
          } catch (e) { return result({ ok: false, error: 'ASR request failed: ' + e.message }, true); }
          const segs = Array.isArray(response.segments) ? response.segments.map(x => ({
            start_ms: Number(x.start ?? x.start_ms ?? 0), end_ms: Number(x.end ?? x.end_ms ?? 0), text: String(x.text ?? ''),
          })).filter(x => x.text.trim() && x.end_ms > x.start_ms) : [];
          return result({ ok: true, segments: segs, count: segs.length, source: endpoint });
        }
        const asrRoot = process.env.OPENCUT_ASR_DIR || path.join(path.dirname(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'))), '..', 'asr');
        const script = process.env.OPENCUT_ASR_BIN || path.join(asrRoot, 'transcribe.js');
        if (!fs.existsSync(script)) return result({ ok: false, error: 'Local ASR not found at ' + script + '. Set OPENCUT_ASR_DIR or provide endpoint.' }, true);
        const engines = args.engine ? [args.engine] : ['sherpa', 'whisper'];
        const failures = [];
        for (const engine of engines) {
          try {
            const argv = [script, file, '--engine', engine];
            if (args.model) argv.push('--model', args.model);
            argv.push('--language', args.language || 'zh');
            const out = execFileSync(process.execPath, argv, { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024, timeout: 1800000, cwd: asrRoot });
            const json = JSON.parse(out.trim().split('\n').slice(-1)[0]);
            const segs = (json.segments || []).map(x => ({
              start_ms: Number(x.start_ms ?? 0), end_ms: Number(x.end_ms ?? 0), text: String(x.text ?? ''),
            })).filter(x => x.text.trim() && x.end_ms > x.start_ms);
            return result({ ok: true, engine, model: json.model, duration_ms: json.duration_ms, segments: segs, count: segs.length, source: 'local' });
          } catch (e) { failures.push(engine + ': ' + String(e.stderr || e.message).slice(0, 400)); }
        }
        return result({ ok: false, error: 'Local ASR failed: ' + failures.join(' | ') }, true);
      }
      case 'opencut_srt_from_transcript': {
        const segs = (args.segments || []).map((s, i) => ({
          start: parseTime(s.start, 'segment.start'), end: parseTime(s.end, 'segment.end'), text: String(s.text || ''), index: i,
        })).filter(s => s.text.trim() && s.end > s.start).sort((a, b) => a.start - b.start);
        const max = Number(args.max_chars_per_line || 16);
        const lines = [];
        let cur = null;
        for (const s of segs) {
          if (cur && cur.text.length + s.text.length + 1 <= max && s.start - cur.end < 1500000) { cur.text += ' ' + s.text; cur.end = s.end; }
          else { if (cur) lines.push(cur); cur = { start: s.start, end: s.end, text: s.text }; }
        }
        if (cur) lines.push(cur);
        const fmt = (us) => { const ms = Math.floor(us / 1000); const h = String(Math.floor(ms / 3600000)).padStart(2, '0'); const m = String(Math.floor(ms / 60000) % 60).padStart(2, '0'); const sec = String(Math.floor(ms / 1000) % 60).padStart(2, '0'); const mmm = String(ms % 1000).padStart(3, '0'); return h + ':' + m + ':' + sec + ',' + mmm; };
        const srt = lines.map((l, i) => (i + 1) + '\n' + fmt(l.start) + ' --> ' + fmt(l.end) + '\n' + l.text + '\n').join('\n');
        const out = path.resolve(args.output);
        ensureDir(path.dirname(out));
        fs.writeFileSync(out, '\uFEFF' + srt, 'utf8');
        return result({ ok: true, output: out, entries: lines.length });
      }
      case 'opencut_open_project': {
        const exe = findJianying();
        if (!exe) return result({ ok: false, error: 'Jianying Pro not found' }, true);
        const child = spawn(exe, [], { detached: true, stdio: 'ignore', windowsHide: false });
        child.unref();
        return result({ ok: true, launched: exe, note: 'Jianying launched; open the draft from the local draft list.' });
      }
      default: return result({ ok: false, error: 'unknown tool: ' + name }, true);
    }
  } catch (e) {
    return result({ ok: false, error: e.message || String(e) }, true);
  }
}

async function handleMessage(req) {
  if (!req || req.jsonrpc !== '2.0' || !req.method) return null;
  if (req.id === undefined) return null;
  if (req.method === 'initialize') {
    return { jsonrpc: '2.0', id: req.id, result: { protocolVersion: '2024-11-05', capabilities: { tools: {} }, serverInfo: { name: 'dsh-opencut', version: VERSION } } };
  }
  if (req.method === 'ping') return { jsonrpc: '2.0', id: req.id, result: {} };
  if (req.method === 'tools/list') return { jsonrpc: '2.0', id: req.id, result: { tools } };
  if (req.method === 'tools/call') {
    const name = String(req.params?.name || '');
    return { jsonrpc: '2.0', id: req.id, result: await callTool(name, req.params?.arguments || {}) };
  }
  return { jsonrpc: '2.0', id: req.id, error: { code: -32601, message: 'method not found' } };
}

const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
rl.on('line', (line) => {
  const text = line.trim();
  if (!text) return;
  let req;
  try { req = JSON.parse(text); } catch { return; }
  handleMessage(req).then(response => { if (response) process.stdout.write(JSON.stringify(response) + '\n'); });
});

if (process.env.OPENCUT_HTTP_PORT) {
  const http = await import('node:http');
  const port = Number(process.env.OPENCUT_HTTP_PORT);
  http.createServer((req, res) => {
    if (req.method !== 'POST') { res.writeHead(405); res.end('Method Not Allowed'); return; }
    let body = '';
    req.on('data', chunk => { body += chunk; if (body.length > 8 * 1024 * 1024) req.destroy(); });
    req.on('end', () => {
      try {
        const msg = JSON.parse(body);
        handleMessage(msg).then(out => {
          if (!out) { res.writeHead(202); res.end(); return; }
          res.writeHead(200, { 'content-type': 'application/json' });
          res.end(JSON.stringify(out));
        }).catch(e => { res.writeHead(500, { 'content-type': 'application/json' }); res.end(JSON.stringify({ error: String(e.message || e) })); });
      } catch (e) {
        res.writeHead(400, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32700, message: String(e.message || e) } }));
      }
    });
  }).listen(port, '127.0.0.1', () => console.error('opencut HTTP MCP listening on 127.0.0.1:' + port));
}
