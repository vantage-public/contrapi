// PARKED (chunk 10, not run yet): replay the golden requests against contrapi and compare.
// Usage: node agents/chunks/10-rest-api/scenarios/strapi_contract.mjs <base-url> [name-prefix]
// Allowed differences: notes/contract-tests.md. Node 22+, no packages.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const fixtures = join(here, '..', 'fixtures');
const [base, prefix = ''] = process.argv.slice(2);
if (!base) { console.error('usage: strapi_contract.mjs <base-url> [name-prefix]'); process.exit(2); }

// Until chunk 08 (media) and 03 (relations) land, these are allowed to differ.
const MEDIA_BUILT = process.env.MEDIA_BUILT === '1';
const RELATIONS_BUILT = process.env.RELATIONS_BUILT === '1';
const TS = new Set(['createdAt', 'updatedAt', 'publishedAt']);
const isMedia = (v) => v && typeof v === 'object' && !Array.isArray(v) && 'mime' in v && 'url' in v;

function normalise(v, allowed, key = '') {
  if (Array.isArray(v)) return v.map((x) => normalise(x, allowed, key));
  if (v === null || typeof v !== 'object') {
    if (TS.has(key) && typeof v === 'string') { allowed.add('ts'); return '<ts>'; }
    if (key === 'id' && Number.isInteger(v)) return '<id>';
    return v;
  }
  if (!MEDIA_BUILT && isMedia(v)) { allowed.add('media'); return '<media>'; }
  const out = {};
  for (const [k, x] of Object.entries(v)) out[k] = normalise(x, allowed, k);
  return out;
}

function diff(a, b, path, out) {
  if (out.length > 5) return;
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) out.push(`${path}: expected ${a.length} items, got ${b.length}`);
    for (let i = 0; i < Math.min(a.length, b.length); i++) diff(a[i], b[i], `${path}[${i}]`, out);
    return;
  }
  if (a && b && typeof a === 'object' && typeof b === 'object') {
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
      if (!(k in b)) out.push(`${path}.${k}: missing`);
      else if (!(k in a)) out.push(`${path}.${k}: unexpected`);
      else diff(a[k], b[k], `${path}.${k}`, out);
    }
    return;
  }
  if (JSON.stringify(a) !== JSON.stringify(b)) {
    out.push(`${path}: expected ${JSON.stringify(a)?.slice(0, 80)} got ${JSON.stringify(b)?.slice(0, 80)}`);
  }
}

// Before 03, a relation our side answers as null / [] is accepted for whatever Strapi sent.
function acceptRelationGaps(golden, ours, allowed) {
  if (RELATIONS_BUILT || !golden || !ours || typeof golden !== 'object' || typeof ours !== 'object') return;
  for (const k of Object.keys(golden)) {
    const g = golden[k], o = ours[k];
    const empty = o === null || (Array.isArray(o) && o.length === 0);
    const looksRelation = (x) => x && typeof x === 'object' && ('documentId' in (Array.isArray(x) ? x[0] ?? {} : x));
    if (empty && looksRelation(g)) { golden[k] = o; allowed.add('waits for 03'); continue; }
    if (Array.isArray(g) && Array.isArray(o)) g.forEach((x, i) => acceptRelationGaps(x, o[i], allowed));
    else acceptRelationGaps(g, o, allowed);
  }
}

const lines = readFileSync(join(fixtures, 'requests.txt'), 'utf8').split('\n');
let failed = 0, passed = 0;
for (const line of lines) {
  const [name, method, path, extra] = line.trim().split(/\s+/);
  if (!name || name.startsWith('#') || !name.startsWith(prefix)) continue;
  const golden = JSON.parse(readFileSync(join(fixtures, `${name}.json`), 'utf8'));
  const headers = { 'content-type': 'application/json' };
  if (extra?.startsWith('bearer=')) headers.authorization = `Bearer ${extra.slice(7)}`;
  const res = await fetch(base + path, { method, headers });
  const text = await res.text();
  let body; try { body = JSON.parse(text); } catch { body = text; }
  const allowed = new Set();
  const problems = [];
  if (res.status !== golden.status) problems.push(`status: expected ${golden.status} got ${res.status}`);
  if (name === 'core-testimonials-limit-all') { allowed.add('limit=-1'); }
  else if (golden.body !== undefined) {
    const g = normalise(structuredClone(golden.body), allowed);
    const o = normalise(body, allowed);
    acceptRelationGaps(g, o, allowed);
    diff(g, o, '$', problems);
  }
  if (problems.length) { failed++; console.log(`FAIL ${name}\n  ${problems.join('\n  ')}`); }
  else { passed++; console.log(`PASS ${name}${allowed.size ? ` (allowed: ${[...allowed].join(', ')})` : ''}`); }
}
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
