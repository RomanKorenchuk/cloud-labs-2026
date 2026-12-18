export const units = { temperature: 'C', humidity: '%', light: 'lx' };
const idPattern = /^[a-zA-Z0-9_-]{1,48}$/;
export function iso(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d{1,3})?Z$/.test(value))
    return false;
  const t = Date.parse(value);
  return Number.isFinite(t) && new Date(t).toISOString().slice(0, 19) === value.slice(0, 19);
}
export function validate(m) {
  if (!m || typeof m.sensor_id !== 'string' || !idPattern.test(m.sensor_id)) return 'sensor_id';
  if (typeof m.sensor_type !== 'string' || !Object.hasOwn(units, m.sensor_type))
    return 'sensor_type';
  if (m.unit !== units[m.sensor_type]) return 'unit';
  if (!Number.isFinite(m.value)) return 'value';
  if (
    !Number.isFinite(m.location?.lat) ||
    Math.abs(m.location.lat) > 90 ||
    !Number.isFinite(m.location.lon) ||
    Math.abs(m.location.lon) > 180
  )
    return 'location';
  if (!iso(m.measured_at)) return 'measured_at';
}
export function anomaly(m) {
  switch (m.sensor_type) {
    case 'temperature':
      return m.value < 5 || m.value > 38;
    case 'humidity':
      return m.value < 20 || m.value > 95;
    case 'light':
      return m.value < 0 || m.value > 120000;
    default:
      throw Error('Bad sensor type');
  }
}
export function filters(id, p = {}) {
  const limit = p.limit ?? '20';
  if (
    typeof id !== 'string' ||
    !idPattern.test(id) ||
    !/^([1-9]\d?|100)$/.test(limit) ||
    (p.from !== undefined && !iso(p.from)) ||
    (p.to !== undefined && !iso(p.to)) ||
    (p.from && p.to && Date.parse(p.from) > Date.parse(p.to))
  )
    return null;
  return [id, p.from ?? null, p.to ?? null, Number(limit)];
}
export const reply = (statusCode, data) => ({
  statusCode,
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(data),
});
export const allowed = (e) =>
  !!process.env.API_KEY && e.headers?.['x-api-key'] === process.env.API_KEY;
export async function receive(e, enqueue) {
  if (!allowed(e)) return reply(403, { error: 'API key required' });
  let msg;
  try {
    msg = JSON.parse(e.isBase64Encoded ? Buffer.from(e.body, 'base64').toString() : e.body);
  } catch {
    return reply(400, { error: 'Invalid JSON' });
  }
  const bad = validate(msg);
  if (bad) return reply(400, { error: bad });
  const {
    sensor_id,
    sensor_type,
    value,
    unit,
    location: { lat, lon },
    measured_at,
  } = msg;
  const id = await enqueue(
    JSON.stringify({ sensor_id, sensor_type, value, unit, location: { lat, lon }, measured_at }),
  );
  return reply(202, { message_id: id });
}
