import type { Request } from 'express';

/**
 * Client IP after Express `trust proxy` is configured.
 * Do not read X-Forwarded-For directly; a caller can spoof that header
 * when the app is not behind a trusted proxy.
 */
export function clientIp(request: Request): string {
  const ip = request.ip || request.socket?.remoteAddress || '';
  return ip.trim() || 'unknown';
}

export function trustProxyEnabled(
  value: string | undefined = process.env.TRUST_PROXY,
): boolean {
  const normalized = value?.trim().toLowerCase();
  return normalized === '1' || normalized === 'true';
}
