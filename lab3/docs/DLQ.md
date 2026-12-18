# Черга невдалих подій

У Terraform для greenhouse-events задано visibility timeout 120 с і maxReceiveCount 3. Черга greenhouse-dead утримує повідомлення до семи діб. Ліміт виконання обробника становить 15 с.

Для демонстрації в окремому навчальному акаунті після розгортання надішліть одну неповну подію прямо до SQS. HTTP-приймач відхилив би її раніше.

```bash
q=$(aws sqs get-queue-url --queue-name greenhouse-events --query QueueUrl --output text)
aws sqs send-message --queue-url "$q" --message-body '{"sensor_id":"broken"}'
d=$(aws sqs get-queue-url --queue-name greenhouse-dead --query QueueUrl --output text)
aws sqs get-queue-attributes --queue-url "$d" --attribute-names ApproximateNumberOfMessages
```

Після кількох хвилин повторіть останню команду та перевірте журнал обробника і свіжі записи інших датчиків. Оператор з’ясовує причину помилки й повторно відправляє подію лише після виправлення. Хмарна демонстрація ще не проведена.
