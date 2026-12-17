import {
  apiOriginOf,
  isCrossOrigin,
  isCrossSite,
  parseTrustedOrigins,
  siteOf,
} from './origin';

describe('origin helpers', () => {
  it('treats localhost ports as the same site and different origins', () => {
    expect(siteOf('localhost')).toBe('localhost');
    expect(siteOf('127.0.0.1')).toBe('localhost');
    expect(siteOf('[::1]')).toBe('localhost');
    expect(
      isCrossOrigin('http://localhost:5174', 'http://localhost:3007'),
    ).toBe(true);
    expect(isCrossOrigin(undefined, 'http://localhost:3007')).toBe(false);
    expect(isCrossSite('http://localhost:5174', 'http://localhost:3007')).toBe(
      false,
    );
    expect(isCrossSite(undefined, 'http://localhost:3007')).toBe(false);
    expect(
      isCrossSite('https://app.example.org', 'https://api.example.org'),
    ).toBe(false);
    expect(
      isCrossSite('https://app.example.org', 'https://api.other.org'),
    ).toBe(true);
    expect(isCrossSite('not a url', 'https://api.example.org')).toBe(true);
    expect(apiOriginOf('https', 'api.example.org')).toBe(
      'https://api.example.org',
    );
    expect(
      parseTrustedOrigins(' https://a.example , ,https://b.example '),
    ).toEqual(['https://a.example', 'https://b.example']);
  });
});
