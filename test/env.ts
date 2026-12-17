import { randomBytes, randomUUID } from 'node:crypto';

function secret(): string {
  return randomBytes(32).toString('hex');
}

// Never migrate the database from the application's .env during tests.
Object.assign(process.env, {
  NODE_ENV: 'development',
  PORT: '3000',
  COOKIE_SECRET: randomUUID(),
  POSTGRES_HOST: process.env.TEST_POSTGRES_HOST ?? '127.0.0.1',
  POSTGRES_PORT: process.env.TEST_POSTGRES_PORT ?? '5432',
  POSTGRES_USER: process.env.TEST_POSTGRES_USER ?? 'postgres',
  POSTGRES_PASSWORD: process.env.TEST_POSTGRES_PASSWORD ?? 'postgres',
  POSTGRES_DB: `auth_test_${randomUUID().replaceAll('-', '')}`,
  POSTGRES_MIGRATIONS_RUN: 'true',
  POSTGRES_SYNCHRONIZE: 'false',
  POSTGRES_LOGGING: 'false',
  AUTH_TRUSTED_ORIGINS: 'https://app.example.org,http://localhost:5174',
  JWT_ISSUER: 'mnt-test',
  JWT_AUDIENCE: 'mnt-web-test',
  JWT_ACCESS_SECRET: secret(),
  JWT_REFRESH_SECRET: secret(),
  LOGIN_CHALLENGE_HMAC_KEY: secret(),
  LOGIN_AUDIT_HMAC_KEY: secret(),
  LOGIN_EMAIL_CONFIRMATION_ENABLED: 'false',
  LOGIN_EMAIL_CONFIRMATION_METHOD: 'otp',
  LOGIN_LINK_URL: 'https://example.org/login/confirm',
  REGISTRATION_CONFIRMATION_ENABLED: 'true',
  REGISTRATION_CONFIRMATION_METHOD: 'otp',
  REGISTRATION_LIMIT_PER_MINUTE: '5',
  REGISTRATION_HMAC_KEY: randomUUID(),
  REGISTRATION_LINK_URL: 'https://example.org/confirm',
  SMTP_URL: 'smtp://localhost:1025',
  SMTP_FROM: 'test@example.org',
});
