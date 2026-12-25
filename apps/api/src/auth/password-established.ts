export function readPasswordEstablished(
  appMetadata: Record<string, unknown> | null | undefined,
): boolean | undefined {
  const value = appMetadata?.password_established;
  if (value === true) {
    return true;
  }
  if (value === false) {
    return false;
  }
  return undefined;
}
