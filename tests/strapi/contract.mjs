// Contract tests of the Strapi-compatible API (chunk 10): replay every golden request against
// contrapi and compare with the answer the reference Strapi gave (tests/strapi/golden/, captured by
// golden/capture.sh). No reference Strapi is needed: the golden files are committed.
// Usage: node tests/strapi/contract.mjs <base-url> [name-prefix]
//   MEDIA_ADDRESSES=absent  the stack's files have no public addresses (CI: no bucket), so file
//                           `url` and `formats` are not compared
// Allowed differences: agents/chunks/10-rest-api/notes/contract-tests.md. Node 22+, no packages.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const fixtures = join(here, 'golden');
const [base, prefix = ''] = process.argv.slice(2);
if (!base) { console.error('usage: contract.mjs <base-url> [name-prefix]'); process.exit(2); }

const ADDRESSES_ABSENT = process.env.MEDIA_ADDRESSES === 'absent';
const TS = new Set(['createdAt', 'updatedAt', 'publishedAt']);
const isMedia = (v) => v && typeof v === 'object' && !Array.isArray(v) && 'hash' in v && 'url' in v;
// A file's address: Strapi's local provider sends `/uploads/<key>`, contrapi the bucket's full
// address. Compared by the stored file name (the last segment).
const isAddress = (s) => typeof s === 'string' && (s.startsWith('/uploads/') || /^https?:\/\//.test(s));
const lastSegment = (s) => s.slice(s.lastIndexOf('/') + 1);

function normalise(v, allowed, key = '', inMedia = false) {
  if (Array.isArray(v)) return v.map((x) => normalise(x, allowed, key, inMedia));
  if (v === null || typeof v !== 'object') {
    if (TS.has(key) && typeof v === 'string') { allowed.add('ts'); return '<ts>'; }
    if (key === 'id' && Number.isInteger(v)) return '<id>';
    if (key === 'url' && ADDRESSES_ABSENT && (v === null || isAddress(v))) { allowed.add('media addresses absent'); return '<absent>'; }
    if (key === 'url' && isAddress(v)) { allowed.add('media address'); return `<file>/${lastSegment(v)}`; }
    return v;
  }
  const media = isMedia(v);
  const out = {};
  for (const [k, x] of Object.entries(v)) {
    if (media && ADDRESSES_ABSENT && (k === 'url' || k === 'formats')) { allowed.add('media addresses absent'); out[k] = '<absent>'; continue; }
    out[k] = normalise(x, allowed, k, inMedia || media);
  }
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

// Strapi links rows, so its seed has links across locales: an English category listing the
// French row of an article beside the English one, a French pricing block listing English plans.
// Chunk 03 stores a link by document and reads the target in the entry's locale
// (agents/chunks/03-relations/notes/storage.md, "Seed": the cross-locale copies were dropped).
// In a related list, a golden item in another locale than its entry's is therefore expected as
// the entry-locale row of the same document: dropped when the list already has that row, else
// matched by documentId and locale, and dropped when the document has no row in that locale and
// version (a French article linked from an English category, never published in English).
// Nothing else about such an item is compared.
const isRelationItem = (x) => x && typeof x === 'object' && !Array.isArray(x) && 'documentId' in x && !isMedia(x);
function acceptCrossLocaleLinks(golden, ours, allowed, locale = undefined) {
  if (!golden || !ours || typeof golden !== 'object' || typeof ours !== 'object') return;
  if (Array.isArray(golden)) {
    if (Array.isArray(ours)) golden.forEach((x, i) => acceptCrossLocaleLinks(x, ours[i], allowed, locale));
    return;
  }
  const here = typeof golden.locale === 'string' ? golden.locale : locale;
  for (const k of Object.keys(golden)) {
    const g = golden[k], o = ours[k];
    if (k !== 'localizations' && here && Array.isArray(g) && Array.isArray(o) && g.some(isRelationItem)) {
      const other = (x) => isRelationItem(x) && typeof x.locale === 'string' && x.locale !== here;
      if (g.some(other)) {
        const out = [];
        for (const x of g) {
          if (!other(x)) { out.push(x); continue; }
          allowed.add('cross-locale link (Strapi seed)');
          if (g.some((y) => y.documentId === x.documentId && y.locale === here)) continue;
          const mine = o.find((y) => y?.documentId === x.documentId && y?.locale === here);
          if (mine) out.push(mine);
        }
        golden[k] = out;
      }
    }
    acceptCrossLocaleLinks(golden[k], o, allowed, here);
  }
}

const lines = readFileSync(join(fixtures, 'requests.txt'), 'utf8').split('\n');
let failed = 0, passed = 0;
const allowedCount = {};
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
  if (name === 'core-testimonials-limit-all') {
    // Strapi answers one row for limit=-1 (a bug); contrapi every row up to 100.
    allowed.add('limit=-1');
    if (!Array.isArray(body?.data) || body.data.length <= 1) problems.push('limit=-1: expected every row');
  } else if (golden.body !== undefined) {
    const g = normalise(structuredClone(golden.body), allowed);
    const o = normalise(body, allowed);
    acceptCrossLocaleLinks(g, o, allowed);
    diff(g, o, '$', problems);
  }
  for (const a of allowed) allowedCount[a] = (allowedCount[a] ?? 0) + 1;
  if (problems.length) { failed++; console.log(`FAIL ${name}\n  ${problems.join('\n  ')}`); }
  else { passed++; console.log(`PASS ${name}${allowed.size ? ` (allowed: ${[...allowed].join(', ')})` : ''}`); }
}
console.log(`\n${passed} passed, ${failed} failed`);
console.log(`allowed differences: ${Object.entries(allowedCount).map(([k, n]) => `${k} ×${n}`).join(', ') || 'none'}`);
process.exit(failed ? 1 : 0);
