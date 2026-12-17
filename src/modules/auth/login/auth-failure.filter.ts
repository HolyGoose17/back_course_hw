import {
  type ArgumentsHost,
  Catch,
  HttpException,
  InternalServerErrorException,
  Logger,
} from '@nestjs/common';
import { BaseExceptionFilter } from '@nestjs/core';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { RetryLaterException } from '../auth.exceptions';

@Catch()
export class AuthFailureFilter extends BaseExceptionFilter {
  private readonly audit = new Logger('Auth');

  catch(error: unknown, host: ArgumentsHost) {
    const request = host.switchToHttp().getRequest<FastifyRequest>();
    const reply = host.switchToHttp().getResponse<FastifyReply>();
    const exception =
      error instanceof HttpException
        ? error
        : new InternalServerErrorException();
    if (error instanceof RetryLaterException) {
      void reply.header('Retry-After', String(error.retryAfterSeconds));
    }
    this.audit.warn({
      event: 'auth.failed',
      requestId: request.id,
      route: request.routeOptions.url,
      status: exception.getStatus(),
    });
    super.catch(exception, host);
  }
}
