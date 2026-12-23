// Chunk 10 work tool: per golden request (tests/strapi/golden/requests.txt), the SQL statements
// it sends (counted from a Postgres container's statement log, `log_statement=all`) and its
// latency (p50 / p95 of N warm runs).
// Usage: node measure.mjs <base-url> <runs> [postgres-container] > out.tsv
// Without a container only the timings are measured.
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const golden = join(here, '..', '..', '..', '..', 'tests', 'strapi', 'golden');
const [base, runsArg = '20', pg] = process.argv.slice(2);
const runs = Number(runsArg);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Statements of the content API: its one query table, the token and default-locale lookups.
function statements() {
  if (!pg) return 0;
  // Postgres logs to stderr; `2>&1` gathers both streams.
  const text = execFileSync('sh', ['-c', `docker logs ${pg} 2>&1`], { encoding: 'utf8', maxBuffer: 1 << 30 });
  let n = 0;
  for (const line of text.split('\n')) {
    if (!/LOG:\s+(statement|execute)/.test(line)) continue;
    if (/strapi_rows|"api_token"|"locale_settings"/.test(line)) n++;
  }
  return n;
}

const lines = readFileSync(join(golden, 'requests.txt'), 'utf8').split('\n');
console.log(['name', 'status', 'statements', 'bytes', 'p50_ms', 'p95_ms', 'first_ms'].join('\t'));
for (const line of lines) {
  const [name, method, path, extra] = line.trim().split(/\s+/);
  if (!name || name.startsWith('#') || method !== 'GET') continue;
  const headers = {};
  if (extra?.startsWith('bearer=')) headers.authorization = `Bearer ${extra.slice(7)}`;
  await sleep(150);
  const before = statements();
  let t0 = performance.now();
  let res = await fetch(base + path, { headers });
  const body = await res.text();
  const first = performance.now() - t0;
  await sleep(300);
  const count = statements() - before;
  const times = [];
  for (let i = 0; i < runs; i++) {
    // api/strapi.yaml allows 50 requests/s per address (burst 200): stay under it, so the
    // numbers are the API's and not the limiter's.
    await sleep(25);
    t0 = performance.now();
    res = await fetch(base + path, { headers });
    await res.text();
    times.push(performance.now() - t0);
  }
  times.sort((a, b) => a - b);
  const q = (p) => times[Math.min(times.length - 1, Math.floor(p * times.length))].toFixed(1);
  console.log([name, res.status, pg ? count : '', body.length, q(0.5), q(0.95), first.toFixed(1)].join('\t'));
}
