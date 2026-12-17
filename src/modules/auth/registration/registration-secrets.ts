import {
  createHmac,
  randomBytes,
  randomInt,
  timingSafeEqual,
} from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@/core/config/config.service';
import type { RegistrationAttempt } from './registration-attempt.entity';

@Injectable()
export class RegistrationSecrets {
  constructor(private readonly config: ConfigService) {}

  issue(attempt: RegistrationAttempt): string {
    const previous = attempt.secretMac;
    let secret: string;
    do {
      if (attempt.method === 'otp') {
        secret = randomInt(1_000_000).toString().padStart(6, '0');
        attempt.secretMac = this.otpMac(attempt.id, secret);
      } else {
        secret = randomBytes(32).toString('base64url');
        attempt.secretMac = this.tokenMac(secret);
      }
    } while (previous?.equals(attempt.secretMac));

    attempt.issuedAt = new Date();
    attempt.failedEntries = 0;
    return secret;
  }

  matchesCode(attempt: RegistrationAttempt, code: string): boolean {
    return timingSafeEqual(attempt.secretMac, this.otpMac(attempt.id, code));
  }

  tokenMac(token: string): Buffer {
    return this.mac(`magic_link:${token}`);
  }

  private otpMac(id: string, code: string): Buffer {
    return this.mac(`otp:${id}:${code}`);
  }

  private mac(value: string): Buffer {
    const key = this.config.getOrThrow<string>('REGISTRATION_HMAC_KEY');
    return createHmac('sha256', key).update(value).digest();
  }
}
