import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  Injectable,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { ThrottlerException } from '@nestjs/throttler';
import { QueryFailedError, Repository } from 'typeorm';
import { Transactional } from 'typeorm-transactional';
import { ConfigService } from '@/core/config/config.service';
import { hashPassword } from '../../users/password';
import { User, UserStatus } from '../../users/user.entity';
import { RegistrationAttempt } from './registration-attempt.entity';
import { RegistrationMailer } from './registration-mailer';
import { RegistrationSecrets } from './registration-secrets';
import type { ConfirmRegistrationDto, RegisterDto } from './registration.dto';

const TTL_SECONDS = 600;
const RESEND_SECONDS = 60;
const MAX_FAILURES = 5;
const INVALID_CONFIRMATION = 'Invalid or expired confirmation';

function activeUser({ id, email }: User) {
  return { id, email, status: UserStatus.Active };
}

interface Delivery {
  attempt: RegistrationAttempt;
  secret: string;
}

@Injectable()
export class RegistrationService {
  constructor(
    @InjectRepository(User) private readonly users: Repository<User>,
    @InjectRepository(RegistrationAttempt)
    private readonly attempts: Repository<RegistrationAttempt>,
    private readonly config: ConfigService,
    private readonly secrets: RegistrationSecrets,
    private readonly mailer: RegistrationMailer,
  ) {}

  async register({ email, password }: RegisterDto) {
    const passwordHash = await hashPassword(password);
    const result = await this.createUser(email, passwordHash);
    // SMTP must run only after the user and attempt have committed.
    return 'attempt' in result ? this.deliver(result) : result;
  }

  @Transactional()
  private async createUser(email: string, passwordHash: string) {
    const pending = this.config.get('REGISTRATION_CONFIRMATION_ENABLED');
    const user = this.users.create({
      email,
      passwordHash,
      status: pending ? UserStatus.Pending : UserStatus.Active,
    });
    try {
      const inserted = await this.users.insert(user);
      user.id = String(inserted.identifiers[0].id);
    } catch (error) {
      if (error instanceof QueryFailedError) {
        const pg = error.driverError as Error & {
          code?: string;
          constraint?: string;
        };
        if (pg.code === '23505' && pg.constraint === 'uq_users_email') {
          throw new ConflictException('Email already registered');
        }
      }
      throw error;
    }
    if (!pending) return activeUser(user);

    const attempt = this.attempts.create({
      id: randomUUID(),
      user,
      method: this.config.get('REGISTRATION_CONFIRMATION_METHOD'),
    });
    const secret = this.secrets.issue(attempt);
    await this.attempts.insert(attempt);
    return { attempt, secret };
  }

  async confirm(dto: ConfirmRegistrationDto) {
    const user = await this.verify(dto);
    // Throw outside the transaction so an incorrect entry stays counted.
    if (!user) throw new BadRequestException(INVALID_CONFIRMATION);
    return activeUser(user);
  }

  @Transactional()
  private async verify({ attemptId, code, token }: ConfirmRegistrationDto) {
    const query = this.lockPending();
    if (token !== undefined) {
      if (
        code !== undefined ||
        attemptId !== undefined ||
        !this.config.get('REGISTRATION_HMAC_KEY')
      )
        return null;
      query.andWhere({
        method: 'magic_link',
        secretMac: this.secrets.tokenMac(token),
      });
    } else {
      if (!attemptId || !code) return null;
      query.andWhere({ method: 'otp', id: attemptId });
    }

    const attempt = await query.getOne();
    if (!attempt) return null;
    if (attempt.failedEntries >= MAX_FAILURES) {
      throw new ThrottlerException('Confirmation attempts exhausted');
    }
    if (Date.now() - attempt.issuedAt.getTime() >= TTL_SECONDS * 1000) {
      return null;
    }
    if (code !== undefined && !this.secrets.matchesCode(attempt, code)) {
      await this.attempts.increment({ id: attempt.id }, 'failedEntries', 1);
      return null;
    }

    await this.users.update(attempt.user.id, { status: UserStatus.Active });
    await this.attempts.delete(attempt.id);
    return attempt.user;
  }

  async resend(email: string) {
    return this.deliver(await this.renew(email));
  }

  @Transactional()
  private async renew(email: string): Promise<Delivery> {
    const attempt = await this.lockPending()
      .andWhere('account.email = :email', { email })
      .getOne();
    if (!attempt) throw new BadRequestException(INVALID_CONFIRMATION);
    if (Date.now() - attempt.issuedAt.getTime() < RESEND_SECONDS * 1000) {
      throw new ThrottlerException('Wait before requesting another email');
    }

    const secret = this.secrets.issue(attempt);
    await this.attempts.update(attempt.id, {
      secretMac: attempt.secretMac,
      issuedAt: attempt.issuedAt,
      failedEntries: attempt.failedEntries,
    });
    return { attempt, secret };
  }

  private lockPending() {
    return this.attempts
      .createQueryBuilder('attempt')
      .addSelect('attempt.secretMac')
      .innerJoinAndSelect('attempt.user', 'account')
      .where('account.status = :status', { status: UserStatus.Pending })
      .setLock('pessimistic_write');
  }

  private async deliver({ attempt, secret }: Delivery) {
    await this.mailer.send(attempt.user.email, attempt.method, secret);
    return {
      confirmationRequired: true,
      method: attempt.method,
      attemptId: attempt.id,
      expiresInSeconds: TTL_SECONDS,
      resendAfterSeconds: RESEND_SECONDS,
    };
  }
}
