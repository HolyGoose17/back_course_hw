import { ServiceUnavailableException } from '@nestjs/common';
import type { ExecutionContext } from '@nestjs/common';
import type { Repository } from 'typeorm';
import { User, UserStatus } from '../../users/user.entity';
import { AccessGuard } from './access.guard';
import { InvalidSessionException } from '../auth.exceptions';
import type { JwtService } from './jwt';

function context(token?: string): ExecutionContext & {
  request: { cookies: Record<string, string>; userId?: string; id: string };
} {
  const request = {
    cookies: token ? { access_token: token } : {},
    id: 'req',
    userId: undefined as string | undefined,
  };
  return {
    request,
    switchToHttp: () => ({ getRequest: () => request }),
  } as ExecutionContext & { request: typeof request };
}

describe('AccessGuard', () => {
  const jwt = {
    verify: jest.fn(),
  };
  const users = {
    findOne: jest.fn(),
  };
  const guard = new AccessGuard(
    jwt as unknown as JwtService,
    users as unknown as Repository<User>,
  );

  beforeEach(() => {
    jwt.verify.mockReset();
    users.findOne.mockReset();
  });

  it('attaches userId for an active user and hides JWT reasons', async () => {
    jwt.verify.mockReturnValue({
      ok: true,
      claims: { sub: 'user-1' },
    });
    users.findOne.mockResolvedValue({
      id: 'user-1',
      status: UserStatus.Active,
    });
    const ctx = context('token');
    await expect(guard.canActivate(ctx)).resolves.toBe(true);
    expect(ctx.request.userId).toBe('user-1');
  });

  it('returns the same 401 for a missing token or inactive user', async () => {
    jwt.verify.mockReturnValue({ ok: false, reason: 'missing' });
    await expect(guard.canActivate(context())).rejects.toBeInstanceOf(
      InvalidSessionException,
    );
    jwt.verify.mockReturnValue({
      ok: true,
      claims: { sub: 'user-1' },
    });
    users.findOne.mockResolvedValue({
      id: 'user-1',
      status: UserStatus.Blocked,
    });
    await expect(guard.canActivate(context('token'))).rejects.toBeInstanceOf(
      InvalidSessionException,
    );
  });

  it('returns 503 when the database is unavailable', async () => {
    jwt.verify.mockReturnValue({
      ok: true,
      claims: { sub: 'user-1' },
    });
    users.findOne.mockRejectedValue(new Error('down'));
    await expect(guard.canActivate(context('token'))).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
  });
});
