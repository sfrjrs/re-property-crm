import { BadRequestException } from '@nestjs/common';
import {
  assertLeaseDates,
  emptyToNull,
  normalizeAppliances,
  normalizeMaintenanceInput,
  normalizePropertyCreate,
  normalizePropertyPatch,
  normalizeResidentInput,
  optionalDate,
  optionalNumber,
  requireRouteUuid,
} from './property-input.js';

describe('property input normalization', () => {
  it('turns blank optional strings into null', () => {
    expect(emptyToNull('  ')).toBeNull();
    expect(emptyToNull(' Oak St ')).toBe('Oak St');
  });

  it('requires the five core create fields and keeps optional coords', () => {
    const created = normalizePropertyCreate({
      name: ' Maple Street House ',
      addressLine1: '412 Maple St',
      city: 'Forney',
      region: 'TX',
      postalCode: '75126',
      latitude: 32.748,
      longitude: -96.472,
    });
    expect(created.name).toBe('Maple Street House');
    expect(created.latitude).toBe(32.748);
    expect(created.longitude).toBe(-96.472);
  });

  it('normalizes empty optional patch fields to null', () => {
    const patch = normalizePropertyPatch({
      lenderName: '  ',
      occupancyStatus: '' as never,
      monthlyRent: '' as never,
      currentResidentId: ' ',
      leaseStartDate: '',
    });
    expect(patch.lenderName).toBeNull();
    expect(patch.occupancyStatus).toBeNull();
    expect(patch.monthlyRent).toBeNull();
    expect(patch.currentResidentId).toBeNull();
    expect(patch.leaseStartDate).toBeNull();
  });

  it('rejects invalid enums, ranges, and lease date order', () => {
    expect(() =>
      normalizePropertyPatch({ occupancyStatus: 'notice' as never }),
    ).toThrow(BadRequestException);
    expect(() => normalizePropertyPatch({ loanInterestRate: 120 })).toThrow(
      BadRequestException,
    );
    expect(() => normalizePropertyPatch({ yearBuilt: 1500 })).toThrow(
      BadRequestException,
    );
    expect(() => assertLeaseDates('2027-01-01', '2026-01-01')).toThrow(
      BadRequestException,
    );
  });

  it('requires appliance names and generates ids when omitted', () => {
    const appliances = normalizeAppliances([
      { name: ' Refrigerator ', warrantyExpiresOn: '2028-03-04' },
    ]);
    expect(appliances[0]?.name).toBe('Refrigerator');
    expect(appliances[0]?.id).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
    );
    expect(() => normalizeAppliances([{ name: '  ' }])).toThrow(
      BadRequestException,
    );
  });

  it('normalizes residents and maintenance records', () => {
    expect(
      normalizeResidentInput({
        fullName: ' Morgan Sample ',
        email: ' ',
        phone: '(555) 010-0142',
      }),
    ).toEqual({
      fullName: 'Morgan Sample',
      email: null,
      phone: '(555) 010-0142',
    });

    expect(
      normalizeMaintenanceInput({
        occurredOn: '2026-12-01',
        summary: ' Replaced filter ',
        cost: '45.50',
      }),
    ).toMatchObject({
      occurredOn: '2026-12-01',
      summary: 'Replaced filter',
      category: 'general',
      status: 'completed',
      cost: 45.5,
    });
  });

  it('rejects impossible dates, overflow values, and invalid route ids', () => {
    expect(() => optionalDate('2026-02-30', 'Purchase date')).toThrow(
      BadRequestException,
    );
    expect(optionalDate('2026-02-28', 'Purchase date')).toBe('2026-02-28');
    expect(normalizePropertyPatch({ loanInterestRate: 100 }).loanInterestRate).toBe(
      100,
    );
    expect(() => normalizePropertyPatch({ monthlyRent: 100_000_000 })).toThrow(
      BadRequestException,
    );
    expect(() =>
      normalizePropertyPatch({ estimatedMarketValue: 10_000_000_000 }),
    ).toThrow(BadRequestException);
    expect(() => normalizePropertyPatch({ bedrooms: 40000 })).toThrow(
      BadRequestException,
    );
    expect(() => normalizePropertyPatch({ bathrooms: 1000 })).toThrow(
      BadRequestException,
    );
    expect(() =>
      normalizePropertyPatch({ livingAreaSqft: 3_000_000_000 }),
    ).toThrow(BadRequestException);
    expect(() => requireRouteUuid('not-a-uuid', 'Property id')).toThrow(
      BadRequestException,
    );
  });

  it('normalizes whitespace-only numeric strings to null', () => {
    expect(optionalNumber('   ', 'Monthly rent', { min: 0 })).toBeNull();
    expect(normalizePropertyPatch({ monthlyRent: '   ' as never }).monthlyRent).toBeNull();
  });
});
