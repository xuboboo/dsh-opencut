import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defaultDraftRoot, defaultWorkRoot, ensureDir, safeName } from '../bundle/server/lib/util.mjs';
import { buildDraft, listDrafts, inspectDraft } from '../bundle/server/lib/draft.mjs';
import { renderPreview } from '../bundle/server/lib/render.mjs';
import { planTask } from '../bundle/server/lib/task.mjs';
import { planSpokenCleanup, planSmartPackage } from '../bundle/server/lib/automation.mjs';
import { planStoryboard } from '../bundle/server/lib/storyboard.mjs';
import canvasHtml from './canvas.mjs';

const PORT = Number(process.env.OPENCUT_SAAS_PORT || 8790);
const TOKEN = process.env.OPENCUT_SAAS_TOKEN || '';
const draftRoot = process.env.JIANYING_DRAFT_ROOT || defaultDraftRoot();
const renderDir = path.join(defaultWorkRoot(), 'saas-renders');
ensureDir(renderDir);

const htmlLines = [
'<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">',
'<meta name="viewport" content="width=device-width,initial-scale=1"><title>dsh-opencut SaaS</title>',
'<style>body{font-family:system-ui,"Microsoft YaHei",sans-serif;background:#0f1420;color:#e7ecf5;margin:0;padding:24px}',
'h1{font-size:22px;margin:0 0 6px}.sub{color:#8fa3c4;margin:0 0 20px}',
'.card{background:#182234;border:1px solid #2a3a57;border-radius:12px;padding:20px;max-width:840px}',
'label{display:block;margin:12px 0 4px;color:#b9c8e0;font-size:14px}',
'input,textarea{width:100%;box-sizing:border-box;background:#0d1423;border:1px solid #33456a;color:#e7ecf5;border-radius:8px;padding:10px}',
'textarea{min-height:90px}button{margin-top:16px;background:#4d7cff;color:#fff;border:0;border-radius:8px;padding:10px 18px;cursor:pointer}',
'button.alt{background:#263754;margin-left:8px}pre{background:#0d1423;border:1px solid #2a3a57;border-radius:8px;padding:12px;overflow:auto;max-height:320px;font-size:12px}',
'.row{display:grid;grid-template-columns:1fr 1fr;gap:12px}</style></head><body>',
'<h1>dsh-opencut · 剪映工作台</h1><p class="sub">生成剪映草稿、渲染带字幕 MP4。本服务默认只监听 127.0.0.1。</p>',
'<div class="card"><label>草稿名称</label><input id="name" value="saas-demo">',
'<div class="row"><div><label>画布宽</label><input id="w" value="1280"></div><div><label>画布高</label><input id="h" value="720"></div></div>',
'<label>视频素材绝对路径（每行一个）</label><textarea id="sources"></textarea>',
'<label>一句话需求（可选，用于自动判断意图）</label><textarea id="request" style="min-height:60px"></textarea>',
'<label>保留区间 JSON（可选，口播去水词必需；例：[{"start":0,"end":2}]）</label><textarea id="ranges" style="min-height:60px"></textarea>',
'<label>字幕文本（每行一条）</label><textarea id="texts"></textarea>',
'<button onclick="build()">生成草稿</button><button class="alt" onclick="smart()">一句话任务</button><button class="alt" onclick="cleanup()">口播去水词</button><button class="alt" onclick="pack()">智能包装</button><button class="alt" onclick="render()">渲染 MP4</button><button class="alt" onclick="projects()">列出草稿</button>',
'<pre id="out">结果会显示在这里</pre></div><script>',
'function manifest(){',
' var src=document.getElementById("sources").value.split(/\n/).map(function(x){return x.trim()}).filter(Boolean);',
' var txt=document.getElementById("texts").value.split(/\n/).map(function(x){return x.trim()}).filter(Boolean);',
' var seg=src.map(function(s,i){return {source:s,start:(i*3)+"s",duration:"3s"}});',
' var cap=txt.map(function(t,i){return {text:t,start:(i*3)+"s",duration:"3s",style:{size:6,color:[1,1,1],border:{color:[0,0,0],width:10}}}});',
' return {draft:{name:document.getElementById("name").value,width:+document.getElementById("w").value,height:+document.getElementById("h").value,fps:30},tracks:[{type:"video",name:"主画面",segments:seg},{type:"text",name:"字幕",segments:cap}]};',
'}',
'async function call(url,body){var r=await fetch(url,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(body)});var j=await r.json();document.getElementById("out").textContent=JSON.stringify(j,null,2);return j;}',
'function build(){return call("/api/build",{manifest:manifest(),publish:true});}',
'async function smart(){var raw=document.getElementById("ranges").value.trim();var ranges=raw?JSON.parse(raw):null;var body={request:document.getElementById("request").value,sources:document.getElementById("sources").value.split(/\n/).map(function(x){return x.trim()}).filter(Boolean),keep_ranges:ranges,publish:true,render:false};var r=await fetch("/api/task",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(body)});var j=await r.json();document.getElementById("out").textContent=JSON.stringify(j,null,2);}',
'function render(){return call("/api/render",{manifest:manifest()});}',
'async function projects(){var r=await fetch("/api/projects");document.getElementById("out").textContent=JSON.stringify(await r.json(),null,2);}',
'function firstSource(){return document.getElementById("sources").value.split(/\n/).map(function(x){return x.trim()}).filter(Boolean)[0];}',
'async function cleanup(){var body={source:firstSource(),max_gap_ms:700,publish:true};var r=await fetch("/api/cleanup",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(body)});document.getElementById("out").textContent=JSON.stringify(await r.json(),null,2);}',
'async function pack(){var body={source:firstSource(),title:document.getElementById("request").value.slice(0,20)||"标题",keywords:document.getElementById("request").value.split(/[，,\s]+/).filter(Boolean),publish:true};var r=await fetch("/api/package",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(body)});document.getElementById("out").textContent=JSON.stringify(await r.json(),null,2);}',
'</script></body></html>'
];

function json(res, code, obj) { res.writeHead(code, { 'content-type': 'application/json; charset=utf-8' }); res.end(JSON.stringify(obj)); }
function authorized(req) { return !TOKEN || req.headers.authorization === 'Bearer ' + TOKEN; }
async function body(req) { let b = ''; for await (const c of req) b += c; if (b.length > 4 * 1024 * 1024) throw new Error('body too large'); return JSON.parse(b || '{}'); }

http.createServer(async (req, res) => {
  try {
    if (req.url === '/' || req.url === '/index.html') { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end(htmlLines.join('\n')); return; }
    if (req.url === '/canvas' || req.url === '/canvas.html') { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end(canvasHtml); return; }
    if (req.url === '/vendor/konva.min.js') { const file = path.join(path.dirname(fileURLToPath(import.meta.url)), 'vendor', 'konva.min.js'); if (!fs.existsSync(file)) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'content-type': 'application/javascript; charset=utf-8' }); fs.createReadStream(file).pipe(res); return; }
    if (!authorized(req)) { json(res, 401, { ok: false, error: 'unauthorized' }); return; }
    if (req.url === '/api/projects') { json(res, 200, { ok: true, drafts: listDrafts(draftRoot) }); return; }
    if (req.method !== 'POST') { json(res, 405, { ok: false, error: 'POST required' }); return; }
    const input = await body(req);
    if (req.url === '/api/build') {
      const out = buildDraft(input.manifest, { draftRoot: input.publish ? draftRoot : path.join(defaultWorkRoot(), 'saas-staging'), allowReplace: Boolean(input.allow_replace) });
      json(res, 200, { ok: true, draft: out }); return;
    }
    if (req.url === '/api/task') {
      const planned = await planTask(input, {});
      const out = { ok: true, plan: { intent: planned.intent, notes: planned.notes, duration_estimate_us: planned.duration_estimate_us } };
      if (input.publish) out.draft = buildDraft(planned.manifest, { draftRoot: input.publish === 'staging' ? path.join(defaultWorkRoot(), 'saas-staging') : draftRoot, allowReplace: Boolean(input.allow_replace) });
      else out.manifest = planned.manifest;
      if (input.render) out.render = renderPreview(planned.manifest, { output: path.join(renderDir, safeName(planned.manifest.draft.name) + '-' + Date.now() + '.mp4') });
      json(res, 200, out); return;
    }
    if (req.url === '/api/cleanup') {
      const plan = planSpokenCleanup(input, {});
      const out = { ok: true, removals: plan.removals, keep_ranges: plan.keep_ranges, removed_ms: plan.removed_ms, notes: plan.notes };
      if (input.publish) out.draft = buildDraft(plan.manifest, { draftRoot, allowReplace: Boolean(input.allow_replace) });
      else out.manifest = plan.manifest;
      json(res, 200, out); return;
    }
    if (req.url === '/api/package') {
      const plan = planSmartPackage(input, {});
      const out = { ok: true, highlights: plan.highlights, notes: plan.notes };
      if (input.publish) out.draft = buildDraft(plan.manifest, { draftRoot, allowReplace: Boolean(input.allow_replace) });
      else out.manifest = plan.manifest;
      json(res, 200, out); return;
    }
    if (req.url === '/api/canvas/build') {
      const plan = planStoryboard({ script: (input.shots || []).map(s => s.text).join('\n'), shots: input.shots, name: input.name || 'canvas-storyboard' });
      const out = { ok: true, shot_count: plan.shot_count, duration_s: plan.duration_s };
      if (input.publish) out.draft = buildDraft(plan.manifest, { draftRoot, allowReplace: Boolean(input.allow_replace) });
      else out.manifest = plan.manifest;
      json(res, 200, out); return;
    }
    if (req.url === '/api/inspect') { json(res, 200, { ok: true, project: inspectDraft(draftRoot, input.name) }); return; }
    if (req.url === '/api/render') {
      const out = renderPreview(input.manifest, { output: path.join(renderDir, safeName(input.manifest?.draft?.name || 'saas') + '-' + Date.now() + '.mp4') });
      json(res, 200, { ok: true, render: out, download: '/out/' + path.basename(out.output) }); return;
    }
    if (req.url.startsWith('/out/')) {
      const file = path.join(renderDir, path.basename(req.url.slice(5)));
      if (!fs.existsSync(file)) { json(res, 404, { ok: false, error: 'not found' }); return; }
      res.writeHead(200, { 'content-type': 'video/mp4' }); fs.createReadStream(file).pipe(res); return;
    }
    json(res, 404, { ok: false, error: 'unknown route' });
  } catch (e) { json(res, 400, { ok: false, error: e.message || String(e) }); }
}).listen(PORT, '127.0.0.1', () => console.log('dsh-opencut SaaS listening on http://127.0.0.1:' + PORT));
