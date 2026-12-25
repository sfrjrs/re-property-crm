import { HttpErrorResponse } from '@angular/common/http';

export function apiErrorMessage(error: unknown, fallback: string): string {
  if (!(error instanceof HttpErrorResponse)) {
    return fallback;
  }
  const message = error.error?.message;
  if (Array.isArray(message)) {
    return message.filter((item) => typeof item === 'string').join(' ') || fallback;
  }
  if (typeof message === 'string' && message.trim()) {
    return message;
  }
  return fallback;
}

export function isMembershipForbidden(error: unknown): boolean {
  if (!(error instanceof HttpErrorResponse) || error.status !== 403) {
    return false;
  }
  return apiErrorMessage(error, '').includes(
    'You do not belong to this organization',
  );
}

export function isInviteEmailMismatch(error: unknown): boolean {
  if (!(error instanceof HttpErrorResponse) || error.status !== 403) {
    return false;
  }
  return apiErrorMessage(error, '').includes(
    'Invite email does not match the signed-in user',
  );
}

export function apiErrorCode(error: unknown): string | null {
  if (!(error instanceof HttpErrorResponse)) {
    return null;
  }
  const code = error.error?.code;
  return typeof code === 'string' && code.trim() ? code : null;
}

export function isSignInRequired(error: unknown): boolean {
  return (
    error instanceof HttpErrorResponse &&
    error.status === 409 &&
    apiErrorCode(error) === 'sign_in_required'
  );
}
