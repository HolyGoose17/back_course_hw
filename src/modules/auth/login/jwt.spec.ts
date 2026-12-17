import { createHmac } from 'node:crypto';
import { JwtService } from './jwt';
import type { ConfigService } from '@/core/config/config.service';

describe('JwtService', () => {
  const store: Record<string, string> = {
    JWT_ACCESS_SECRET: 'a'.repeat(32),
    JWT_REFRESH_SECRET: 'b'.repeat(32),
    JWT_ISSUER: 'mnt',
    JWT_AUDIENCE: 'web',
  };
  const config = {
    get: (key: string) => store[key],
  } as ConfigService;
  const jwt = new JwtService(config);

  function sign(
    payload: Record<string, unknown>,
    secret: string,
    alg = 'HS256',
  ) {
    const header = Buffer.from(JSON.stringify({ alg, typ: 'JWT' })).toString(
      'base64url',
    );
    const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
    const data = `${header}.${body}`;
    const signature = createHmac('sha256', secret)
      .update(data)
      .digest()
      .toString('base64url');
    return `${data}.${signature}`;
  }

  it('signs a pair and verifies access and refresh separately', () => {
    const pair = jwt.issuePair('user-1');
    const access = jwt.verify(pair.access, 'access');
    const refresh = jwt.verify(pair.refresh, 'refresh');
    expect(access).toMatchObject({
      ok: true,
      claims: { sub: 'user-1', token_use: 'access', iss: 'mnt', aud: 'web' },
    });
    expect(refresh).toMatchObject({
      ok: true,
      claims: { sub: 'user-1', token_use: 'refresh' },
    });
    expect(jwt.verify(pair.access, 'refresh')).toEqual({
      ok: false,
      reason: 'signature',
    });
    expect(jwt.verify(undefined, 'access')).toEqual({
      ok: false,
      reason: 'missing',
    });
    expect(jwt.verify('a.b', 'access')).toEqual({
      ok: false,
      reason: 'malformed',
    });
    expect(jwt.verify(pair.access.replace(/.$/, 'x'), 'access')).toEqual({
      ok: false,
      reason: 'signature',
    });
  });

  it('classifies expired, claim and algorithm failures without leaking details', () => {
    const expired = jwt.issuePair('user-1', Date.now() - 16 * 60 * 1000);
    expect(jwt.verify(expired.access, 'access')).toEqual({
      ok: false,
      reason: 'expired',
    });
    const pair = jwt.issuePair('user-1');
    store.JWT_ISSUER = 'other';
    expect(jwt.verify(pair.access, 'access')).toEqual({
      ok: false,
      reason: 'claims',
    });
    store.JWT_ISSUER = 'mnt';
    expect(jwt.verify('not-json.not-json.sig', 'access')).toEqual({
      ok: false,
      reason: 'malformed',
    });
    const none = sign(
      {
        sub: 'user-1',
        iss: 'mnt',
        aud: 'web',
        iat: Math.floor(Date.now() / 1000),
        exp: Math.floor(Date.now() / 1000) + 900,
        token_use: 'access',
      },
      store.JWT_ACCESS_SECRET,
      'none',
    );
    expect(jwt.verify(none, 'access')).toEqual({
      ok: false,
      reason: 'malformed',
    });
    const emptySub = sign(
      {
        sub: '',
        iss: 'mnt',
        aud: 'web',
        iat: Math.floor(Date.now() / 1000),
        exp: Math.floor(Date.now() / 1000) + 900,
        token_use: 'access',
      },
      store.JWT_ACCESS_SECRET,
    );
    expect(jwt.verify(emptySub, 'access')).toEqual({
      ok: false,
      reason: 'claims',
    });
  });
});
