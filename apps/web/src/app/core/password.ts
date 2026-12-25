export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 72;

export function passwordValidationError(password: string): string | null {
  if (
    password.length < PASSWORD_MIN_LENGTH ||
    password.length > PASSWORD_MAX_LENGTH ||
    password.trim().length === 0
  ) {
    return 'Password must be 8 to 72 characters and cannot be only spaces.';
  }
  return null;
}
