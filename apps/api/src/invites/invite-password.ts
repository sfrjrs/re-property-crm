import type { InviteNextStep } from '@re-property-crm/shared';

export { readPasswordEstablished } from '../auth/password-established.js';

export const INVITE_PASSWORD_MIN_LENGTH = 8;

/**
 * Decide whether a pending invitee may set a password or must sign in.
 * Hash presence is not used: GoTrue stores a random hash even when no
 * password was chosen.
 */
export function classifyInvitePasswordStep(input: {
  userExists: boolean;
  passwordEstablished: boolean | undefined;
  hasMemberships: boolean;
}): InviteNextStep {
  if (!input.userExists) {
    return 'set_password';
  }
  if (input.passwordEstablished === true) {
    return 'sign_in';
  }
  if (input.passwordEstablished === false) {
    return 'set_password';
  }
  return input.hasMemberships ? 'sign_in' : 'set_password';
}
