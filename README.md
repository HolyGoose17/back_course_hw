# Backend Template

NestJS backend project template. HTTP kernel is **Fastify** (`@nestjs/platform-fastify`), not Express — use Fastify plugins and types (`NestFastifyApplication`, `app.register(...)`) in `src/main.ts`. Compression (`@fastify/compress`) and cookies (`@fastify/cookie`) are already registered.

## Scripts

```bash
npm run start:dev    # Development with hot reload
npm run start:prod   # Production
npm run build        # Build
npm run lint         # Lint & fix
npm run test         # Unit tests
npm run test:e2e     # E2E tests
```

## Project Structure

```
src/
├── core/
│   ├── config/      # App configuration (env variables)
│   ├── database/    # TypeORM + PostgreSQL connection
│   ├── health/      # Health check endpoints
│   └── app/         # Root module
├── database/        # TypeORM CLI data-source and migrations
├── modules/
│   ├── auth/
│   │   ├── registration/
│   │   └── login/
│   └── users/
└── main.ts          # Entry point
```

## Database

PostgreSQL and TypeORM are already wired in. Use them for new modules — no extra setup.

- **Local Postgres:** `docker compose up -d` (image and credentials from `.env` / `.env.example`)
- **Connection:** `DatabaseModule` (`src/core/database`) is imported in `AppModule`
- **Entities:** any `*.entity.ts` under `src/` is auto-loaded
- **Repositories:** `TypeOrmModule.forFeature([YourEntity])` in a feature module, then `@InjectRepository(YourEntity)`
- **Transactions:** `@Transactional()` from `typeorm-transactional` (context is initialized in `main.ts`)
- **Schema:** migrations in `src/database/migrations/`. `POSTGRES_SYNCHRONIZE` is `false` by default — do not rely on auto-sync

```bash
npm run migration:generate   # Generate from entity changes
npm run migration:run        # Apply pending migrations
npm run migration:revert     # Roll back the last migration
npm run migration:show       # List applied / pending
```

CLI uses `src/database/data-source.ts`. At runtime, Nest uses the DataSource from `DatabaseModule`. If `POSTGRES_MIGRATIONS_RUN=true`, pending migrations also run on app start.

## Регистрация

Настройки приведены в `.env.example`. Примените миграции (`npm run migration:run`), если автозапуск выключен. По умолчанию `REGISTRATION_CONFIRMATION_ENABLED=false`: аккаунт активируется сразу. Регистрация не выполняет вход, не создаёт сессию и не назначает роли, пока нет RBAC.

Для подтверждения включите `REGISTRATION_CONFIRMATION_ENABLED`, выберите `REGISTRATION_CONFIRMATION_METHOD=otp` или `magic_link`, задайте `SMTP_URL`, `SMTP_FROM` и отдельный случайный `REGISTRATION_HMAC_KEY` (от 32 символов). Пример генерации ключа:

```bash
node -p "require('crypto').randomBytes(32).toString('hex')"
```

Для ссылок нужен `REGISTRATION_LINK_URL` — адрес страницы фронтенда (HTTPS в production). После изменения флага или метода прежние `pending` продолжают использовать способ, выбранный при регистрации. Сохраните прежний ключ, SMTP и адрес страницы, пока остались такие аккаунты.

### POST /auth/register

JSON: `{"email":" User+tag@example.org ","password":"Пароль 123"}`. Email приводится к нижнему регистру и очищается от крайних пробелов, метка `+tag` сохраняется. Пароль — 8–128 символов Unicode, минимум одна буква и одна десятичная цифра. Пробелы сохраняются. Хеш — scrypt с индивидуальной солью.

- `201 Created` — `{"id":"<uuid>","email":"user+tag@example.org","status":"active"}`.
- `202 Accepted` — требуется подтверждение. Код или ссылка поступают только по email:

```json
{
  "confirmationRequired": true,
  "method": "otp",
  "attemptId": "<uuid>",
  "expiresInSeconds": 600,
  "resendAfterSeconds": 60
}
```

### POST /auth/register/confirm

Передайте ровно один вариант:

- OTP: `{"attemptId":"<uuid>","code":"012345"}`. Код передаётся строкой. Пятый неверный ввод возвращает `400`, после него — `429` до повторной отправки.
- Magic link: `{"token":"<base64url>"}`. Фронтенд извлекает токен из `#token=…` и отправляет POST после действия пользователя. Открытие ссылки само по себе ничего не меняет.

Оба секрета одноразовые и действуют 10 минут. При успехе — `200 OK` с теми же полями, что в ответе `201`.

### POST /auth/register/resend

JSON: `{"email":"user+tag@example.org"}`. Для `pending` через 60 секунд можно получить новое письмо. Ответ — `202` с тем же `attemptId`, новым сроком действия и обнулённым числом ошибок. Прежний секрет недействителен.

### Ошибки и ограничения

- `400` — неверные входные данные, неверный, просроченный или использованный секрет, нет подходящей попытки.
- `409` — email уже занят, включая `pending`.
- `429` — исчерпаны вводы OTP, не прошло 60 секунд или превышен IP-лимит. `REGISTRATION_LIMIT_PER_MINUTE` (по умолчанию 5) применяется раздельно к регистрации и повторной отправке в каждом процессе. Интервал между письмами и число вводов хранятся в PostgreSQL.
- `503` — SMTP не принял письмо. Пользователь и последняя попытка сохранены. Используйте `resend` после паузы, не повторяйте `register`.

## Аутентификация

Без ключей приложение не стартует и `GET /health/ready` не проходит. `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `LOGIN_CHALLENGE_HMAC_KEY` и `LOGIN_AUDIT_HMAC_KEY` — разные значения не короче 32 байт. `JWT_ISSUER` и `JWT_AUDIENCE` обязательны. Регистрация токены не выдаёт.

По умолчанию `LOGIN_EMAIL_CONFIRMATION_ENABLED=false`: после верного пароля сразу выставляются cookies. Флаг и `LOGIN_EMAIL_CONFIRMATION_METHOD` действуют только на новые входы. Уже созданную попытку подтверждают или отправляют заново тем же способом.

Cookies: `access_token` (`Path=/`, 15 минут) и `refresh_token` (`Path=/auth/refresh`, 30 дней). HttpOnly, Secure, SameSite=Strict, без Domain. Для trusted origin с другого site — SameSite=None. JWT в теле, заголовке и URL нет. Access проверяется через `AccessGuard` и передаёт только `userId`.

Кросс-origin POST: точный Origin из `AUTH_TRUSTED_ORIGINS` и заголовок `X-CSRF-Protection: 1`. Иначе `403` с кодом `csrf_rejected`.

### POST /auth/login

JSON: `{"email":" User@example.org ","password":"Пароль 123"}`. Email нормализуется, пароль нет.

- `204` — cookies, тела нет.
- `202` — нужен OTP или magic link. Секрет только в письме.
- `401` `invalid_credentials` — неизвестный email, неверный пароль, `pending`/`blocked`/`deleting`/`deleted`.
- `429` — IP-лимит (30/мин) или повтор письма раньше 60 секунд, или 5 неуспешных проверок email+IP за 15 минут.
- `503` — SMTP или подпись JWT. Если письмо не ушло после фиксации попытки, в теле есть `attemptId` без секрета.

### POST /auth/login/confirm

OTP: `{"attemptId":"<uuid>","code":"012345"}`. Magic link: `{"token":"<attemptId>.<secret>"}` из `#token=…`. Успех — `204` и cookies. Пятый неверный OTP — `400`, следующий — `429`. Неверная ссылка не увеличивает счётчик.

### POST /auth/login/resend

JSON: `{"attemptId":"<uuid>"}`. Через 60 секунд — `202` и новый секрет того же способа. Исчерпанный OTP — `429`. Просроченный TTL не блокирует resend.

### POST /auth/refresh

Только cookie `refresh_token`. Успех — `204` и новая пара. Недействительная сессия — `401` `invalid_session`. База недоступна — `503`. Использованный refresh не отзывается.

### POST /auth/logout

Тело не нужно. Всегда `204` и истекшие cookies, даже если их не было.

`npm run test:e2e` использует Fastify и PostgreSQL, подменяя SMTP. По умолчанию нужен локальный PostgreSQL на `127.0.0.1:5432` с пользователем и паролем `postgres`. Для другой тестовой установки задайте `TEST_POSTGRES_HOST`, `TEST_POSTGRES_PORT`, `TEST_POSTGRES_USER`, `TEST_POSTGRES_PASSWORD` в окружении. Пользователь должен иметь право создавать БД: тесты создают отдельную базу со случайным именем и удаляют её после прогона.

## Libraries

| Purpose       | Library                  |
|---------------|--------------------------|
| HTTP          | Fastify (`@nestjs/platform-fastify`) |
| Validation    | Joi                      |
| ORM           | TypeORM (`@nestjs/typeorm`) |
| Database      | PostgreSQL (`pg`)        |

## Core Modules

| Purpose       | Module           |
|---------------|-----------------|
| Configuration | `ConfigModule`  |
| Database      | `DatabaseModule` |
| Health Check  | `HealthModule`  |

## Adding a Module

```bash
nest generate module <name>
nest generate controller <name>
nest generate service <name>
```

## Code Style

- Use `@` aliases for imports (e.g., `@config/config.service`)
- Run `npm run format` before committing
- Follow NestJS module pattern
