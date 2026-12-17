import {
  CanActivate,
  ExecutionContext,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { FastifyRequest } from 'fastify';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { User, UserStatus } from '../../users/user.entity';
import { ACCESS_COOKIE } from '../auth.constants';
import { InvalidSessionException } from '../auth.exceptions';
import { JwtService } from './jwt';

export type AuthenticatedRequest = FastifyRequest & { userId?: string };

@Injectable()
export class AccessGuard implements CanActivate {
  private readonly audit = new Logger('Auth');

  constructor(
    private readonly jwt: JwtService,
    @InjectRepository(User) private readonly users: Repository<User>,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const token = request.cookies?.[ACCESS_COOKIE];
    const verified = this.jwt.verify(
      typeof token === 'string' ? token : undefined,
      'access',
    );
    if (!verified.ok) {
      this.audit.warn({
        event: 'access.failed',
        requestId: request.id,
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
          event: 'access.failed',
          requestId: request.id,
          userId: verified.claims.sub,
          reason: 'user_inactive',
        });
        throw new InvalidSessionException();
      }
      request.userId = user.id;
      return true;
    } catch (error) {
      if (error instanceof InvalidSessionException) throw error;
      this.audit.warn({
        event: 'access.database_unavailable',
        requestId: request.id,
      });
      throw new ServiceUnavailableException();
    }
  }
}
