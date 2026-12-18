import { test } from 'node:test';
import assert from 'node:assert/strict';
import { anomaly, filters, receive, validate } from '../lab3/functions/core.mjs';
const sample = {
  sensor_id: 'temp-1',
  sensor_type: 'temperature',
  unit: 'C',
  value: 23,
  location: { lat: 49.84, lon: 24.03 },
  measured_at: '2026-12-18T14:00:00Z',
};
process.env.API_KEY = crypto.randomUUID();
const event = { headers: { 'x-api-key': process.env.API_KEY }, body: JSON.stringify(sample) };
test('accept a valid message and return its queue id', async () => {
  const r = await receive(event, (s) => {
    assert.deepEqual(JSON.parse(s), sample);
    return 'abc';
  });
  assert.equal(r.statusCode, 202);
  assert.equal(JSON.parse(r.body).message_id, 'abc');
});
test('reject missing key before queueing', async () =>
  assert.equal((await receive({})).statusCode, 403));
test('reject malformed JSON', async () =>
  assert.equal((await receive({ ...event, body: '{' })).statusCode, 400));
test('validate sensor, UTC, coordinates and unit', () => {
  for (const [k, v] of Object.entries({
    sensor_id: '',
    sensor_type: 'wind',
    unit: 'F',
    value: '4',
    location: { lat: -94, lon: 0 },
    measured_at: '2026-02-30T00:00:00Z',
  }))
    assert.equal(validate({ ...sample, [k]: v }), k);
});
test('detect different ranges', () => {
  for (const [sensor_type, value] of [
    ['temperature', 44],
    ['humidity', 99],
    ['light', -1],
  ]) {
    assert.equal(anomaly({ sensor_type, value }), true);
    assert.equal(anomaly({ sensor_type, value: 30 }), false);
  }
});
test('history bounds', () => {
  assert.equal(filters('t1', { limit: 101 }), null);
  assert.equal(filters('t1', { from: '2026-01-10T00:00:00Z', to: '2026-01-01T00:00:00Z' }), null);
  assert.deepEqual(filters('t1'), ['t1', null, null, 20]);
});
