# Запуск в AWS

Цей сценарій створює ресурси з тарифікацією. Кредит і сповіщення не є жорстким обмеженням витрат. Перш ніж продовжити, перевірте тип плану, доступність сервісів, залишок кредиту і погоджений час видалення. Зупиніться, якщо AWS вимагає перейти на платний план.

## Підготовка

1. Для окремого навчального акаунта увімкніть MFA власника. У Billing створіть сповіщення про витрати до запуску ресурсів. Вхід до CLI здійснюється окремим користувачем IAM з MFA і правами проєкту. Не застосовуйте root, довготривалі ключі або автоматичне приєднання до AWS Organizations.
2. Потрібні Linux чи WSL з Docker, AWS CLI v2 з командою login, Terraform 1.12, Node 24 і npm. Відкрийте термінал у корені проєкту. Перевірте, що авторизовано саме навчальний акаунт. При використанні login потрібний дозвіл SignInLocalDevelopmentAccess. Якщо провайдер Terraform не розуміє новий формат входу, використайте credential_process з aws configure export-credentials, не записуйте ключі у файли проєкту.
3. Для першого запуску потрібні вільні назви ресурсів, дві зони доступності та відсутність наявного OIDC-провайдера GitHub у цьому акаунті. Не видаляйте наявні ресурси заради розгортання.

```bash
export AWS_REGION=eu-central-1 AWS_PROFILE=study
aws login --profile study --region eu-central-1
aws sts get-caller-identity
npm ci --prefix lab3/functions --ignore-scripts
terraform -chdir=terraform init
terraform -chdir=terraform validate
terraform -chdir=terraform test
read -rp 'Email for AWS alerts: ' TF_VAR_email
export TF_VAR_email
terraform -chdir=terraform plan
```

Для першого ресурсу окремо виконайте `terraform -chdir=terraform apply -target=aws_budgets_budget.lab`. Бюджет study-shelf-monthly рахує витрати до врахування кредитів. Поріг сповіщення — 20 % від 5 USD, тобто 1 USD. Це попередження доповнює загальне сповіщення акаунта. Воно не вимикає послуги.

## Розгортання та перевірка

У тому самому терміналі виконайте `terraform -chdir=terraform apply`, вивчіть план та підтвердьте лише якщо він очікуваний. Скрипт scripts/image.sh завантажить перший образ у новий ECR. Підтвердьте підписку SNS у власній пошті. Дочекайтеся успішної перевірки /health балансувальником.

```bash
export URL=$(terraform -chdir=terraform output -raw url)
curl "$URL/health"
curl -X POST "$URL/books" -H 'Content-Type: application/json' -d '{"title":"Solaris","author":"Stanislaw Lem"}'
curl "$URL/books?cache=off"
terraform -chdir=terraform output -raw iot_url
terraform -chdir=terraform output -raw github_role
```

Додайте отримані адреси до двох README. Не виводьте api_key під час запису відео. Локальний state містить секрети, збережіть його приватно до видалення ресурсів. Образи, репозиторій і журнали не мають містити пароля.

## Деплой змін

У GitHub → Settings → Secrets and variables → Actions → Variables додайте змінну AWS_ROLE_ARN зі значенням github_role. Якщо змінили регіон, додайте AWS_REGION. Власника і репозиторій обмежено їхніми незмінними [OIDC-ідентифікаторами](https://docs.github.com/en/actions/reference/security/oidc), гілку обмежено main. Для іншого репозиторію змініть var.repo.

Змініть рядок Study Shelf v1 у файлі app/server.mjs, закомітьте й відправте зміну в main. Після зеленого етапу deploy перевірте `curl "$URL/"`. Без AWS_ROLE_ARN виконується лише CI. Версію можна відкотити через git revert і новий push. Під час зміни конфігурації задачі ECS окремо перевірте актуальну ревізію, оскільки Terraform ігнорує зовнішні оновлення task_definition та desired_count.

## Після демонстрації

Збережіть результати й знімки. Видаліть AWS_ROLE_ARN зі змінних Actions, щоб не запускати нові деплої. У каталозі зі state виконайте `terraform -chdir=terraform plan -destroy`, звірте перелік, потім `terraform -chdir=terraform destroy`. База тестова, фінальний знімок вимкнено. Перевірте `terraform -chdir=terraform state list`, відсутність активних ресурсів у консолі, образів ECR і залишкових ревізій задач, створених CI, а також Billing. Дані білінгу можуть оновлюватись із затримкою. Залиште загальне сповіщення акаунта.

[Вхід через AWS CLI](https://docs.aws.amazon.com/cli/latest/userguide/cli-configure-sign-in.html), [умови безкоштовного плану](https://docs.aws.amazon.com/awsaccountbilling/latest/aboutv2/free-tier-plans.html).
