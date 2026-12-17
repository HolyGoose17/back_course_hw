import type { FastifyReply } from 'fastify';
import {
  ACCESS_COOKIE,
  ACCESS_TTL_SECONDS,
  REFRESH_COOKIE,
  REFRESH_TTL_SECONDS,
} from '../auth.constants';
import type { TokenPair } from './jwt';

type SameSite = 'strict' | 'none';

function base(sameSite: SameSite) {
  return {
    httpOnly: true,
    secure: true as const,
    sameSite,
    signed: false as const,
  };
}

export function setAuthCookies(
  reply: FastifyReply,
  tokens: TokenPair,
  sameSite: SameSite,
) {
  const options = base(sameSite);
  reply.setCookie(ACCESS_COOKIE, tokens.access, {
    ...options,
    path: '/',
    maxAge: ACCESS_TTL_SECONDS,
  });
  reply.setCookie(REFRESH_COOKIE, tokens.refresh, {
    ...options,
    path: '/auth/refresh',
    maxAge: REFRESH_TTL_SECONDS,
  });
}

export function clearAuthCookies(reply: FastifyReply, sameSite: SameSite) {
  const options = base(sameSite);
  reply.setCookie(ACCESS_COOKIE, '', {
    ...options,
    path: '/',
    maxAge: 0,
  });
  reply.setCookie(REFRESH_COOKIE, '', {
    ...options,
    path: '/auth/refresh',
    maxAge: 0,
  });
}
