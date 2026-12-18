import { readFileSync, writeFileSync } from 'node:fs';
import { strict as assert } from 'node:assert';

const read = (file) => readFileSync(file, 'utf8').replace(/^\uFEFF/, '');
const file = 'docs/monitor.html';
const html = read(file);
const dataTag = /<script id="results" type="application\/json">([\s\S]*?)<\/script>/;
const saved = html.match(dataTag)[1];
const check = process.argv[2] === '--check';
const sensors = check ? JSON.parse(saved).sensors : JSON.parse(read(process.argv[2]));
const loads = ['off', 'on'].map((mode) => JSON.parse(read('loadtest/local-' + mode + '.json')));

for (const [name, n, alerts] of [
  ['humidity', 3706, 338],
  ['light', 2971, 102],
  ['temperature', 4921, 405],
]) {
  const rows = sensors.filter((r) => r.sensor === name);
  assert.deepEqual(
    rows.map((r) => r.bucket),
    Array.from({ length: 30 }, (_, i) => i),
  );
  assert.equal(
    rows.reduce((sum, r) => sum + r.total, 0),
    n,
  );
  assert.equal(
    rows.reduce((sum, r) => sum + r.alerts, 0),
    alerts,
  );
  assert(rows.every((r) => r.low <= r.mean && r.mean <= r.high && r.alerts <= r.total));
}
assert.equal(sensors.length, 90);
const runs = loads.map(({ requests, sql, p95, hits, misses, samples }) => {
  const minutes = samples.filter((s) => s.second % 60 === 0);
  assert.equal(minutes.length, 10);
  assert.equal(minutes.at(-1).sql, sql);
  assert.equal(minutes.at(-1).requests, requests);
  return {
    requests,
    sql,
    p95,
    hits,
    misses,
    series: minutes.map((s, i) => s.sql - (minutes[i - 1]?.sql ?? 0)),
  };
});
const json = JSON.stringify({ sensors, runs }).replaceAll('<', '\\u003c');
if (check) assert.equal(saved, json);
else
  writeFileSync(
    file,
    html.replace(
      dataTag,
      () => '<script id="results" type="application/json">' + json + '</script>',
    ),
  );
console.log('90 sensor windows and 20 SQL intervals checked');
