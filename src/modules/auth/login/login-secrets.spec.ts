import { randomUUID } from 'node:crypto';
import type { ConfigService } from '@/core/config/config.service';
import type { LoginAttempt } from './login-attempt.entity';
import { LoginSecrets } from './login-secrets';

describe('LoginSecrets', () => {
  const secrets = new LoginSecrets({
    get: () => 'c'.repeat(32),
  } as ConfigService);

  it('issues a one-time OTP bound to the attempt', () => {
    const attempt = {
      id: randomUUID(),
      method: 'otp',
    } as LoginAttempt;
    const code = secrets.issue(attempt);
    expect(code).toMatch(/^\d{6}$/);
    expect(secrets.matches(attempt, code)).toBe(true);
    const next = secrets.issue(attempt);
    expect(next).not.toBe(code);
    expect(secrets.matches(attempt, code)).toBe(false);
    expect(secrets.matches(attempt, next)).toBe(true);
  });

  it('parses a magic-link token without accepting a foreign secret', () => {
    const attempt = {
      id: randomUUID(),
      method: 'magic_link',
    } as LoginAttempt;
    const secret = secrets.issue(attempt);
    expect(secret).toMatch(/^[A-Za-z0-9_-]{43}$/);
    const token = secrets.mailToken(attempt.id, secret);
    expect(secrets.parseMagicToken(token)).toEqual({
      attemptId: attempt.id,
      secret,
    });
    expect(secrets.parseMagicToken('noperiod')).toBeNull();
    expect(secrets.matches(attempt, 'other')).toBe(false);
  });
});
