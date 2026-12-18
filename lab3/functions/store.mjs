import pg from 'pg';
import { validate, anomaly, allowed, filters, reply } from './core.mjs';
const pool = new pg.Pool({ max: 1, connectionTimeoutMillis: 5000, idleTimeoutMillis: 10000 });
let ready;
async function init() {
  if (!ready)
    ready = pool
      .query(
        `CREATE TABLE IF NOT EXISTS measurements(
    sensor_id varchar(48) NOT NULL, measured_at timestamptz NOT NULL,
    sensor_type text NOT NULL, value double precision NOT NULL, unit text NOT NULL,
    lat double precision NOT NULL, lon double precision NOT NULL, anomaly boolean NOT NULL,
    PRIMARY KEY(sensor_id, measured_at))`,
      )
      .catch((err) => {
        ready = null;
        throw err;
      });
  await ready;
}
export async function processBatch(event) {
  await init();
  let inserted = 0;
  const batchItemFailures = [];
  for (const record of event.Records) {
    try {
      const m = JSON.parse(record.body);
      if (validate(m)) throw Error('Invalid data');
      const r = await pool.query(
        `INSERT INTO measurements
        (sensor_id,measured_at,sensor_type,value,unit,lat,lon,anomaly)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT(sensor_id,measured_at) DO NOTHING`,
        [
          m.sensor_id,
          m.measured_at,
          m.sensor_type,
          m.value,
          m.unit,
          m.location.lat,
          m.location.lon,
          anomaly(m),
        ],
      );
      inserted += r.rowCount;
    } catch (err) {
      console.error('Failed', record.messageId, err.code || err.name);
      batchItemFailures.push({ itemIdentifier: record.messageId });
    }
  }
  if (process.env.AWS_LAMBDA_FUNCTION_NAME)
    console.log({ inserted, received: event.Records.length, failed: batchItemFailures.length });
  return { batchItemFailures };
}
export async function history(e) {
  if (!allowed(e)) return reply(403, { error: 'API key required' });
  const args = filters(e.pathParameters?.sensor_id, e.queryStringParameters ?? {});
  if (!args) return reply(400, { error: 'Invalid sensor_id, from, to or limit' });
  await init();
  const { rows } = await pool.query(
    `SELECT sensor_id,sensor_type,value,unit,
    json_build_object('lat',lat,'lon',lon) AS location, measured_at,anomaly
    FROM measurements WHERE sensor_id=$1
    AND ($2::timestamptz IS NULL OR measured_at >= $2)
    AND ($3::timestamptz IS NULL OR measured_at <= $3)
    ORDER BY measured_at DESC LIMIT $4`,
    args,
  );
  return reply(200, rows);
}
