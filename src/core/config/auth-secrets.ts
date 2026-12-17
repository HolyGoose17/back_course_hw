const MIN_SECRET_BYTES = 32;

export const AUTH_SECRET_KEYS = [
  'JWT_ACCESS_SECRET',
  'JWT_REFRESH_SECRET',
  'LOGIN_CHALLENGE_HMAC_KEY',
  'LOGIN_AUDIT_HMAC_KEY',
] as const;

export function secretByteLength(value: string): number {
  return Buffer.byteLength(value, 'utf8');
}

export function isSecretLongEnough(value: string | undefined): boolean {
  return (
    typeof value === 'string' && secretByteLength(value) >= MIN_SECRET_BYTES
  );
}

export function authSecretsConflict(values: string[]): boolean {
  return new Set(values).size !== values.length;
}
