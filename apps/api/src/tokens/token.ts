import { createHash, randomBytes } from 'node:crypto';

/** 32-byte invite or email-change token. Never log the raw value. */
export function generateToken(): string {
  return randomBytes(32).toString('base64url');
}

/** SHA-256 hex digest. Matches private.hash_token() in Postgres. */
export function hashToken(token: string): string {
  return createHash('sha256').update(token, 'utf8').digest('hex');
}

export function inviteExpiry(from = new Date(), days = 7): Date {
  return new Date(from.getTime() + days * 24 * 60 * 60 * 1000);
}

export function emailChangeExpiry(from = new Date(), hours = 24): Date {
  return new Date(from.getTime() + hours * 60 * 60 * 1000);
}
