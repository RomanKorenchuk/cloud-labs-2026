# Приймання

Потрібні рядки sensor_id (до 48 латинських літер, цифр, дефісів або підкреслень), sensor_type, unit, час measured_at у UTC із Z, числове value і пара чисел location.lat, location.lon в межах ±90 та ±180. Дозволено temperature/C, humidity/% і light/lx.

```bash
curl -i -X POST "$BASE_URL/ingest" -H "x-api-key: $API_KEY" -H 'Content-Type: application/json' \
  -d '{"sensor_id":"temp-1","sensor_type":"temperature","value":21.7,"unit":"C","location":{"lat":49.84,"lon":24.03},"measured_at":"2026-12-18T12:00:00Z"}'
```

Невідповідний ключ дає 403. Некоректний JSON чи поле дають 400. Відповідь 202 містить message_id від SQS. Це підтвердження прийняття в чергу. Якщо база тимчасово недоступна, подія почекає у SQS, тому датчику не потрібно тримати з’єднання з базою.
