import type { Request } from 'express';
import { clientIp, trustProxyEnabled } from './client-ip.js';

describe('clientIp', () => {
  it('uses req.ip and ignores a raw X-Forwarded-For header', () => {
    const request = {
      ip: '203.0.113.10',
      headers: { 'x-forwarded-for': '198.51.100.1' },
      socket: { remoteAddress: '127.0.0.1' },
    } as unknown as Request;

    expect(clientIp(request)).toBe('203.0.113.10');
  });

  it('falls back to the socket address', () => {
    const request = {
      ip: '',
      headers: { 'x-forwarded-for': '198.51.100.1' },
      socket: { remoteAddress: '192.0.2.8' },
    } as unknown as Request;

    expect(clientIp(request)).toBe('192.0.2.8');
  });
});

describe('trustProxyEnabled', () => {
  it('is on only for TRUST_PROXY=1 or true', () => {
    expect(trustProxyEnabled('1')).toBe(true);
    expect(trustProxyEnabled('true')).toBe(true);
    expect(trustProxyEnabled('TRUE')).toBe(true);
    expect(trustProxyEnabled(undefined)).toBe(false);
    expect(trustProxyEnabled('')).toBe(false);
    expect(trustProxyEnabled('0')).toBe(false);
  });
});
