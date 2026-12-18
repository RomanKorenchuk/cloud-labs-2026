-- A five-minute window for the second local run, grouped in 10-second bins.
WITH samples AS (
  SELECT sensor_type, value, anomaly, measured_at,
         min(measured_at) OVER () AS started
  FROM measurements
  WHERE sensor_id IN ('temp-2','humid-2','light-2')
    AND measured_at >= '2026-12-18 16:09:50+00'
    AND measured_at < '2026-12-18 16:14:51+00'
), bins AS (
  SELECT sensor_type AS sensor,
         floor(extract(epoch FROM measured_at - started)/10)::integer AS bucket,
         count(*) AS total, count(*) FILTER (WHERE anomaly) AS alerts,
         round(avg(value)::numeric,2) AS mean,
         min(value) AS low, max(value) AS high
  FROM samples
  GROUP BY 1,2
)
SELECT json_agg(bins ORDER BY sensor,bucket) FROM bins;
