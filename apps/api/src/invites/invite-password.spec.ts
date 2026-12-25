import {
  classifyInvitePasswordStep,
  readPasswordEstablished,
} from './invite-password.js';

describe('readPasswordEstablished', () => {
  it('reads the admin-only flag and ignores other values', () => {
    expect(readPasswordEstablished({ password_established: true })).toBe(true);
    expect(readPasswordEstablished({ password_established: false })).toBe(false);
    expect(readPasswordEstablished({})).toBeUndefined();
    expect(readPasswordEstablished(undefined)).toBeUndefined();
  });
});

describe('classifyInvitePasswordStep', () => {
  it('allows password setup when no Auth user exists', () => {
    expect(
      classifyInvitePasswordStep({
        userExists: false,
        passwordEstablished: undefined,
        hasMemberships: false,
      }),
    ).toBe('set_password');
  });

  it('requires sign-in when the user already established a password', () => {
    expect(
      classifyInvitePasswordStep({
        userExists: true,
        passwordEstablished: true,
        hasMemberships: false,
      }),
    ).toBe('sign_in');
  });

  it('allows password setup when the flag is false even with memberships', () => {
    expect(
      classifyInvitePasswordStep({
        userExists: true,
        passwordEstablished: false,
        hasMemberships: true,
      }),
    ).toBe('set_password');
  });

  it('allows password setup for a legacy unused user with no memberships', () => {
    expect(
      classifyInvitePasswordStep({
        userExists: true,
        passwordEstablished: undefined,
        hasMemberships: false,
      }),
    ).toBe('set_password');
  });

  it('fails closed for a legacy user who already belongs to an organization', () => {
    expect(
      classifyInvitePasswordStep({
        userExists: true,
        passwordEstablished: undefined,
        hasMemberships: true,
      }),
    ).toBe('sign_in');
  });
});
