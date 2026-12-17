import { createHmac, timingSafeEqual } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@/core/config/config.service';
import {
  ACCESS_TTL_SECONDS,
  JWT_CLOCK_SKEW_SECONDS,
  REFRESH_TTL_SECONDS,
} from '../auth.constants';

export type TokenUse = 'access' | 'refresh';
export type JwtFailure =
  | 'missing'
  | 'malformed'
  | 'signature'
  | 'expired'
  | 'claims'
  | 'token_use';

export interface TokenPair {
  access: string;
  refresh: string;
}

interface JwtClaims {
  sub: string;
  iss: string;
  aud: string;
  iat: number;
  exp: number;
  token_use: TokenUse;
}

export type JwtVerifyResult =
  | { ok: true; claims: JwtClaims }
  | { ok: false; reason: JwtFailure };

function encode(value: object | Buffer): string {
  const buffer = Buffer.isBuffer(value)
    ? value
    : Buffer.from(JSON.stringify(value));
  return buffer.toString('base64url');
}

function sign(payload: JwtClaims, secret: string): string {
  const header = encode({ alg: 'HS256', typ: 'JWT' });
  const body = encode(payload);
  const data = `${header}.${body}`;
  return `${data}.${encode(createHmac('sha256', secret).update(data).digest())}`;
}

@Injectable()
export class JwtService {
  constructor(private readonly config: ConfigService) {}

  issuePair(userId: string, now = Date.now()): TokenPair {
    const iat = Math.floor(now / 1000);
    const iss = this.config.get('JWT_ISSUER');
    const aud = this.config.get('JWT_AUDIENCE');
    const access = sign(
      {
        sub: userId,
        iss,
        aud,
        iat,
        exp: iat + ACCESS_TTL_SECONDS,
        token_use: 'access',
      },
      this.config.get('JWT_ACCESS_SECRET'),
    );
    const refresh = sign(
      {
        sub: userId,
        iss,
        aud,
        iat,
        exp: iat + REFRESH_TTL_SECONDS,
        token_use: 'refresh',
      },
      this.config.get('JWT_REFRESH_SECRET'),
    );
    if (!access || !refresh) {
      throw new Error('JWT signing failed');
    }
    return { access, refresh };
  }

  verify(token: string | undefined, use: TokenUse): JwtVerifyResult {
    if (!token) return { ok: false, reason: 'missing' };
    const parts = token.split('.');
    if (parts.length !== 3) return { ok: false, reason: 'malformed' };
    const [headerPart, payloadPart, signaturePart] = parts;
    let header: { alg?: string };
    let payload: Partial<JwtClaims>;
    try {
      header = JSON.parse(Buffer.from(headerPart, 'base64url').toString()) as {
        alg?: string;
      };
      payload = JSON.parse(
        Buffer.from(payloadPart, 'base64url').toString(),
      ) as Partial<JwtClaims>;
    } catch {
      return { ok: false, reason: 'malformed' };
    }
    if (header.alg !== 'HS256') return { ok: false, reason: 'malformed' };

    const secret =
      use === 'access'
        ? this.config.get('JWT_ACCESS_SECRET')
        : this.config.get('JWT_REFRESH_SECRET');
    const data = `${headerPart}.${payloadPart}`;
    const expected = createHmac('sha256', secret).update(data).digest();
    let actual: Buffer;
    try {
      actual = Buffer.from(signaturePart, 'base64url');
    } catch {
      return { ok: false, reason: 'malformed' };
    }
    if (
      actual.length !== expected.length ||
      !timingSafeEqual(actual, expected)
    ) {
      return { ok: false, reason: 'signature' };
    }

    const now = Math.floor(Date.now() / 1000);
    if (typeof payload.exp !== 'number') return { ok: false, reason: 'claims' };
    if (payload.exp + JWT_CLOCK_SKEW_SECONDS < now) {
      return { ok: false, reason: 'expired' };
    }
    if (
      typeof payload.iat !== 'number' ||
      payload.iat - JWT_CLOCK_SKEW_SECONDS > now ||
      payload.iss !== this.config.get('JWT_ISSUER') ||
      payload.aud !== this.config.get('JWT_AUDIENCE') ||
      typeof payload.sub !== 'string' ||
      payload.sub.length === 0
    ) {
      return { ok: false, reason: 'claims' };
    }
    if (payload.token_use !== use) return { ok: false, reason: 'token_use' };
    return { ok: true, claims: payload as JwtClaims };
  }
}
