import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { ConfirmLoginDto, LoginDto, ResendLoginDto } from './login.dto';

describe('Login input', () => {
  it('normalizes email and keeps password spaces', () => {
    const password = ' пароль7 ';
    const dto = plainToInstance(LoginDto, {
      email: '  UsEr+Tag@EXAMPLE.COM ',
      password,
    });
    expect(validateSync(dto)).toEqual([]);
    expect(dto.email).toBe('user+tag@example.com');
    expect(dto.password).toBe(password);
  });

  it.each([undefined, null, '', 12])(
    'rejects a missing or non-string password (%p)',
    (password) => {
      const dto = plainToInstance(LoginDto, {
        email: 'a@example.org',
        password,
      });
      expect(validateSync(dto)).not.toHaveLength(0);
    },
  );

  it('accepts a six-digit OTP and a magic-link token', () => {
    const attemptId = '2c1f6a3e-1b2a-4c3d-9e0f-1234567890ab';
    expect(
      validateSync(
        plainToInstance(ConfirmLoginDto, { attemptId, code: '012345' }),
      ),
    ).toEqual([]);
    expect(
      validateSync(
        plainToInstance(ConfirmLoginDto, {
          token: `${attemptId}.${'A'.repeat(43)}`,
        }),
      ),
    ).toEqual([]);
    expect(
      validateSync(plainToInstance(ResendLoginDto, { attemptId })),
    ).toEqual([]);
  });

  it.each([
    { code: '12345' },
    { attemptId: 'not-a-uuid', code: '123456' },
    { token: 'not-a-token' },
    { attemptId: '2c1f6a3e-1b2a-4c3d-9e0f-1234567890ab' },
  ])('rejects incomplete confirmation (%p)', (input) => {
    expect(
      validateSync(plainToInstance(ConfirmLoginDto, input)),
    ).not.toHaveLength(0);
  });
});
