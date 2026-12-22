import { hashToken } from './token.js';

describe('hashToken', () => {
  it('returns the SHA-256 hex digest of the utf8 token', () => {
    expect(hashToken('test')).toBe(
      '9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08',
    );
  });

  it('is stable for the same input and different for another token', () => {
    expect(hashToken('invite-token')).toBe(hashToken('invite-token'));
    expect(hashToken('invite-token')).not.toBe(hashToken('other-token'));
  });
});
