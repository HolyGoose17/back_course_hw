import { Module } from '@nestjs/common';
import { TerminusModule } from '@nestjs/terminus';

import { AuthKeysHealthIndicator } from './auth-keys.health';
import { HealthController } from './health.controller';
import { HealthService } from './health.service';

@Module({
  imports: [TerminusModule],
  controllers: [HealthController],
  providers: [HealthService, AuthKeysHealthIndicator],
})
export class HealthModule {}
