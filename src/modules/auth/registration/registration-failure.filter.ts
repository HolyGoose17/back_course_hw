import {
  type ArgumentsHost,
  Catch,
  HttpException,
  InternalServerErrorException,
  Logger,
} from '@nestjs/common';
import { BaseExceptionFilter } from '@nestjs/core';
import type { FastifyRequest } from 'fastify';

@Catch()
export class RegistrationFailureFilter extends BaseExceptionFilter {
  private readonly audit = new Logger('Registration');

  catch(error: unknown, host: ArgumentsHost) {
    const request = host.switchToHttp().getRequest<FastifyRequest>();
    // Never pass raw database errors (including query parameters) to the logger.
    const exception =
      error instanceof HttpException
        ? error
        : new InternalServerErrorException();
    this.audit.warn({
      event: 'registration.failed',
      route: request.routeOptions.url,
      status: exception.getStatus(),
    });
    super.catch(exception, host);
  }
}
