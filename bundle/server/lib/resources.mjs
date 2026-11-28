import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FILE = path.join(HERE, '..', 'data', 'resources.json');
let cache;

export function loadCatalog() {
  if (!cache) cache = JSON.parse(fs.readFileSync(FILE, 'utf8'));
  return cache;
}

export const CATEGORIES = ['transition', 'filter', 'font', 'video_intro', 'video_effect'];

export function findResources(query = '', category = 'all', limit = 20) {
  const cat = loadCatalog().categories;
  const categories = category === 'all' ? CATEGORIES : [category];
  if (categories.some(c => !cat[c])) throw new Error('unknown resource category: ' + category);
  const q = String(query).trim().toLowerCase();
  const out = [];
  for (const c of categories) {
    for (const item of cat[c].items) {
      if (q && !item.name.toLowerCase().includes(q) && !item.key.toLowerCase().includes(q)) continue;
      out.push({ category: c, ...item });
      if (out.length >= limit) return { count: out.length, truncated: true, items: out };
    }
  }
  return { count: out.length, truncated: false, items: out };
}

export function resolveResource(name, category) {
  if (!name) return null;
  const exact = findResources(String(name), category, 1);
  if (exact.items.length) return exact.items[0];
  const q = String(name).trim().toLowerCase();
  for (const item of findResources(q, category, 50).items) {
    if (item.name.toLowerCase() === q || item.key.toLowerCase() === q) return item;
  }
  return null;
}
