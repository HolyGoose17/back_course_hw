import type { FastifyReply } from 'fastify';
import { clearAuthCookies, setAuthCookies } from './auth-cookies';

describe('auth cookies', () => {
  it('sets host-only cookies and clears them with the same path', () => {
    const setCookie = jest.fn();
    const reply = { setCookie } as unknown as FastifyReply;
    setAuthCookies(reply, { access: 'a', refresh: 'r' }, 'strict');
    expect(setCookie).toHaveBeenCalledWith(
      'access_token',
      'a',
      expect.objectContaining({
        httpOnly: true,
        secure: true,
        sameSite: 'strict',
        path: '/',
        maxAge: 900,
      }),
    );
    expect(setCookie).toHaveBeenCalledWith(
      'refresh_token',
      'r',
      expect.objectContaining({
        path: '/auth/refresh',
        maxAge: 2_592_000,
      }),
    );
    clearAuthCookies(reply, 'none');
    expect(setCookie).toHaveBeenCalledWith(
      'access_token',
      '',
      expect.objectContaining({ sameSite: 'none', maxAge: 0, path: '/' }),
    );
    expect(setCookie).toHaveBeenCalledWith(
      'refresh_token',
      '',
      expect.objectContaining({
        sameSite: 'none',
        maxAge: 0,
        path: '/auth/refresh',
      }),
    );
  });
});
