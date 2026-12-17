import {
  authSecretsConflict,
  isSecretLongEnough,
  secretByteLength,
} from './auth-secrets';

describe('auth secrets', () => {
  it('requires 32 UTF-8 bytes and distinct values', () => {
    expect(secretByteLength('й'.repeat(16))).toBe(32);
    expect(isSecretLongEnough('a'.repeat(31))).toBe(false);
    expect(isSecretLongEnough('a'.repeat(32))).toBe(true);
    expect(isSecretLongEnough(undefined)).toBe(false);
    expect(
      authSecretsConflict(['a'.repeat(32), 'b'.repeat(32), 'c'.repeat(32)]),
    ).toBe(false);
    expect(
      authSecretsConflict(['a'.repeat(32), 'a'.repeat(32), 'b'.repeat(32)]),
    ).toBe(true);
  });
});
