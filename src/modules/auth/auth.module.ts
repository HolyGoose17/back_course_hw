import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ThrottlerModule } from '@/core/throttler/throttler.module';
import { UsersModule } from '../users/users.module';
import { AccessGuard } from './login/access.guard';
import { CredentialLimiter } from './login/credential-limiter';
import { CsrfGuard } from './login/csrf.guard';
import { JwtService } from './login/jwt';
import { LoginAttempt } from './login/login-attempt.entity';
import { LoginController } from './login/login.controller';
import { LoginMailer } from './login/login-mailer';
import { LoginSecrets } from './login/login-secrets';
import { LoginService } from './login/login.service';
import {
  LoginThrottleGuard,
  RefreshThrottleGuard,
} from './login/login-throttle.guard';
import { RegistrationAttempt } from './registration/registration-attempt.entity';
import { RegistrationMailer } from './registration/registration-mailer';
import { RegistrationSecrets } from './registration/registration-secrets';
import { RegistrationController } from './registration/registration.controller';
import { RegistrationService } from './registration/registration.service';

@Module({
  imports: [
    UsersModule,
    ThrottlerModule,
    TypeOrmModule.forFeature([RegistrationAttempt, LoginAttempt]),
  ],
  controllers: [RegistrationController, LoginController],
  providers: [
    RegistrationService,
    RegistrationMailer,
    RegistrationSecrets,
    LoginService,
    LoginMailer,
    LoginSecrets,
    JwtService,
    CredentialLimiter,
    CsrfGuard,
    AccessGuard,
    LoginThrottleGuard,
    RefreshThrottleGuard,
  ],
  exports: [AccessGuard, JwtService, UsersModule],
})
export class AuthModule {}
