import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const name = process.argv[2] ?? 'local';
if (!['aws', 'local'].includes(name)) throw Error('Choose local or aws');
const totals = [
  'mode,started_utc,users,seconds,requests,errors,error_pct,rps,p50_ms,p95_ms,p99_ms,sql,sql_per_second,hits,misses,hit_pct',
];
const history = ['mode,from_s,to_s,requests,errors,sql,hits'];
let users;
for (const mode of ['off', 'on']) {
  const r = JSON.parse(readFileSync('loadtest/' + name + '-' + mode + '.json', 'utf8'));
  assert.equal(r.mode, mode);
  users ??= r.users;
  assert.equal(r.users, users, 'Both tests must have the same number of users');
  assert.ok(r.seconds >= 600 && r.seconds <= 900);
  assert.equal(r.writes + r.reads + r.errors, r.requests);
  assert.ok(r.p50 <= r.p95 && r.p95 <= r.p99);
  let last = { second: 0, requests: 0, errors: 0, sql: 0, hits: 0 };
  for (const s of r.samples) {
    const delta = ['requests', 'errors', 'sql', 'hits'].map((k) => s[k] - last[k]);
    assert.ok(s.second >= last.second && delta.every((d) => d >= 0));
    if (s.second > last.second || delta.some(Boolean))
      history.push([mode, last.second, s.second, ...delta].join(','));
    last = s;
  }
  for (const k of ['requests', 'errors', 'sql', 'hits']) assert.equal(last[k], r[k]);
  totals.push(
    [
      mode,
      r.started,
      r.users,
      r.seconds,
      r.requests,
      r.errors,
      r.errorPct,
      r.rps,
      r.p50,
      r.p95,
      r.p99,
      r.sql,
      r.sqlPerSec,
      r.hits,
      r.misses,
      mode === 'on' ? r.hitPct : '',
    ].join(','),
  );
}
mkdirSync('results', { recursive: true });
for (const [key, lines] of Object.entries({ summary: totals, history })) {
  const path = 'results/' + name + '-' + key + '.csv';
  const csv = lines.join('\n') + '\n';
  if (process.argv.includes('--check'))
    assert.equal(readFileSync(path, 'utf8').replaceAll('\r\n', '\n'), csv);
  else writeFileSync(path, csv);
  console.log(path, lines.length - 1, 'rows');
}
