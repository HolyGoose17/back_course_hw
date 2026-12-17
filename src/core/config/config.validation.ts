import Joi from 'joi';

import {
  AUTH_SECRET_KEYS,
  authSecretsConflict,
  isSecretLongEnough,
} from './auth-secrets';
import { Config } from './config.types';

const requiredWhenEnabled = {
  is: true,
  then: Joi.required(),
};

const secret = Joi.string()
  .required()
  .custom((value: string, helpers) => {
    if (!isSecretLongEnough(value)) {
      return helpers.error('string.min');
    }
    return value;
  }, '32-byte secret');

export const configValidationSchema = Joi.object<Config>({
  PORT: Joi.number().port().required(),
  NODE_ENV: Joi.string().valid('development', 'production').required(),

  /**
   * Cookie secret
   */
  COOKIE_SECRET: Joi.string().required(),

  /**
   * Health check options
   */
  HEALTH_CHECK_ENABLED: Joi.boolean().optional().default(false),

  /**
   * Throttler options
   */
  THROTTLE_GLOBAL_TTL: Joi.number().optional().default(10000),
  THROTTLE_GLOBAL_LIMIT: Joi.number().optional().default(10),

  AUTH_TRUSTED_ORIGINS: Joi.string().allow('').default(''),

  JWT_ACCESS_SECRET: secret,
  JWT_REFRESH_SECRET: secret,
  JWT_ISSUER: Joi.string().min(1).required(),
  JWT_AUDIENCE: Joi.string().min(1).required(),
  LOGIN_CHALLENGE_HMAC_KEY: secret,
  LOGIN_AUDIT_HMAC_KEY: secret,
  LOGIN_EMAIL_CONFIRMATION_ENABLED: Joi.boolean().default(false),
  LOGIN_EMAIL_CONFIRMATION_METHOD: Joi.string()
    .valid('otp', 'magic_link')
    .default('otp'),
  LOGIN_LINK_URL: Joi.string()
    .uri({ scheme: ['https', 'http'] })
    .when('LOGIN_EMAIL_CONFIRMATION_METHOD', {
      is: 'magic_link',
      then: Joi.required(),
    }),

  REGISTRATION_LIMIT_PER_MINUTE: Joi.number().integer().positive().default(5),
  REGISTRATION_CONFIRMATION_ENABLED: Joi.boolean().default(false),
  REGISTRATION_CONFIRMATION_METHOD: Joi.string()
    .valid('otp', 'magic_link')
    .default('otp'),
  REGISTRATION_HMAC_KEY: Joi.string()
    .min(32)
    .when('REGISTRATION_CONFIRMATION_ENABLED', requiredWhenEnabled),
  REGISTRATION_LINK_URL: Joi.string()
    .uri({ scheme: ['https', 'http'] })
    .when('REGISTRATION_CONFIRMATION_METHOD', {
      is: 'magic_link',
      then: Joi.required(),
    }),
  SMTP_URL: Joi.string()
    .uri({ scheme: ['smtp', 'smtps'] })
    .when('REGISTRATION_CONFIRMATION_ENABLED', requiredWhenEnabled)
    .when('LOGIN_EMAIL_CONFIRMATION_ENABLED', requiredWhenEnabled),
  SMTP_FROM: Joi.string()
    .email({ tlds: { allow: false } })
    .when('REGISTRATION_CONFIRMATION_ENABLED', requiredWhenEnabled)
    .when('LOGIN_EMAIL_CONFIRMATION_ENABLED', requiredWhenEnabled),

  /**
   * PostgreSQL database options
   */
  POSTGRES_HOST: Joi.string().hostname().required(),
  POSTGRES_PORT: Joi.number().port().required(),
  POSTGRES_USER: Joi.string().required(),
  POSTGRES_PASSWORD: Joi.string().required(),
  POSTGRES_DB: Joi.string().required(),
  POSTGRES_SYNCHRONIZE: Joi.boolean().optional().default(false),
  POSTGRES_LOGGING: Joi.boolean().optional().default(false),
  POSTGRES_MIGRATIONS_RUN: Joi.boolean().optional().default(false),
}).custom((value: Config, helpers) => {
  const secrets = AUTH_SECRET_KEYS.map((key) => value[key]);
  if (
    secrets.some((item) => !isSecretLongEnough(item)) ||
    authSecretsConflict(secrets)
  ) {
    return helpers.error('any.custom');
  }
  return value;
}, 'distinct auth secrets');
