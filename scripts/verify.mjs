import assert from 'node:assert/strict';
import { setTimeout as sleep } from 'node:timers/promises';
const base = process.env.BASE_URL || 'http://127.0.0.1:8090';
const headers = { 'x-api-key': process.env.API_KEY, 'content-type': 'application/json' };
const send = (data, h = headers) =>
  fetch(base + '/ingest', { method: 'POST', headers: h, body: JSON.stringify(data) });
const now = new Date();
const msg = {
  sensor_id: 'test-1',
  sensor_type: 'temperature',
  value: 42,
  unit: 'C',
  location: { lat: 49.84, lon: 24.03 },
  measured_at: now.toISOString(),
};
assert.equal((await send(msg, {})).status, 403);
assert.equal((await send({ ...msg, unit: 'm' })).status, 400);
assert.equal((await send(msg)).status, 202);
assert.equal((await send(msg)).status, 202);
const later = new Date(+now + 1000).toISOString();
assert.equal((await send({ ...msg, value: 20, measured_at: later })).status, 202);
await sleep(base.startsWith('https:') ? 15000 : 1000);
const path = base + '/sensors/test-1/history?from=' + msg.measured_at + '&to=' + later;
const data = await (await fetch(path, { headers })).json();
assert.deepEqual(
  data.map((x) => [x.value, x.anomaly]),
  [
    [20, false],
    [42, true],
  ],
);
assert.equal((await fetch(path + '&limit=0', { headers })).status, 400);
assert.equal((await (await fetch(path + '&limit=1', { headers })).json()).length, 1);
console.log(
  JSON.stringify(
    { rejectedKey: 403, badUnit: 400, accepted: 3, unique: data.length, history: data },
    null,
    2,
  ),
);
