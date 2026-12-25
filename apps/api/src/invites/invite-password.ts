import { BadRequestException } from '@nestjs/common';
import type { InviteNextStep } from '@re-property-crm/shared';

export { readPasswordEstablished } from '../auth/password-established.js';

export const INVITE_PASSWORD_MIN_LENGTH = 8;
export const INVITE_PASSWORD_MAX_LENGTH = 72;
export const PASSWORD_REQUIREMENTS_MESSAGE =
  'Password must be 8 to 72 characters and cannot be only spaces.';

/**
 * Decide whether a pending invitee may set a password or must sign in.
 * Hash presence is not used: GoTrue stores a random hash even when no
 * password was chosen.
 *
 * Existing users may set a password only when they are a never-used invite
 * placeholder: password_established is strictly false, they have no
 * organization memberships, they are not a platform admin, and they have
 * never signed in. Missing metadata is never treated as passwordless.
 */
export function classifyInvitePasswordStep(input: {
  userExists: boolean;
  passwordEstablished: boolean | undefined;
  hasMemberships: boolean;
  isPlatformAdmin: boolean;
  lastSignInAt: string | null | undefined;
}): InviteNextStep {
  if (!input.userExists) {
    return 'set_password';
  }
  if (
    input.passwordEstablished === false &&
    !input.hasMemberships &&
    !input.isPlatformAdmin &&
    !input.lastSignInAt
  ) {
    return 'set_password';
  }
  return 'sign_in';
}

export function readChosenPassword(password: unknown): string {
  if (typeof password !== 'string') {
    throw new BadRequestException(PASSWORD_REQUIREMENTS_MESSAGE);
  }
  if (
    password.length < INVITE_PASSWORD_MIN_LENGTH ||
    password.length > INVITE_PASSWORD_MAX_LENGTH ||
    password.trim().length === 0
  ) {
    throw new BadRequestException(PASSWORD_REQUIREMENTS_MESSAGE);
  }
  return password;
}
