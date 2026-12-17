import { scryptSync } from 'node:crypto';
import { hashPassword, verifyPassword } from './password';

describe('hashPassword', () => {
  it('uses independent salts and includes spaces and characters beyond byte 72', async () => {
    const password = ` ${'я'.repeat(40)}7 `;
    const first = await hashPassword(password);
    const second = await hashPassword(password);
    const [algorithm, n, r, p, salt, hash] = first.split('$');
    expect(algorithm).toBe('scrypt');
    expect(salt).not.toEqual(second.split('$')[4]);
    expect(first).not.toContain(password);
    const expected = scryptSync(password, Buffer.from(salt, 'base64'), 64, {
      N: Number(n),
      r: Number(r),
      p: Number(p),
      maxmem: 64 * 1024 * 1024,
    });
    expect(hash).toEqual(expected.toString('base64'));
    await expect(verifyPassword(password, first)).resolves.toBe(true);
    await expect(verifyPassword(`x${password}`, first)).resolves.toBe(false);
    await expect(verifyPassword(password, 'not-a-hash')).resolves.toBe(false);
  });
});
