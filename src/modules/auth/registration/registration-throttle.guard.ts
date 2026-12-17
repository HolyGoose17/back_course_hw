import { Inject, Injectable } from '@nestjs/common';
import { ThrottlerGuard, type ThrottlerRequest } from '@nestjs/throttler';
import { ConfigService } from '@/core/config/config.service';

@Injectable()
export class RegistrationThrottleGuard extends ThrottlerGuard {
  @Inject(ConfigService)
  private readonly config: ConfigService;

  protected handleRequest(request: ThrottlerRequest) {
    return super.handleRequest({
      ...request,
      limit: this.config.get('REGISTRATION_LIMIT_PER_MINUTE'),
      ttl: 60_000,
      blockDuration: 60_000,
    });
  }
}
