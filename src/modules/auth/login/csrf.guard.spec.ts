import type { ExecutionContext } from '@nestjs/common';
import type { ConfigService } from '@/core/config/config.service';
import { CsrfRejectedException } from '../auth.exceptions';
import { CsrfGuard } from './csrf.guard';

function context(
  headers: Record<string, string>,
  host = 'api.example.org',
): ExecutionContext {
  return {
    switchToHttp: () => ({
      getRequest: () => ({
        headers,
        protocol: 'https',
        host,
        id: 'req',
      }),
    }),
  } as ExecutionContext;
}

describe('CsrfGuard', () => {
  const guard = new CsrfGuard({
    get: () => 'https://app.example.org',
  } as ConfigService);

  it('allows same-origin and trusted cross-origin POST with the CSRF header', () => {
    expect(guard.canActivate(context({}))).toBe(true);
    expect(
      guard.canActivate(
        context({
          origin: 'https://app.example.org',
          'x-csrf-protection': '1',
        }),
      ),
    ).toBe(true);
  });

  it('rejects an untrusted origin or a missing CSRF header', () => {
    expect(() =>
      guard.canActivate(context({ origin: 'https://evil.example' })),
    ).toThrow(CsrfRejectedException);
    expect(() =>
      guard.canActivate(context({ origin: 'https://app.example.org' })),
    ).toThrow(CsrfRejectedException);
  });
});
