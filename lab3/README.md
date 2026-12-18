# Телеметрія теплиці

[Результат локального тесту за п’ять хвилин](docs/LOCAL.md)

Емулятор надсилає температуру, вологість та освітленість. Перша функція підтверджує отримання повідомлення чергою, друга зберігає результат, третя читає історію. Робоча адреса AWS з’явиться після розгортання у виході `iot_url` кореневого Terraform. Додайте до неї `/ingest`.

## Локальна перевірка

Усі команди виконуються з кореня репозиторію. Локальний адаптер `lab3/local.mjs` тримає чергу в пам’яті й викликає ті самі функції обробки з реальною PostgreSQL. Його немає у хмарній інфраструктурі. При зупинці адаптера незаписані події зникають.

```bash
node setup.mjs
npm ci --prefix lab3/functions --ignore-scripts
docker compose -f compose.yaml -f compose.iot.yaml up -d receiver
node --env-file=.env scripts/verify.mjs
docker compose -f compose.yaml -f compose.iot.yaml run --rm --build emulator
curl http://127.0.0.1:8090/health
docker compose -f compose.yaml -f compose.iot.yaml exec db psql -U shelf -d shelf -c 'SELECT sensor_id, count(*) FROM measurements GROUP BY sensor_id'
```

Для зупинки виконайте `docker compose -f compose.yaml -f compose.iot.yaml down`. Емулятор завершує роботу самостійно. Команда verify перевіряє відповіді 403, 400 і 202, повторну доставку, час, сортування, аномалії та обмеження вибірки.

## Хмарна демонстрація

Після [розгортання спільного проєкту](../docs/AWS.md) виконайте в Bash з кореня:

```bash
export BASE_URL=$(terraform -chdir=terraform output -raw iot_url)
export API_KEY=$(terraform -chdir=terraform output -raw api_key)
node scripts/verify.mjs
node lab3/emulator/emit.mjs
curl -H "x-api-key: $API_KEY" "$BASE_URL/sensors/temp-1/history?limit=3"
unset API_KEY
```

В іншому терміналі відкрийте `aws logs tail /aws/lambda/greenhouse-process --since 5m --follow`. Приймання, обробку й читання в AWS здійснюють лише функції. Обидва запити до API потребують ключа.

[Архітектура](docs/ARCHITECTURE.md), [емулятор](emulator/README.md), [приймання](docs/INGEST.md), [обробка](docs/PROCESSING.md), [дані](docs/DATA.md), [черга помилок](docs/DLQ.md). Функції зберігаються у functions/, хмарні ресурси в terraform/.
