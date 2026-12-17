import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Logger,
  Post,
  Req,
  Res,
  UseFilters,
  UseGuards,
} from '@nestjs/common';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { clearAuthCookies, setAuthCookies } from './auth-cookies';
import { AuthFailureFilter } from './auth-failure.filter';
import { CsrfGuard } from './csrf.guard';
import { ConfirmLoginDto, LoginDto, ResendLoginDto } from './login.dto';
import { LoginService } from './login.service';
import {
  LoginThrottleGuard,
  RefreshThrottleGuard,
} from './login-throttle.guard';
import { REFRESH_COOKIE } from '../auth.constants';
import { apiOriginOf, isCrossSite } from './origin';

@Controller('auth')
@UseFilters(AuthFailureFilter)
@UseGuards(CsrfGuard)
export class LoginController {
  private readonly audit = new Logger('Auth');

  constructor(private readonly sessions: LoginService) {}

  @Post('login')
  @UseGuards(LoginThrottleGuard)
  async login(
    @Body() dto: LoginDto,
    @Req() request: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    const result = await this.sessions.login(dto, request.ip, request.id);
    if ('access' in result) {
      setAuthCookies(reply, result, this.sameSite(request));
      reply.code(HttpStatus.NO_CONTENT);
      return;
    }
    reply.code(HttpStatus.ACCEPTED);
    return result;
  }

  @Post('login/confirm')
  @HttpCode(HttpStatus.NO_CONTENT)
  async confirm(
    @Body() dto: ConfirmLoginDto,
    @Req() request: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    const tokens = await this.sessions.confirm(dto, request.id);
    setAuthCookies(reply, tokens, this.sameSite(request));
  }

  @Post('login/resend')
  @UseGuards(LoginThrottleGuard)
  @HttpCode(HttpStatus.ACCEPTED)
  resend(@Body() dto: ResendLoginDto, @Req() request: FastifyRequest) {
    return this.sessions.resend(dto.attemptId, request.id);
  }

  @Post('refresh')
  @UseGuards(RefreshThrottleGuard)
  @HttpCode(HttpStatus.NO_CONTENT)
  async refresh(
    @Req() request: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    const cookie = request.cookies?.[REFRESH_COOKIE];
    const tokens = await this.sessions.refresh(
      typeof cookie === 'string' ? cookie : undefined,
      request.id,
    );
    setAuthCookies(reply, tokens, this.sameSite(request));
  }

  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  logout(
    @Req() request: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    clearAuthCookies(reply, this.sameSite(request));
    this.audit.log({ event: 'logout', requestId: request.id });
  }

  private sameSite(request: FastifyRequest): 'strict' | 'none' {
    return isCrossSite(
      request.headers.origin,
      apiOriginOf(request.protocol, request.host),
    )
      ? 'none'
      : 'strict';
  }
}
