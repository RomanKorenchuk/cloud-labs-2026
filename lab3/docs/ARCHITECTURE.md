# Архітектура

```mermaid
flowchart LR
 E[Емулятор] -->|POST /ingest| G[API Gateway]
 G --> I[Lambda ingest]
 I --> Q[SQS]
 Q --> P[Lambda process]
 P --> R[(RDS PostgreSQL)]
 Q -->|3 невдалі спроби| D[SQS DLQ]
 C[Клієнт] -->|GET history| G
 G --> H[Lambda history]
 H --> R
```

API Gateway приймає HTTPS і вибирає маршрут. Приймач поза VPC може викликати SQS без NAT. Дві функції, що працюють з SQL, мають мережеві інтерфейси в приватних підмережах. Повідомлення з SQS їм передає керована інтеграція Lambda. Ключ потрібний для обох HTTP-маршрутів. Журнали функцій зберігає CloudWatch.
