import {
  CanActivate,
  ExecutionContext,
  Injectable,
  Logger,
} from '@nestjs/common';
import type { FastifyRequest } from 'fastify';
import { ConfigService } from '@/core/config/config.service';
import { CsrfRejectedException } from '../auth.exceptions';
import { CSRF_HEADER, CSRF_HEADER_VALUE } from '../auth.constants';
import { apiOriginOf, isCrossOrigin, parseTrustedOrigins } from './origin';

@Injectable()
export class CsrfGuard implements CanActivate {
  private readonly audit = new Logger('Auth');

  constructor(private readonly config: ConfigService) {}

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<FastifyRequest>();
    const origin = request.headers.origin;
    const local = apiOriginOf(request.protocol, request.host);
    if (!isCrossOrigin(origin, local)) return true;

    const trusted = parseTrustedOrigins(
      this.config.get('AUTH_TRUSTED_ORIGINS'),
    );
    const header = request.headers[CSRF_HEADER];
    if (!origin || !trusted.includes(origin) || header !== CSRF_HEADER_VALUE) {
      this.audit.warn({
        event: 'auth.csrf.rejected',
        requestId: request.id,
        reason: !origin || !trusted.includes(origin) ? 'origin' : 'header',
      });
      throw new CsrfRejectedException();
    }
    return true;
  }
}
