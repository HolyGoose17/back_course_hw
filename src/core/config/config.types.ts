export interface Config {
  PORT: number;
  NODE_ENV: 'development' | 'production';

  /**
   * Cookie secret
   */
  COOKIE_SECRET: string;

  /**
   * Health check options
   */
  HEALTH_CHECK_ENABLED?: boolean;

  /**
   * Throttler options
   */
  THROTTLE_GLOBAL_TTL?: number;
  THROTTLE_GLOBAL_LIMIT?: number;

  AUTH_TRUSTED_ORIGINS: string;

  JWT_ACCESS_SECRET: string;
  JWT_REFRESH_SECRET: string;
  JWT_ISSUER: string;
  JWT_AUDIENCE: string;
  LOGIN_CHALLENGE_HMAC_KEY: string;
  LOGIN_AUDIT_HMAC_KEY: string;
  LOGIN_EMAIL_CONFIRMATION_ENABLED: boolean;
  LOGIN_EMAIL_CONFIRMATION_METHOD: 'otp' | 'magic_link';
  LOGIN_LINK_URL?: string;

  REGISTRATION_LIMIT_PER_MINUTE: number;
  REGISTRATION_CONFIRMATION_ENABLED: boolean;
  REGISTRATION_CONFIRMATION_METHOD: 'otp' | 'magic_link';
  REGISTRATION_HMAC_KEY?: string;
  REGISTRATION_LINK_URL?: string;
  SMTP_URL?: string;
  SMTP_FROM?: string;

  /**
   * PostgreSQL database options
   */
  POSTGRES_HOST: string;
  POSTGRES_PORT: number;
  POSTGRES_USER: string;
  POSTGRES_PASSWORD: string;
  POSTGRES_DB: string;
  POSTGRES_SYNCHRONIZE?: boolean;
  POSTGRES_LOGGING?: boolean;
  POSTGRES_MIGRATIONS_RUN?: boolean;
}
