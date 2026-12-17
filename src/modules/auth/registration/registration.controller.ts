import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Logger,
  Post,
  Res,
  UseFilters,
  UseGuards,
} from '@nestjs/common';
import type { FastifyReply } from 'fastify';
import { RegistrationFailureFilter } from './registration-failure.filter';
import { RegistrationThrottleGuard } from './registration-throttle.guard';
import {
  ConfirmRegistrationDto,
  RegisterDto,
  RegistrationEmailDto,
} from './registration.dto';
import { RegistrationService } from './registration.service';

@Controller('auth/register')
@UseFilters(RegistrationFailureFilter)
export class RegistrationController {
  private readonly audit = new Logger('Registration');

  constructor(private readonly registration: RegistrationService) {}

  @Post()
  @UseGuards(RegistrationThrottleGuard)
  async register(
    @Body() dto: RegisterDto,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    const result = await this.registration.register(dto);
    if ('confirmationRequired' in result) {
      reply.code(HttpStatus.ACCEPTED);
    }
    this.audit.log({ event: 'registration.created', status: reply.statusCode });
    return result;
  }

  @Post('confirm')
  @HttpCode(HttpStatus.OK)
  async confirm(@Body() dto: ConfirmRegistrationDto) {
    const user = await this.registration.confirm(dto);
    this.audit.log({ event: 'registration.confirmed', userId: user.id });
    return user;
  }

  @Post('resend')
  @UseGuards(RegistrationThrottleGuard)
  @HttpCode(HttpStatus.ACCEPTED)
  resend(@Body() dto: RegistrationEmailDto) {
    return this.registration.resend(dto.email);
  }
}
