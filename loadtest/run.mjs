import { setTimeout as sleep } from 'node:timers/promises';
import { writeFileSync } from 'node:fs';
const [mode = 'off', count = '4', target = 'http://127.0.0.1:8080', file] = process.argv.slice(2);
const n = Number(count),
  base = new URL(target).origin;
if (!['off', 'on'].includes(mode) || !Number.isInteger(n) || n < 1 || n > 100)
  throw Error('Use off/on and 1..100 VUs');
const times = [],
  rows = [],
  started = new Date().toISOString();
let errors = 0,
  sql = 0,
  hits = 0,
  misses = 0,
  writes = 0,
  reads = 0;
const start = performance.now(),
  elapsed = () => (performance.now() - start) / 1000;
async function request(path, body) {
  const t = performance.now();
  try {
    const r = await fetch(base + path, {
      method: body ? 'POST' : 'GET',
      headers: { 'content-type': 'application/json' },
      body: body && JSON.stringify(body),
      signal: AbortSignal.timeout(5000),
    });
    const data = await r.json();
    if (r.status !== (body ? 201 : 200)) throw Error('status ' + r.status);
    if (body) writes++;
    else reads++;
    sql += Number(r.headers.get('x-sql-queries'));
    const cache = r.headers.get('x-cache');
    if (cache === 'HIT') hits++;
    if (cache === 'MISS') misses++;
    return data;
  } catch {
    errors++;
  } finally {
    times.push(performance.now() - t);
  }
}
async function vu(i) {
  const fraction = (i + 0.5) / n;
  await sleep(180000 * fraction);
  while (elapsed() < 600 - 120 * fraction) {
    const book = await request('/books', { title: 'Algorithms ' + i, author: 'Study group' });
    if (book)
      for (let k = 0; k < 9; k++)
        await request(k % 3 === 1 ? '/books/' + book.id : '/books?cache=' + mode);
    await sleep(900);
  }
}
function sample() {
  rows.push({ second: Math.round(elapsed()), requests: times.length, errors, sql, hits });
  console.log(rows.at(-1));
}
const timer = setInterval(sample, 30000);
await Promise.all([...Array(n).keys()].map(vu));
await sleep(Math.max(0, 600000 - elapsed() * 1000));
clearInterval(timer);
sample();
const seconds = elapsed();
times.sort((a, b) => a - b);
const percentile = (p) => +times[Math.ceil(p * times.length) - 1].toFixed(2);
const report = {
  started,
  seconds: +seconds.toFixed(2),
  mode,
  users: n,
  requests: times.length,
  writes,
  reads,
  errors,
  errorPct: (100 * errors) / times.length,
  rps: +(times.length / seconds).toFixed(2),
  p50: percentile(0.5),
  p95: percentile(0.95),
  p99: percentile(0.99),
  sql,
  sqlPerSec: +(sql / seconds).toFixed(2),
  hits,
  misses,
  hitPct: hits + misses ? +((100 * hits) / (hits + misses)).toFixed(2) : 0,
};
console.log(report);
if (file) writeFileSync(file, JSON.stringify({ ...report, samples: rows }, null, 2) + '\n');
if (errors) process.exitCode = 1;
