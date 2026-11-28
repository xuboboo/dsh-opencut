import { spawn } from 'node:child_process';
import path from 'node:path';
import fs from 'node:fs';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
const scratch = path.join(root, '.scratch');
const drafts = path.join(scratch, 'testdrafts');
const work = path.join(scratch, 'testwork');
fs.rmSync(drafts, { recursive: true, force: true });
fs.rmSync(work, { recursive: true, force: true });
fs.mkdirSync(drafts, { recursive: true });
fs.mkdirSync(work, { recursive: true });
const server = path.join(root, 'bundle', 'server', 'server.mjs');
const node = process.execPath;

const child = spawn(node, [server], {
  cwd: scratch,
  env: { ...process.env, JIANYING_DRAFT_ROOT: drafts, OPENCUT_WORK_ROOT: work },
  stdio: ['pipe', 'pipe', 'pipe'],
});
let buffer = '';
const pending = new Map();
child.stdout.on('data', d => {
  buffer += d.toString('utf8');
  let i;
  while ((i = buffer.indexOf('\n')) >= 0) {
    const line = buffer.slice(0, i); buffer = buffer.slice(i + 1);
    if (!line.trim()) continue;
    let msg; try { msg = JSON.parse(line); } catch { continue; }
    if (msg.id !== undefined && pending.has(msg.id)) { const p = pending.get(msg.id); pending.delete(msg.id); p(msg); }
  }
});
let err = ''; child.stderr.on('data', d => { err += d.toString('utf8'); });
let id = 0;
function request(method, params) {
  return new Promise((resolve, reject) => {
    const myId = ++id;
    pending.set(myId, resolve);
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: myId, method, params }) + '\n');
    setTimeout(() => { if (pending.has(myId)) { pending.delete(myId); reject(new Error('timeout: ' + method)); } }, 120000);
  });
}
function parse(res) {
  const text = res?.result?.content?.[0]?.text || '{}';
  return JSON.parse(text);
}
let failures = 0;
function check(name, ok, detail) {
  console.log((ok ? 'PASS ' : 'FAIL ') + name + (detail ? ' :: ' + detail : ''));
  if (!ok) failures++;
}

const init = await request('initialize', {});
check('initialize', init?.result?.serverInfo?.name === 'dsh-opencut');
const list = await request('tools/list', {});
const names = (list.result?.tools || []).map(t => t.name);
check('tools/list has 26 tools', names.length === 26, names.join(','));
const status = parse(await request('tools/call', { name: 'opencut_status', arguments: {} }));
check('status ok', status.ok === true, 'jianying=' + status.jianying_version);
const guide = parse(await request('tools/call', { name: 'opencut_guide', arguments: { task: 'spoken_video_cut' } }));
check('guide ok', guide.ok === true);
const plan = parse(await request('tools/call', { name: 'opencut_slice_plan', arguments: { duration: '5s', num: 2 } }));
check('slice plan', plan.ok && plan.slices?.length === 2 && plan.slices[0].duration_us + plan.slices[1].duration_us === 5000000);

const c1 = path.join(root, 'tests', 'fixtures', 'clip1.mp4');
const c2 = path.join(root, 'tests', 'fixtures', 'clip2.mp4');
const manifest = {
  draft: { name: 'test-opencut', width: 1280, height: 720, fps: 30 },
  tracks: [
    { type: 'video', name: '主画面', segments: [
      { source: c1, start: '0s', duration: '3s', transition: { name: '叠化', duration: '0.4s' } },
      { source: c2, start: '3s', duration: '2s' },
    ] },
    { type: 'text', name: '字幕', segments: [
      { text: '第一条字幕', start: '0s', duration: '2s', style: { size: 6, color: [1,1,1], border: { color: [0,0,0], width: 10 } } },
      { text: '第二条字幕', start: '3s', duration: '2s', style: { size: 6, align: 1 } },
    ] },
  ],
};
const dry = parse(await request('tools/call', { name: 'opencut_build_draft', arguments: { manifest, dry_run: true } }));
check('build dry_run', dry.ok === true && dry.dry_run === true && dry.draft.segments === 4 && dry.draft.materials.transitions === 1, JSON.stringify(dry.draft || dry.error));
const pub = parse(await request('tools/call', { name: 'opencut_build_draft', arguments: { manifest, dry_run: false } }));
check('build publish', pub.ok === true && pub.draft.duration_us === 5000000, JSON.stringify(pub.draft || pub.error));
const inspect = parse(await request('tools/call', { name: 'opencut_inspect_project', arguments: { name: 'test-opencut' } }));
check('inspect draft', inspect.ok === true && inspect.project.texts.length === 2 && inspect.project.tracks.length === 2, JSON.stringify(inspect.project?.texts || inspect.error));
const patched = parse(await request('tools/call', { name: 'opencut_patch_project', arguments: { name: 'test-opencut', operations: [{ op: 'set_text', track_name: '字幕', segment_index: 0, text: '改过的字幕' }], dry_run: false } }));
check('patch draft', patched.ok === true && patched.patch.operations === 1, JSON.stringify(patched.patch || patched.error));
const split = parse(await request('tools/call', { name: 'opencut_patch_project', arguments: { name: 'test-opencut', operations: [
  { op: 'split_clip', track_name: '主画面', segment_index: 0, at: '1.5s' },
  { op: 'add_track', type: 'audio', name: 'BGM' },
  { op: 'set_timeline_property', width: 960, height: 540, fps: 24 },
], dry_run: false } }));
check('extended patch ops', split.ok === true && split.patch.operations === 3, JSON.stringify(split.patch || split.error));
const afterSplit = parse(await request('tools/call', { name: 'opencut_inspect_project', arguments: { name: 'test-opencut' } }));
check('extended patch readback', afterSplit.project?.tracks?.length === 3 && afterSplit.project?.tracks?.[0]?.segments?.length === 3 && afterSplit.project?.canvas?.width === 960, JSON.stringify(afterSplit.project?.tracks?.map(t => [t.name, t.segments?.length])));
const task = parse(await request('tools/call', { name: 'opencut_task', arguments: { request: '把这段口播剪紧凑，去掉停顿', sources: [c1, c2], keep_ranges: [{ start: 0, end: 2 }, { start: 6, end: 7 }], captions: [{ start: 0, end: 2, text: '保留段一' }] } }));
check('task planner', task.ok === true && task.plan.intent === 'spoken_video_cut' && task.manifest.tracks.length === 2, JSON.stringify(task.plan || task.error));
const after = parse(await request('tools/call', { name: 'opencut_inspect_project', arguments: { name: 'test-opencut' } }));
check('patch readback', after.project?.texts?.[0] === '改过的字幕', JSON.stringify(after.project?.texts));
const out = path.join(scratch, 'preview.mp4');
const rendered = parse(await request('tools/call', { name: 'opencut_render', arguments: { manifest, output: out } }));
check('render mp4', rendered.ok === true && fs.existsSync(out) && fs.statSync(out).size > 1000, JSON.stringify(rendered.render || rendered.error));
const renderedProject = parse(await request('tools/call', { name: 'opencut_render_project', arguments: { name: 'test-opencut', output: path.join(scratch, 'from-project.mp4') } }));
check('render from published draft', renderedProject.ok === true && fs.existsSync(path.join(scratch, 'from-project.mp4')), JSON.stringify(renderedProject.render || renderedProject.error));
const asrAvailable = fs.existsSync(path.join(root, 'asr', 'transcribe.js'));
if (asrAvailable) {
  const asr = parse(await request('tools/call', { name: 'opencut_transcribe', arguments: { path: path.join(root, 'tests', 'fixtures', 'zh_test.mp4') } }));
  check('local Chinese ASR with timestamps', asr.ok === true && asr.count >= 2 && asr.segments[0].start_ms >= 0, JSON.stringify(asr.segments || asr.error));
  const filler = path.join(root, 'tests', 'fixtures', 'spoken_filler.wav');
  const cleanup = parse(await request('tools/call', { name: 'opencut_spoken_cleanup', arguments: { source: filler, max_gap_ms: 700 } }));
  check('ASR spoken cleanup', cleanup.ok === true && cleanup.removals?.some(r => r.reason === 'filler') && cleanup.keep_ranges?.length >= 2, JSON.stringify(cleanup.removals || cleanup.error));
  const pkg = parse(await request('tools/call', { name: 'opencut_smart_package', arguments: { source: filler, keywords: ['公园'], max_highlights: 2, title: '口播测试' } }));
  check('ASR smart packaging', pkg.ok === true && pkg.highlights?.some(h => h.text.includes('公园')), JSON.stringify(pkg.highlights || pkg.error));
} else {
  console.log('SKIP ASR checks: local ASR assets are not installed (see docs/local-asr-setup.md)');
}
const resources = parse(await request('tools/call', { name: 'opencut_resources', arguments: { query: '叠化', category: 'transition', limit: 5 } }));
check('resource catalog', resources.ok === true && resources.items?.some(x => x.name === '叠化' && x.resource_id), JSON.stringify(resources.items?.slice(0,2) || resources.error));
const story = parse(await request('tools/call', { name: 'opencut_storyboard', arguments: { script: '开场介绍\n产品演示\n结尾引导', sources: [c1, c2], name: 'test-storyboard' } }));
check('storyboard planner', story.ok === true && story.shot_count === 3 && story.manifest.tracks.length === 2, JSON.stringify({shots:story.shot_count,tracks:story.manifest?.tracks?.length,error:story.error}));
const ttsReady = fs.existsSync(path.join(root, 'tts', 'models', 'melo-zh_en', 'model.int8.onnx')) && fs.existsSync(path.join(root, 'asr', 'sherpa-js', 'non-streaming-tts.js'));
if (ttsReady) {
  const tts = parse(await request('tools/call', { name: 'opencut_tts', arguments: { text: '你好，欢迎使用本地语音合成测试。', output: path.join(scratch, 'tts_tool.wav') } }));
  check('local TTS', tts.ok === true && tts.duration_ms > 100 && fs.existsSync(path.join(scratch, 'tts_tool.wav')), JSON.stringify(tts.duration_ms || tts.error));
} else { console.log('SKIP TTS: local model/runtime not installed'); }
const trReady = fs.existsSync(path.join(root, 'translate', 'packages', 'translate-zh_en-1_9'));
if (trReady) {
  const tr = parse(await request('tools/call', { name: 'opencut_translate', arguments: { text: '今天天气很好', from: 'zh', to: 'en' } }));
  check('offline translation', tr.ok === true && /nice day/i.test(tr.output || ''), JSON.stringify(tr.output || tr.error));
} else { console.log('SKIP translation: Argos packages not installed'); }
const bgm = parse(await request('tools/call', { name: 'opencut_bgm', arguments: { duration: 5, style: 'calm', seed: 2, output: path.join(scratch, 'bgm_tool.wav') } }));
check('procedural BGM', bgm.ok === true && bgm.duration_ms === 5000 && fs.existsSync(path.join(scratch, 'bgm_tool.wav')), JSON.stringify(bgm.duration_ms || bgm.error));
const canvas = parse(await request('tools/call', { name: 'opencut_canvas', arguments: {} }));
check('canvas tool', canvas.ok === true && /\/canvas/.test(canvas.url || ''), JSON.stringify(canvas.url || canvas.error));
const backends = parse(await request('tools/call', { name: 'opencut_aigc_backends', arguments: {} }));
check('AIGC backend contracts', backends.ok === true && Object.keys(backends.backends || {}).length === 5, JSON.stringify(Object.keys(backends.backends || {})));
const badBackend = parse(await request('tools/call', { name: 'opencut_aigc_generate', arguments: { backend: 'nope', prompt: 'x' } }));
check('AIGC rejects unknown backend', badBackend.ok === false && /unknown backend/.test(badBackend.error || ''), JSON.stringify(badBackend.error));
const listed = parse(await request('tools/call', { name: 'opencut_list_projects', arguments: {} }));
check('list drafts', listed.ok === true && listed.drafts.some(d => d.name === 'test-opencut'));

child.stdin.end();
await new Promise(r => child.on('exit', r));
if (err) console.log('SERVER STDERR:', err.slice(0, 2000));
console.log('FAILURES:', failures);
process.exit(failures ? 1 : 0);
