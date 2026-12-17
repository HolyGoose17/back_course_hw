import { Injectable } from '@nestjs/common';
import { HealthCheckService, HealthCheckResult } from '@nestjs/terminus';
import { AuthKeysHealthIndicator } from './auth-keys.health';

@Injectable()
export class HealthService {
  constructor(
    private readonly healthCheckService: HealthCheckService,
    private readonly authKeys: AuthKeysHealthIndicator,
  ) {}

  getEmptyResponse(): HealthCheckResult {
    return {
      status: 'ok',
      details: {},
    };
  }

  checkHealth() {
    return this.healthCheckService.check([
      () => this.authKeys.isHealthy('auth_keys'),
    ]);
  }

  checkReadiness() {
    return this.healthCheckService.check([
      () => this.authKeys.isHealthy('auth_keys'),
    ]);
  }
}
