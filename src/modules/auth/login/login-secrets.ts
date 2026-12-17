import {
  createHmac,
  randomBytes,
  randomInt,
  timingSafeEqual,
} from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@/core/config/config.service';
import type { LoginAttempt } from './login-attempt.entity';

@Injectable()
export class LoginSecrets {
  constructor(private readonly config: ConfigService) {}

  issue(attempt: LoginAttempt): string {
    const previous = attempt.secretHash;
    let secret: string;
    do {
      secret =
        attempt.method === 'otp'
          ? randomInt(1_000_000).toString().padStart(6, '0')
          : randomBytes(32).toString('base64url');
      attempt.secretHash = this.hash(attempt.id, secret);
    } while (previous?.equals(attempt.secretHash));
    attempt.lastSentAt = new Date();
    attempt.attempts = 0;
    attempt.consumedAt = null;
    attempt.consumedReason = null;
    return secret;
  }

  matches(attempt: LoginAttempt, secret: string): boolean {
    const actual = this.hash(attempt.id, secret);
    return (
      actual.length === attempt.secretHash.length &&
      timingSafeEqual(actual, attempt.secretHash)
    );
  }

  mailToken(attemptId: string, secret: string): string {
    return `${attemptId}.${secret}`;
  }

  parseMagicToken(token: string): { attemptId: string; secret: string } | null {
    const separator = token.indexOf('.');
    if (separator <= 0) return null;
    return {
      attemptId: token.slice(0, separator),
      secret: token.slice(separator + 1),
    };
  }

  private hash(attemptId: string, secret: string): Buffer {
    const key = this.config.get('LOGIN_CHALLENGE_HMAC_KEY');
    return createHmac('sha256', key).update(`${attemptId}:${secret}`).digest();
  }
}
