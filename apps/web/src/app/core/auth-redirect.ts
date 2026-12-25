const DEFAULT_NEXT = '/properties';

const OTP_TYPES = new Set([
  'signup',
  'invite',
  'magiclink',
  'recovery',
  'email_change',
  'email',
]);

const INVITE_NEXT_KEY = 're.inviteNext';

export function checkYourEmailMessage(email: string): string {
  return `If ${email} has access, we sent a sign-in link.`;
}

export function checkYourResetEmailMessage(email: string): string {
  return `If ${email} has an account, we sent a password reset link.`;
}

export function isOtpType(value: string | null | undefined): boolean {
  return Boolean(value && OTP_TYPES.has(value));
}

/** Same-origin relative paths only. Rejects protocol-relative and absolute URLs. */
export function safeNextPath(raw: string | null | undefined): string {
  if (!raw) {
    return DEFAULT_NEXT;
  }

  let path = raw.trim();
  try {
    path = decodeURIComponent(path);
  } catch {
    return DEFAULT_NEXT;
  }

  if (
    !path.startsWith('/') ||
    path.startsWith('//') ||
    path.includes('\\') ||
    path.includes('://')
  ) {
    return DEFAULT_NEXT;
  }

  let url: URL;
  try {
    url = new URL(path, 'http://local.invalid');
  } catch {
    return DEFAULT_NEXT;
  }

  if (url.origin !== 'http://local.invalid') {
    return DEFAULT_NEXT;
  }

  const pathname = url.pathname;
  if (
    pathname === '/properties' ||
    pathname === '/admin' ||
    pathname === '/login' ||
    pathname === '/forgot-password' ||
    pathname === '/reset-password'
  ) {
    return pathname;
  }
  if (/^\/invite\/[^/]+$/.test(pathname) || /^\/confirm-email\/[^/]+$/.test(pathname)) {
    return pathname;
  }
  return DEFAULT_NEXT;
}

export function passwordResetRedirectTo(next?: string | null): string {
  const origin = window.location.origin;
  const safe = next ? safeNextPath(next) : '';
  if (safe && safe !== DEFAULT_NEXT) {
    return `${origin}/reset-password?next=${encodeURIComponent(safe)}`;
  }
  return `${origin}/reset-password`;
}

export function magicLinkRedirectTo(next?: string | null): string {
  const origin = window.location.origin;
  const safe = safeNextPath(next);
  return `${origin}/auth/callback?next=${encodeURIComponent(safe)}`;
}

/** Prefer an explicit next path, then a next value nested in redirect_to. */
export function nextPathFromCallback(
  next: string | null | undefined,
  redirectTo: string | null | undefined,
): string {
  if (next) {
    return safeNextPath(next);
  }
  if (!redirectTo) {
    return DEFAULT_NEXT;
  }
  try {
    const url = new URL(redirectTo, 'http://local.invalid');
    return safeNextPath(url.searchParams.get('next'));
  } catch {
    return DEFAULT_NEXT;
  }
}

export function rememberInviteNext(path: string): void {
  try {
    sessionStorage.setItem(INVITE_NEXT_KEY, path);
  } catch {
    // Ignore private-mode storage failures.
  }
}

export function readInviteNext(): string | null {
  try {
    return sessionStorage.getItem(INVITE_NEXT_KEY);
  } catch {
    return null;
  }
}

export function clearInviteNext(): void {
  try {
    sessionStorage.removeItem(INVITE_NEXT_KEY);
  } catch {
    // Ignore private-mode storage failures.
  }
}

export function parseHashParams(hash: string): URLSearchParams {
  const trimmed = hash.startsWith('#') ? hash.slice(1) : hash;
  return new URLSearchParams(trimmed);
}
