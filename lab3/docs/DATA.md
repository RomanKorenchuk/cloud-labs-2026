# Зберігання та читання

Одна таблиця measurements дає змогу однаково фільтрувати всі три типи. Окремі таблиці призвели б до повторення індексів і запитів. Схему створює functions/store.mjs при першому зверненні. Ключ із двох полів створює B-tree для пошуку за датчиком та інтервалом часу. PostgreSQL може читати його у зворотному напрямку.

```sql
SELECT sensor_id, sensor_type, value, unit, lat, lon, measured_at, anomaly
FROM measurements
WHERE sensor_id = 'temp-1' AND measured_at BETWEEN '2026-12-18 11:00Z' AND '2026-12-18 13:00Z'
ORDER BY measured_at DESC LIMIT 1;
```

```bash
curl -H "x-api-key: $API_KEY" "$BASE_URL/sensors/temp-1/history?from=2026-12-18T11:00:00Z&to=2026-12-18T13:00:00Z&limit=1"
```

Приклад відповіді для події з [INGEST](INGEST.md):

```json
[{"sensor_id":"temp-1","sensor_type":"temperature","value":21.7,"unit":"C","location":{"lat":49.84,"lon":24.03},"measured_at":"2026-12-18T12:00:00.000Z","anomaly":false}]
```

Параметри часу необов’язкові, межі включно. Типовий limit дорівнює 20, дозволено 1–100. Параметри SQL передаються окремо від тексту запиту. У хмарі Terraform задає змінні PGHOST, PGDATABASE, PGUSER, PGPASSWORD і TLS. Кожне середовище Lambda повторно використовує одне підключення. Читачі можуть створити більше з’єднань, ніж витримає невелика RDS. Для обробника паралельність SQS обмежена чотирма, для значного зростання читань варто застосувати RDS Proxy.
