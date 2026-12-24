import { resolveCorsOrigins } from './cors-origins.js';

describe('resolveCorsOrigins', () => {
  it('always allows the local Angular origin', () => {
    expect(resolveCorsOrigins({})).toEqual(['http://localhost:4200']);
  });

  it('adds APP_PUBLIC_URL without a trailing slash', () => {
    expect(
      resolveCorsOrigins({
        APP_PUBLIC_URL: 'https://re-property-crm-web.onrender.com/',
      }),
    ).toEqual([
      'http://localhost:4200',
      'https://re-property-crm-web.onrender.com',
    ]);
  });

  it('adds comma-separated CORS_ORIGINS and ignores blanks', () => {
    expect(
      resolveCorsOrigins({
        APP_PUBLIC_URL: 'https://app.example.com',
        CORS_ORIGINS:
          ' https://preview.example.com/ , ,https://admin.example.com ',
      }),
    ).toEqual([
      'http://localhost:4200',
      'https://app.example.com',
      'https://preview.example.com',
      'https://admin.example.com',
    ]);
  });

  it('does not duplicate localhost when APP_PUBLIC_URL is the local origin', () => {
    expect(
      resolveCorsOrigins({
        APP_PUBLIC_URL: 'http://localhost:4200/',
      }),
    ).toEqual(['http://localhost:4200']);
  });
});
