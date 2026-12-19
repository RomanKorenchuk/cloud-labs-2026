# Телеметрія теплиці

[Результат локального тесту за п’ять хвилин](docs/LOCAL.md)

## Прогін у Стокгольмі

Емулятор працював 300 с на ПК. Для трьох сенсорів задано `SENSOR_SET=3` та інтервали 60, 80 і 100 мс. На 11 595 спроб отримано 11 589 підтверджень і 6 помилок. У CloudWatch за цей інтервал зафіксовано 6 подій Throttles для greenhouse-ingest, 0 Errors та 6 відповідей 5xx шлюзу. Запити, які не отримали підтвердження, емулятор не повторював.

| Датчик | Підтвердження HTTP 202 | Історія RDS | Аномалії |
|---|---:|---:|---:|
| temp-3 | 4915 | 4915 | 439 |
| humid-3 | 3704 | 3704 | 362 |
| light-3 | 2970 | 2970 | 139 |
| Разом | 11589 | 11589 | 940 |

Повна звірка виконана запитами історії з limit=100 та перенесенням верхньої межі на 1 мс перед найстарішим записом сторінки. Під час першого обходу бракувало семи записів температури. Після обробки подій дані для всіх трьох датчиків збіглися. В окремому тесті три повідомлення з одним повтором дали два унікальні записи. [Журнал Lambda](docs/lambda.txt) містить витяг з початку й кінця перевірки без ідентифікаторів викликів. [Показники та приклади відповідей](docs/aws-history.json) не містять ключа.

Емулятор надсилає температуру, вологість та освітленість. Перша функція підтверджує отримання повідомлення чергою, друга зберігає результат, третя читає історію. 19.12.2026 перевірено приймач `https://x0okv26m0h.execute-api.eu-north-1.amazonaws.com/ingest`. Після видалення навчального стенду цей URL не працює. Для нового розгортання використовуйте вихід `iot_url` кореневого Terraform і шлях `/ingest`.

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

## Структура каталогу

| Шлях | Вміст |
|---|---|
| [emulator/](emulator/README.md) | Емулятор трьох датчиків (`emit.mjs`), `Dockerfile` та інструкція із запуску |
| `functions/` | Код Lambda: `ingest.mjs` приймає подію і кладе її в SQS, `store.mjs` записує та читає історію, `core.mjs` містить валідацію і правила для кожного типу датчика |
| `terraform/` | Модуль `main.tf`: API Gateway, три функції Lambda, черга SQS і черга невдалих подій. Функції, що працюють з базою, розміщено в приватних підмережах із групою безпеки застосунку, якій дозволено підключення до RDS на порт 5432. Модуль підключається з кореневого `terraform/iot.tf` |
| `docs/` | [Архітектура](docs/ARCHITECTURE.md), [приймання](docs/INGEST.md), [обробка](docs/PROCESSING.md), [дані](docs/DATA.md), [локальний тест](docs/LOCAL.md), результати хмарної перевірки |
| `local.mjs` | Локальний адаптер замість API Gateway і SQS для перевірки без хмари |
| `summary.sql` | SQL-запит, що групує вимірювання другого локального прогону в 10-секундні інтервали |
