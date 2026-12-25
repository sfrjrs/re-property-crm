import { BadRequestException } from '@nestjs/common';
import {
  classifyInvitePasswordStep,
  readChosenPassword,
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
  const unusedPlaceholder = {
    userExists: true,
    passwordEstablished: false as const,
    hasMemberships: false,
    isPlatformAdmin: false,
    lastSignInAt: null,
  };

  it('allows password setup when no Auth user exists', () => {
    expect(
      classifyInvitePasswordStep({
        userExists: false,
        passwordEstablished: undefined,
        hasMemberships: false,
        isPlatformAdmin: false,
        lastSignInAt: null,
      }),
    ).toBe('set_password');
  });

  it('requires sign-in when the user already established a password', () => {
    expect(
      classifyInvitePasswordStep({
        ...unusedPlaceholder,
        passwordEstablished: true,
      }),
    ).toBe('sign_in');
  });

  it('allows password setup only for a never-used invite placeholder', () => {
    expect(classifyInvitePasswordStep(unusedPlaceholder)).toBe('set_password');
  });

  it('requires sign-in when password_established is false but the user has memberships', () => {
    expect(
      classifyInvitePasswordStep({
        ...unusedPlaceholder,
        hasMemberships: true,
      }),
    ).toBe('sign_in');
  });

  it('requires sign-in for a legacy unused user with missing metadata', () => {
    expect(
      classifyInvitePasswordStep({
        ...unusedPlaceholder,
        passwordEstablished: undefined,
      }),
    ).toBe('sign_in');
  });

  it('fails closed for a legacy user who already belongs to an organization', () => {
    expect(
      classifyInvitePasswordStep({
        ...unusedPlaceholder,
        passwordEstablished: undefined,
        hasMemberships: true,
      }),
    ).toBe('sign_in');
  });

  it('requires sign-in when the placeholder already signed in', () => {
    expect(
      classifyInvitePasswordStep({
        ...unusedPlaceholder,
        lastSignInAt: '2026-01-02T00:00:00.000Z',
      }),
    ).toBe('sign_in');
  });

  it('requires sign-in for a platform admin even with a false flag', () => {
    expect(
      classifyInvitePasswordStep({
        ...unusedPlaceholder,
        isPlatformAdmin: true,
      }),
    ).toBe('sign_in');
  });
});

describe('readChosenPassword', () => {
  it('accepts a password in range', () => {
    expect(readChosenPassword('password1')).toBe('password1');
  });

  it('rejects non-string, whitespace-only, and out-of-range passwords', () => {
    expect(() => readChosenPassword(undefined)).toThrow(BadRequestException);
    expect(() => readChosenPassword(12345678)).toThrow(BadRequestException);
    expect(() => readChosenPassword('        ')).toThrow(BadRequestException);
    expect(() => readChosenPassword('short')).toThrow(BadRequestException);
    expect(() => readChosenPassword('a'.repeat(73))).toThrow(BadRequestException);
  });
});
