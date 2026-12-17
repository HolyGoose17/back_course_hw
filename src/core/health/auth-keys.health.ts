import { Injectable } from '@nestjs/common';
import {
  HealthCheckError,
  HealthIndicator,
  HealthIndicatorResult,
} from '@nestjs/terminus';
import {
  AUTH_SECRET_KEYS,
  authSecretsConflict,
  isSecretLongEnough,
} from '@/core/config/auth-secrets';
import { ConfigService } from '@/core/config/config.service';

@Injectable()
export class AuthKeysHealthIndicator extends HealthIndicator {
  constructor(private readonly config: ConfigService) {
    super();
  }

  isHealthy(key: string): HealthIndicatorResult {
    const secrets = AUTH_SECRET_KEYS.map((name) => this.config.get(name));
    const issuer = this.config.get('JWT_ISSUER');
    const audience = this.config.get('JWT_AUDIENCE');
    const ok =
      secrets.every((secret) => isSecretLongEnough(secret)) &&
      !authSecretsConflict(secrets) &&
      issuer.length > 0 &&
      audience.length > 0;
    const result = this.getStatus(key, ok);
    if (!ok) throw new HealthCheckError('Auth keys are not ready', result);
    return result;
  }
}
