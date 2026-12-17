import { CredentialLimiter } from './credential-limiter';
import { RetryLaterException } from '../auth.exceptions';

describe('CredentialLimiter', () => {
  it('allows five failures then blocks the email and IP pair', () => {
    const limiter = new CredentialLimiter();
    const email = 'user@example.org';
    const ip = '203.0.113.9';
    for (let n = 0; n < 5; n++) {
      limiter.assert(email, ip);
      limiter.fail(email, ip);
    }
    expect(() => limiter.assert(email, ip)).toThrow(RetryLaterException);
    expect(() => limiter.assert(email, '203.0.113.10')).not.toThrow();
    expect(() => limiter.assert('other@example.org', ip)).not.toThrow();
  });
});
