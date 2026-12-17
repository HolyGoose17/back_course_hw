import { Injectable } from '@nestjs/common';
import {
  LOGIN_FAILURE_LIMIT,
  LOGIN_FAILURE_WINDOW_MS,
} from '../auth.constants';
import { RetryLaterException } from '../auth.exceptions';

@Injectable()
export class CredentialLimiter {
  private readonly hits = new Map<string, number[]>();

  assert(email: string, ip: string) {
    if (this.prune(email, ip).length >= LOGIN_FAILURE_LIMIT) {
      throw new RetryLaterException(Math.ceil(LOGIN_FAILURE_WINDOW_MS / 1000));
    }
  }

  fail(email: string, ip: string) {
    const times = this.prune(email, ip);
    times.push(Date.now());
    this.hits.set(this.key(email, ip), times);
  }

  private prune(email: string, ip: string): number[] {
    const now = Date.now();
    const times = (this.hits.get(this.key(email, ip)) ?? []).filter(
      (stamp) => now - stamp < LOGIN_FAILURE_WINDOW_MS,
    );
    this.hits.set(this.key(email, ip), times);
    return times;
  }

  private key(email: string, ip: string): string {
    return `${ip}:${email}`;
  }
}
