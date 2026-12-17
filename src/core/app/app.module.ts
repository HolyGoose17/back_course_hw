import { Module } from '@nestjs/common';

import { ConfigModule } from '@/core/config/config.module';
import { DatabaseModule } from '@/core/database/database.module';
import { HealthModule } from '@/core/health/health.module';
import { AuthModule } from '@/modules/auth/auth.module';

@Module({
  imports: [ConfigModule, DatabaseModule, HealthModule, AuthModule],
})
export class AppModule {}
