import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { ConfirmRegistrationDto, RegisterDto } from './registration.dto';

describe('Registration input', () => {
  it('normalizes only email and counts Unicode code points', () => {
    const password = ' 字12345 ';
    const dto = plainToInstance(RegisterDto, {
      email: '  UsEr+Tag@EXAMPLE.COM ',
      password,
    });
    expect(validateSync(dto)).toEqual([]);
    expect(dto.email).toBe('user+tag@example.com');
    expect(dto.password).toBe(password);
    dto.password = `a1${'😀'.repeat(126)}`;
    expect(validateSync(dto)).toEqual([]);
    dto.password += '😀';
    expect(validateSync(dto)).not.toHaveLength(0);
  });

  it.each([undefined, null, 12345678, ['abcdefgh1'], 'a12345😀'])(
    'rejects absent, non-string or short passwords (%p)',
    (password) => {
      const dto = plainToInstance(RegisterDto, {
        email: 'a@example.org',
        password,
      });
      expect(validateSync(dto)).not.toHaveLength(0);
    },
  );

  it.each([{}, { token: '' }, { code: '123456' }, { token: 'x'.repeat(44) }])(
    'rejects an incomplete confirmation (%p)',
    (input) => {
      expect(
        validateSync(plainToInstance(ConfirmRegistrationDto, input)),
      ).not.toHaveLength(0);
    },
  );
});
