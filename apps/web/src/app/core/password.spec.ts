import { passwordValidationError } from './password';

describe('passwordValidationError', () => {
  it('accepts a normal password in range', () => {
    expect(passwordValidationError('password1')).toBeNull();
  });

  it('rejects short, long, and whitespace-only passwords', () => {
    expect(passwordValidationError('short')).toContain('8 to 72');
    expect(passwordValidationError('        ')).toContain('8 to 72');
    expect(passwordValidationError('a'.repeat(73))).toContain('8 to 72');
  });
});
