import {
  BadRequestException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';

export class InvalidCredentialsException extends UnauthorizedException {
  constructor() {
    super({
      statusCode: 401,
      code: 'invalid_credentials',
      message: 'Invalid credentials',
    });
  }
}

export class InvalidSessionException extends UnauthorizedException {
  constructor() {
    super({
      statusCode: 401,
      code: 'invalid_session',
      message: 'Invalid session',
    });
  }
}

export class CsrfRejectedException extends ForbiddenException {
  constructor() {
    super({
      statusCode: 403,
      code: 'csrf_rejected',
      message: 'CSRF check failed',
    });
  }
}

export class InvalidChallengeException extends BadRequestException {
  constructor() {
    super({
      statusCode: 400,
      code: 'invalid_challenge',
      message: 'Invalid or expired confirmation',
    });
  }
}

export class RetryLaterException extends HttpException {
  constructor(readonly retryAfterSeconds: number) {
    super(
      {
        statusCode: 429,
        code: 'too_many_requests',
        retryAfterSeconds,
        message: 'Too many requests',
      },
      HttpStatus.TOO_MANY_REQUESTS,
    );
  }
}

export class MailUndeliveredException extends ServiceUnavailableException {
  constructor(
    readonly body?: {
      confirmationRequired: true;
      method: 'otp' | 'magic_link';
      attemptId: string;
      retryAfterSeconds: number;
    },
  ) {
    super({
      statusCode: 503,
      code: 'email_not_sent',
      message: 'Confirmation email not sent',
      ...body,
    });
  }
}
