import { mapInvitePreview, maskEmail } from './invite-preview.js';

describe('maskEmail', () => {
  it('keeps the first character of the local part', () => {
    expect(maskEmail('Jordan@Example.com')).toBe('j***@example.com');
  });
});

describe('mapInvitePreview', () => {
  it('maps a pending lookup payload', () => {
    expect(
      mapInvitePreview({
        status: 'pending',
        organizationName: 'Northwind',
        maskedEmail: 'j***@example.com',
      }),
    ).toEqual({
      status: 'pending',
      organizationName: 'Northwind',
      maskedEmail: 'j***@example.com',
    });
  });

  it('does not leak fields for an unknown token', () => {
    expect(mapInvitePreview({ status: 'not_found' })).toEqual({
      status: 'not_found',
    });
  });

  it('treats an unexpected status as not_found', () => {
    expect(mapInvitePreview({ status: 'mystery' })).toEqual({
      status: 'not_found',
    });
  });
});
