import { Injectable } from '@nestjs/common';
import { ThrottlerGuard, type ThrottlerRequest } from '@nestjs/throttler';
import { LOGIN_IP_LIMIT, REFRESH_IP_LIMIT } from '../auth.constants';

@Injectable()
export class LoginThrottleGuard extends ThrottlerGuard {
  protected handleRequest(request: ThrottlerRequest) {
    return super.handleRequest({
      ...request,
      limit: LOGIN_IP_LIMIT,
      ttl: 60_000,
      blockDuration: 60_000,
    });
  }
}

@Injectable()
export class RefreshThrottleGuard extends ThrottlerGuard {
  protected handleRequest(request: ThrottlerRequest) {
    return super.handleRequest({
      ...request,
      limit: REFRESH_IP_LIMIT,
      ttl: 60_000,
      blockDuration: 60_000,
    });
  }
}
