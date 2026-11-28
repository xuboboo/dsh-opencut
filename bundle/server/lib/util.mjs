import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export const SEC = 1_000_000;

export function uid() { return crypto.randomUUID().replace(/-/g, ''); }

export function parseTime(value, field = 'time') {
  if (value === undefined || value === null) return 0;
  if (typeof value === 'number') {
    if (!Number.isFinite(value) || value < 0) throw new Error(field + ' must be a non-negative number');
    return Math.round(value * SEC);
  }
  if (typeof value !== 'string') throw new Error(field + ' must be a number or time string');
  const s = value.trim();
  let m = s.match(/^(\d+(?:\.\d+)?)\s*ms$/i);
  if (m) return Math.round(Number(m[1]) * 1000);
  m = s.match(/^(\d+(?:\.\d+)?)\s*s$/i);
  if (m) return Math.round(Number(m[1]) * SEC);
  m = s.match(/^(\d+):(\d{1,2}):(\d{1,2})(?:\.(\d{1,6}))?$/);
  if (m) {
    const us = Number(m[4] || 0) * Math.pow(10, 6 - (m[4] || '').length);
    return ((Number(m[1]) * 3600) + (Number(m[2]) * 60) + Number(m[3])) * SEC + us;
  }
  m = s.match(/^(\d+):(\d{1,2})(?:\.(\d{1,6}))?$/);
  if (m) {
    const us = Number(m[3] || 0) * Math.pow(10, 6 - (m[3] || '').length);
    return ((Number(m[1]) * 60) + Number(m[2])) * SEC + us;
  }
  if (/^\d+(?:\.\d+)?$/.test(s)) return Math.round(Number(s) * SEC);
  throw new Error(field + ' has unsupported format: ' + value);
}

export function ensureDir(dir) { fs.mkdirSync(dir, { recursive: true }); return dir; }

export function readJson(file) { return JSON.parse(fs.readFileSync(file, 'utf8')); }

export function writeJsonAtomic(file, obj) {
  ensureDir(path.dirname(file));
  const tmp = file + '.tmp-' + process.pid + '-' + Date.now();
  fs.writeFileSync(tmp, JSON.stringify(obj, null, 2), 'utf8');
  fs.renameSync(tmp, file);
}

export function resolveExisting(p, label = 'path') {
  if (typeof p !== 'string' || !p.trim()) throw new Error(label + ' is required');
  const abs = path.resolve(p);
  if (!fs.existsSync(abs)) throw new Error(label + ' does not exist: ' + abs);
  return abs;
}

export function safeName(name) {
  if (typeof name !== 'string' || !name.trim()) throw new Error('name is required');
  const cleaned = name.trim().replace(/[\\/:*?"<>|]/g, '_').replace(/^\.+/, '');
  if (!cleaned) throw new Error('name is invalid');
  return cleaned.slice(0, 120);
}

export function findJianying(explicit) {
  if (explicit && fs.existsSync(explicit)) return path.resolve(explicit);
  const candidates = [
    process.env.JIANYING_EXE,
    'D:\\ai-tool\\JianyingPro\\11.8.0.14778\\JianyingPro.exe',
  ].filter(Boolean);
  const local = path.join(process.env.LOCALAPPDATA || '', 'JianyingPro', 'User Data');
  if (fs.existsSync(local)) {
    for (const entry of fs.readdirSync(local, { withFileTypes: true })) {
      // version folders are usually under the install dir, not user data
    }
  }
  const roots = ['D:\\ai-tool\\JianyingPro'];
  for (const r of roots) {
    if (!fs.existsSync(r)) continue;
    const versions = fs.readdirSync(r, { withFileTypes: true })
      .filter(d => d.isDirectory() && /^\d+\.\d+\.\d+\.\d+$/.test(d.name))
      .map(d => d.name).sort().reverse();
    for (const v of versions) {
      const exe = path.join(r, v, 'JianyingPro.exe');
      if (fs.existsSync(exe)) { candidates.unshift(exe); break; }
    }
  }
  for (const c of candidates) if (fs.existsSync(c)) return path.resolve(c);
  return null;
}

export function findTool(name, explicit) {
  if (explicit && fs.existsSync(explicit)) return path.resolve(explicit);
  const exe = findJianying();
  if (exe) {
    const p = path.join(path.dirname(exe), name);
    if (fs.existsSync(p)) return p;
  }
  return null;
}

export function defaultDraftRoot() {
  return process.env.JIANYING_DRAFT_ROOT
    || path.join(process.env.LOCALAPPDATA || '', 'JianyingPro', 'User Data', 'Projects', 'com.lveditor.draft');
}

export function defaultWorkRoot() {
  return process.env.OPENCUT_WORK_ROOT || path.join(process.cwd(), '.opencut');
}

export function truncate(text, n = 4000) {
  if (typeof text !== 'string') return text;
  return text.length > n ? text.slice(0, n) + ' …[truncated ' + (text.length - n) + ' chars]' : text;
}
