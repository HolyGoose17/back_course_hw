import { HealthCheckError } from '@nestjs/terminus';
import type { ConfigService } from '@/core/config/config.service';
import { AuthKeysHealthIndicator } from './auth-keys.health';

describe('AuthKeysHealthIndicator', () => {
  it('passes only when secrets are long enough, distinct and issuer is set', () => {
    const values: Record<string, string> = {
      JWT_ACCESS_SECRET: 'a'.repeat(32),
      JWT_REFRESH_SECRET: 'b'.repeat(32),
      LOGIN_CHALLENGE_HMAC_KEY: 'c'.repeat(32),
      LOGIN_AUDIT_HMAC_KEY: 'd'.repeat(32),
      JWT_ISSUER: 'mnt',
      JWT_AUDIENCE: 'web',
    };
    const indicator = new AuthKeysHealthIndicator({
      get: (key: string) => values[key],
    } as ConfigService);
    expect(indicator.isHealthy('auth_keys').auth_keys.status).toBe('up');
    values.JWT_REFRESH_SECRET = values.JWT_ACCESS_SECRET;
    expect(() => indicator.isHealthy('auth_keys')).toThrow(HealthCheckError);
    values.JWT_REFRESH_SECRET = 'b'.repeat(32);
    values.JWT_ACCESS_SECRET = 'short';
    expect(() => indicator.isHealthy('auth_keys')).toThrow(HealthCheckError);
  });
});
