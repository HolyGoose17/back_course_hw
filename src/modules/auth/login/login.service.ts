import { createHmac, randomUUID } from 'node:crypto';
import {
  Injectable,
  Logger,
  OnModuleInit,
  ServiceUnavailableException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Transactional } from 'typeorm-transactional';
import { ConfigService } from '@/core/config/config.service';
import { hashPassword, verifyPassword } from '../../users/password';
import { User, UserStatus } from '../../users/user.entity';
import {
  CHALLENGE_TTL_SECONDS,
  MAX_OTP_ATTEMPTS,
  RESEND_SECONDS,
} from '../auth.constants';
import {
  InvalidChallengeException,
  InvalidCredentialsException,
  InvalidSessionException,
  MailUndeliveredException,
  RetryLaterException,
} from '../auth.exceptions';
import { CredentialLimiter } from './credential-limiter';
import { JwtService, type TokenPair } from './jwt';
import { LoginAttempt, type LoginConsumedReason } from './login-attempt.entity';
import { LoginMailer } from './login-mailer';
import { LoginSecrets } from './login-secrets';
import type { ConfirmLoginDto, LoginDto } from './login.dto';

export type ChallengeResponse = {
  confirmationRequired: true;
  method: 'otp' | 'magic_link';
  attemptId: string;
  expiresInSeconds: number;
  resendAfterSeconds: number;
};

@Injectable()
export class LoginService implements OnModuleInit {
  private dummyHash = '';
  private readonly audit = new Logger('Auth');

  constructor(
    @InjectRepository(User) private readonly users: Repository<User>,
    @InjectRepository(LoginAttempt)
    private readonly attempts: Repository<LoginAttempt>,
    private readonly config: ConfigService,
    private readonly secrets: LoginSecrets,
    private readonly mailer: LoginMailer,
    private readonly jwt: JwtService,
    private readonly failures: CredentialLimiter,
  ) {}

  async onModuleInit() {
    this.dummyHash = await hashPassword(randomUUID());
  }

  async login(dto: LoginDto, ip: string, requestId: string) {
    this.failures.assert(dto.email, ip);
    let user: User | null;
    try {
      user = await this.users
        .createQueryBuilder('user')
        .addSelect('user.passwordHash')
        .where('user.email = :email', { email: dto.email })
        .getOne();
    } catch {
      this.audit.warn({ event: 'login.database_unavailable', requestId });
      throw new ServiceUnavailableException();
    }
    const matches = await verifyPassword(
      dto.password,
      user?.passwordHash ?? this.dummyHash,
    );
    if (!user || !matches || user.status !== UserStatus.Active) {
      this.failures.fail(dto.email, ip);
      this.audit.warn({
        event: 'login.failed',
        requestId,
        subject: this.subject(user?.id, dto.email),
        reason: !user ? 'unknown' : !matches ? 'password' : 'user_inactive',
      });
      throw new InvalidCredentialsException();
    }

    if (!this.config.get('LOGIN_EMAIL_CONFIRMATION_ENABLED')) {
      this.audit.log({ event: 'login.succeeded', requestId, userId: user.id });
      return this.issueTokens(user.id);
    }

    const open = await this.findOpen(user.id);
    const wait = open ? this.resendWait(open.lastSentAt) : 0;
    if (wait > 0) {
      this.audit.warn({
        event: 'login.challenge.rate_limited',
        requestId,
        userId: user.id,
        attemptId: open?.id,
      });
      throw new RetryLaterException(wait);
    }

    const issued = await this.replaceChallenge(user.id);
    return this.deliver(user.email, issued, requestId);
  }

  async confirm(dto: ConfirmLoginDto, requestId: string): Promise<TokenPair> {
    const parsed = this.parseConfirm(dto);
    const tokens = await this.completeChallenge(parsed, requestId);
    if (!tokens) throw new InvalidChallengeException();
    return tokens;
  }

  async resend(
    attemptId: string,
    requestId: string,
  ): Promise<ChallengeResponse> {
    const issued = await this.renewChallenge(attemptId, requestId);
    const email = issued.attempt.user.email;
    return this.deliver(email, issued, requestId);
  }

  async refresh(
    token: string | undefined,
    requestId: string,
  ): Promise<TokenPair> {
    const verified = this.jwt.verify(token, 'refresh');
    if (!verified.ok) {
      this.audit.warn({
        event: 'refresh.failed',
        requestId,
        reason: verified.reason,
      });
      throw new InvalidSessionException();
    }
    try {
      const user = await this.users.findOne({
        where: { id: verified.claims.sub },
        select: { id: true, status: true },
      });
      if (!user || user.status !== UserStatus.Active) {
        this.audit.warn({
          event: 'refresh.failed',
          requestId,
          userId: verified.claims.sub,
          reason: 'user_inactive',
        });
        throw new InvalidSessionException();
      }
      this.audit.log({
        event: 'refresh.succeeded',
        requestId,
        userId: user.id,
      });
      return this.issueTokens(user.id);
    } catch (error) {
      if (error instanceof InvalidSessionException) throw error;
      this.audit.warn({ event: 'refresh.database_unavailable', requestId });
      throw new ServiceUnavailableException();
    }
  }

  private issueTokens(userId: string): TokenPair {
    try {
      return this.jwt.issuePair(userId);
    } catch {
      this.audit.warn({ event: 'auth.jwt.failed', userId });
      throw new ServiceUnavailableException();
    }
  }

  @Transactional()
  private async replaceChallenge(userId: string) {
    const user = await this.users
      .createQueryBuilder('user')
      .where('user.id = :userId', { userId })
      .setLock('pessimistic_write')
      .getOne();
    if (!user || user.status !== UserStatus.Active) {
      throw new InvalidCredentialsException();
    }
    const previous = await this.lockOpen(userId);
    if (previous) {
      const wait = this.resendWait(previous.lastSentAt);
      if (wait > 0) throw new RetryLaterException(wait);
      await this.consume(previous, 'replaced');
    }
    const attempt = this.attempts.create({
      id: randomUUID(),
      user,
      method: this.config.get('LOGIN_EMAIL_CONFIRMATION_METHOD'),
    });
    const secret = this.secrets.issue(attempt);
    await this.attempts.insert(attempt);
    return { attempt, secret };
  }

  @Transactional()
  private async completeChallenge(
    parsed: { attemptId: string; secret: string; otp: boolean },
    requestId: string,
  ): Promise<TokenPair | null> {
    const userId = await this.peekUserId(parsed.attemptId);
    if (!userId) return null;
    await this.lockUser(userId);
    const attempt = await this.lockAttempt(parsed.attemptId);
    if (!attempt) return null;
    if (
      attempt.attempts >= MAX_OTP_ATTEMPTS &&
      attempt.consumedReason === 'attempts_exhausted'
    ) {
      throw new RetryLaterException(RESEND_SECONDS);
    }
    if (attempt.consumedAt) return null;
    if (this.isExpired(attempt.lastSentAt)) {
      this.audit.warn({
        event: 'login.challenge.expired',
        requestId,
        attemptId: attempt.id,
        userId,
      });
      return null;
    }
    if (attempt.user.status !== UserStatus.Active) {
      await this.consume(attempt, 'user_inactive');
      this.audit.warn({
        event: 'login.challenge.user_inactive',
        requestId,
        attemptId: attempt.id,
        userId,
      });
      throw new InvalidCredentialsException();
    }
    if (!this.secrets.matches(attempt, parsed.secret)) {
      if (!parsed.otp) {
        this.audit.warn({
          event: 'login.challenge.invalid',
          requestId,
          attemptId: attempt.id,
          userId,
          method: attempt.method,
        });
        return null;
      }
      attempt.attempts += 1;
      if (attempt.attempts >= MAX_OTP_ATTEMPTS) {
        await this.consume(attempt, 'attempts_exhausted');
        this.audit.warn({
          event: 'login.challenge.exhausted',
          requestId,
          attemptId: attempt.id,
          userId,
        });
        return null;
      }
      await this.attempts.update(attempt.id, { attempts: attempt.attempts });
      this.audit.warn({
        event: 'login.challenge.invalid',
        requestId,
        attemptId: attempt.id,
        userId,
        method: 'otp',
      });
      return null;
    }
    const tokens = this.issueTokens(attempt.user.id);
    await this.consume(attempt, 'confirmed');
    this.audit.log({
      event: 'login.challenge.confirmed',
      requestId,
      attemptId: attempt.id,
      userId: attempt.user.id,
      method: attempt.method,
    });
    return tokens;
  }

  @Transactional()
  private async renewChallenge(attemptId: string, requestId: string) {
    const userId = await this.peekUserId(attemptId);
    if (!userId) throw new InvalidChallengeException();
    const user = await this.lockUser(userId);
    const attempt = await this.lockAttempt(attemptId);
    if (!attempt || attempt.consumedReason === 'replaced') {
      throw new InvalidChallengeException();
    }
    if (attempt.consumedReason === 'attempts_exhausted') {
      throw new RetryLaterException(RESEND_SECONDS);
    }
    if (attempt.consumedAt || !user || user.status !== UserStatus.Active) {
      throw new InvalidChallengeException();
    }
    const wait = this.resendWait(attempt.lastSentAt);
    if (wait > 0) throw new RetryLaterException(wait);
    const secret = this.secrets.issue(attempt);
    await this.attempts.update(attempt.id, {
      secretHash: attempt.secretHash,
      lastSentAt: attempt.lastSentAt,
      attempts: 0,
      consumedAt: null,
      consumedReason: null,
    });
    this.audit.log({
      event: 'login.challenge.resent',
      requestId,
      attemptId: attempt.id,
      userId,
      method: attempt.method,
    });
    return { attempt, secret };
  }

  private async deliver(
    email: string,
    issued: { attempt: LoginAttempt; secret: string },
    requestId: string,
  ): Promise<ChallengeResponse> {
    const payload = {
      confirmationRequired: true as const,
      method: issued.attempt.method,
      attemptId: issued.attempt.id,
      expiresInSeconds: CHALLENGE_TTL_SECONDS,
      resendAfterSeconds: RESEND_SECONDS,
    };
    const secret =
      issued.attempt.method === 'magic_link'
        ? this.secrets.mailToken(issued.attempt.id, issued.secret)
        : issued.secret;
    try {
      await this.mailer.send(email, issued.attempt.method, secret);
    } catch {
      this.audit.warn({
        event: 'login.email.failed',
        requestId,
        attemptId: issued.attempt.id,
        userId: issued.attempt.user.id,
        method: issued.attempt.method,
      });
      throw new MailUndeliveredException({
        confirmationRequired: true,
        method: issued.attempt.method,
        attemptId: issued.attempt.id,
        retryAfterSeconds: RESEND_SECONDS,
      });
    }
    this.audit.log({
      event: 'login.challenge.created',
      requestId,
      attemptId: issued.attempt.id,
      userId: issued.attempt.user.id,
      method: issued.attempt.method,
    });
    return payload;
  }

  private parseConfirm(dto: ConfirmLoginDto) {
    if (dto.token !== undefined) {
      if (dto.code !== undefined || dto.attemptId !== undefined) {
        throw new InvalidChallengeException();
      }
      const parsed = this.secrets.parseMagicToken(dto.token);
      if (!parsed) throw new InvalidChallengeException();
      return { ...parsed, otp: false };
    }
    if (!dto.attemptId || !dto.code) throw new InvalidChallengeException();
    return { attemptId: dto.attemptId, secret: dto.code, otp: true };
  }

  private async peekUserId(attemptId: string): Promise<string | null> {
    const row = await this.attempts
      .createQueryBuilder('attempt')
      .select(['attempt.id', 'user.id'])
      .innerJoin('attempt.user', 'user')
      .where('attempt.id = :attemptId', { attemptId })
      .getOne();
    return row?.user.id ?? null;
  }

  private lockUser(userId: string) {
    return this.users
      .createQueryBuilder('user')
      .where('user.id = :userId', { userId })
      .setLock('pessimistic_write')
      .getOne();
  }

  private lockAttempt(attemptId: string) {
    return this.attempts
      .createQueryBuilder('attempt')
      .addSelect('attempt.secretHash')
      .innerJoinAndSelect('attempt.user', 'user')
      .where('attempt.id = :attemptId', { attemptId })
      .setLock('pessimistic_write')
      .getOne();
  }

  private findOpen(userId: string) {
    return this.attempts
      .createQueryBuilder('attempt')
      .innerJoin('attempt.user', 'user')
      .where('user.id = :userId', { userId })
      .andWhere('attempt.consumedAt IS NULL')
      .getOne();
  }

  private lockOpen(userId: string) {
    return this.attempts
      .createQueryBuilder('attempt')
      .addSelect('attempt.secretHash')
      .innerJoinAndSelect('attempt.user', 'user')
      .where('user.id = :userId', { userId })
      .andWhere('attempt.consumedAt IS NULL')
      .setLock('pessimistic_write')
      .getOne();
  }

  private consume(attempt: LoginAttempt, reason: LoginConsumedReason) {
    attempt.consumedAt = new Date();
    attempt.consumedReason = reason;
    return this.attempts.update(attempt.id, {
      consumedAt: attempt.consumedAt,
      consumedReason: reason,
      attempts: attempt.attempts,
    });
  }

  private resendWait(lastSentAt: Date): number {
    const elapsed = Date.now() - lastSentAt.getTime();
    const remaining = RESEND_SECONDS * 1000 - elapsed;
    return remaining > 0 ? Math.ceil(remaining / 1000) : 0;
  }

  private isExpired(lastSentAt: Date): boolean {
    return Date.now() - lastSentAt.getTime() >= CHALLENGE_TTL_SECONDS * 1000;
  }

  private subject(userId: string | undefined, email: string): string {
    if (userId) return userId;
    return createHmac('sha256', this.config.get('LOGIN_AUDIT_HMAC_KEY'))
      .update(email)
      .digest('base64url');
  }
}
