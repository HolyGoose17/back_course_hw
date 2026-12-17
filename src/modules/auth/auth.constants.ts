export type ConfirmationMethod = 'otp' | 'magic_link';

export const ACCESS_TTL_SECONDS = 900;
export const REFRESH_TTL_SECONDS = 2_592_000;
export const CHALLENGE_TTL_SECONDS = 600;
export const RESEND_SECONDS = 60;
export const MAX_OTP_ATTEMPTS = 5;
export const JWT_CLOCK_SKEW_SECONDS = 30;
export const LOGIN_IP_LIMIT = 30;
export const REFRESH_IP_LIMIT = 30;
export const LOGIN_FAILURE_LIMIT = 5;
export const LOGIN_FAILURE_WINDOW_MS = 15 * 60_000;
export const ACCESS_COOKIE = 'access_token';
export const REFRESH_COOKIE = 'refresh_token';
export const CSRF_HEADER = 'x-csrf-protection';
export const CSRF_HEADER_VALUE = '1';
