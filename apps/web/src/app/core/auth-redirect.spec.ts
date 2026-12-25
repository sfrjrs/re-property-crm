import {
  checkYourEmailMessage,
  nextPathFromCallback,
  safeNextPath,
} from './auth-redirect';

describe('checkYourEmailMessage', () => {
  it('uses the same copy regardless of whether the account exists', () => {
    expect(checkYourEmailMessage('owner@example.com')).toBe(
      'If owner@example.com has access, we sent a sign-in link.',
    );
    expect(checkYourEmailMessage('missing@example.com')).toBe(
      'If missing@example.com has access, we sent a sign-in link.',
    );
  });
});

describe('safeNextPath', () => {
  it('allowlists invite, properties, admin, confirm-email, and password-reset paths', () => {
    expect(safeNextPath('/invite/abc123')).toBe('/invite/abc123');
    expect(safeNextPath('/properties')).toBe('/properties');
    expect(safeNextPath('/admin')).toBe('/admin');
    expect(safeNextPath('/confirm-email/xyz')).toBe('/confirm-email/xyz');
    expect(safeNextPath('/forgot-password')).toBe('/forgot-password');
    expect(safeNextPath('/reset-password')).toBe('/reset-password');
    expect(safeNextPath('/login')).toBe('/login');
  });

  it('reads an invite return path from redirect_to', () => {
    expect(
      nextPathFromCallback(
        null,
        'http://localhost:4200/auth/callback?next=%2Finvite%2Fabc123',
      ),
    ).toBe('/invite/abc123');
    expect(nextPathFromCallback('/admin', 'https://evil.example')).toBe('/admin');
  });

  it('rejects open redirects and unknown paths', () => {
    expect(safeNextPath('https://evil.example/phish')).toBe('/properties');
    expect(safeNextPath('//evil.example')).toBe('/properties');
    expect(safeNextPath('/\\evil')).toBe('/properties');
    expect(safeNextPath('/invite/abc/extra')).toBe('/properties');
    expect(safeNextPath('/forgot-password/extra')).toBe('/properties');
    expect(safeNextPath(null)).toBe('/properties');
  });
});
