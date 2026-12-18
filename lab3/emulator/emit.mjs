import { setTimeout as sleep } from 'node:timers/promises';
const env = process.env;
const url = new URL('/ingest', env.BASE_URL || 'http://127.0.0.1:8090');
const duration = Number(env.SECONDS_TO_RUN || 300);
const sensors = [
  ['temp-1', 'temperature', 'C', Number(env.TEMP_MS || 60), 4, 40],
  ['humid-1', 'humidity', '%', Number(env.HUMID_MS || 80), 15, 98],
  ['light-1', 'light', 'lx', Number(env.LIGHT_MS || 100), 0, 125000],
];
if (
  !env.API_KEY ||
  !Number.isInteger(duration) ||
  duration < 1 ||
  duration > 600 ||
  sensors.some((s) => !Number.isInteger(s[3]) || s[3] < 20 || s[3] > 100)
)
  throw Error('Set API_KEY, duration 1..600 s, intervals 20..100 ms');
// Keep sensor time increasing even if the operating system adjusts its clock.
const origin = Date.now() - performance.now();
const end = performance.now() + duration * 1000;
const stats = { sent: 0, errors: 0, counts: {} };
async function run([sensor_id, sensor_type, unit, period, min, max]) {
  if (env.SENSOR_SET) sensor_id = sensor_id.replace(/1$/, env.SENSOR_SET);
  const pending = new Set();
  stats.counts[sensor_id] = 0;
  while (performance.now() < end) {
    const start = performance.now();
    const body = JSON.stringify({
      sensor_id,
      sensor_type,
      value: +(min + Math.random() * (max - min)).toFixed(2),
      unit,
      location: { lat: 49.84, lon: 24.03 },
      measured_at: new Date(origin + start).toISOString(),
    });
    const job = fetch(url, {
      method: 'POST',
      headers: { 'x-api-key': env.API_KEY, 'content-type': 'application/json' },
      body,
      signal: AbortSignal.timeout(5000),
    })
      .then(async (r) => {
        if (r.status !== 202 || !(await r.json()).message_id) throw Error('Rejected');
        stats.sent++;
        stats.counts[sensor_id]++;
      })
      .catch(() => stats.errors++)
      .finally(() => pending.delete(job));
    pending.add(job);
    if (pending.size >= 24) await Promise.race(pending);
    do {
      await sleep(Math.max(1, Math.ceil(start + period - performance.now())));
    } while (performance.now() < start + period);
  }
  await Promise.all(pending);
}
const timer = setInterval(() => console.log(JSON.stringify(stats)), 30000);
await Promise.all(sensors.map(run));
clearInterval(timer);
console.log(JSON.stringify({ ...stats, duration, periods: sensors.map((s) => s[3]) }));
if (stats.errors) process.exitCode = 1;
