// Print the merged key tree of golden answers: which attributes each level carries.
// Usage: node shape.mjs <fixture.json>...   (work tool for chunk 10; reads only the fixtures)
import { readFileSync } from 'node:fs';

const isMedia = (v) => v && typeof v === 'object' && !Array.isArray(v) && 'mime' in v && 'url' in v;
function merge(tree, v) {
  const items = Array.isArray(v) ? v : [v];
  for (const it of items) {
    if (!it || typeof it !== 'object' || Array.isArray(it)) continue;
    if (isMedia(it)) { tree.__media = true; continue; }
    let target = tree;
    if (it.__component) target = (tree['<' + it.__component + '>'] ??= { __kinds: new Set(['zone item']) });
    for (const [k, x] of Object.entries(it)) {
      const tree = target;
      const t = (tree[k] ??= { __kinds: new Set() });
      t.__kinds.add(x === null ? 'null' : Array.isArray(x) ? 'array' : typeof x);
      if (k === '__component') t.__values = (t.__values ?? new Set()).add(x);
      if (x && typeof x === 'object' && k !== 'content' && k !== 'structuredData' && k !== 'formats') merge(t, x);
    }
  }
}
function print(tree, ind = '') {
  for (const [k, t] of Object.entries(tree)) {
    if (k.startsWith('__')) continue;
    const kinds = [...t.__kinds].join('|');
    if (k.startsWith('<')) { console.log(ind + k); print(t, ind + '  '); continue; }
    const sub = Object.keys(t).filter((x) => !x.startsWith('__'));
    const NONSCALAR = ['image', 'metaImage', 'images', 'product', 'logo', 'CTA', 'user', 'form', 'section', 'link', 'logos', 'products', 'articles', 'plans', 'categories', 'faqs', 'testimonials', 'localizations', 'seo', 'navbar', 'footer'];
    if (!sub.length && !t.__media && !kinds.includes('object') && !kinds.includes('array') && !NONSCALAR.includes(k)) continue;
    console.log(`${ind}${k} [${kinds}]${t.__media ? ' MEDIA' : ''}${t.__values ? ' ' + [...t.__values].join(',') : ''}`);
    print(t, ind + '  ');
  }
}
const root = {};
for (const f of process.argv.slice(2)) merge(root, JSON.parse(readFileSync(f, 'utf8')).body.data);
print(root);
