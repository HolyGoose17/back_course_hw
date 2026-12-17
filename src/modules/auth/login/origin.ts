export function parseTrustedOrigins(value: string): string[] {
  return value
    .split(',')
    .map((origin) => origin.trim())
    .filter((origin) => origin.length > 0);
}

export function siteOf(hostname: string): string {
  if (
    hostname === 'localhost' ||
    hostname === '127.0.0.1' ||
    hostname === '[::1]'
  ) {
    return 'localhost';
  }
  const parts = hostname.split('.');
  return parts.length <= 2 ? hostname : parts.slice(-2).join('.');
}

export function isCrossOrigin(
  origin: string | undefined,
  apiOrigin: string,
): boolean {
  return Boolean(origin) && origin !== apiOrigin;
}

export function isCrossSite(
  origin: string | undefined,
  apiOrigin: string,
): boolean {
  if (!origin) return false;
  try {
    const remote = new URL(origin);
    const local = new URL(apiOrigin);
    return (
      remote.protocol !== local.protocol ||
      siteOf(remote.hostname) !== siteOf(local.hostname)
    );
  } catch {
    return true;
  }
}

export function apiOriginOf(protocol: string, host: string): string {
  return `${protocol}://${host}`;
}
