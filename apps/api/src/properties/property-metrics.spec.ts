import {
  calendarDaysBetween,
  computePropertyMetrics,
  round2,
  toNumberOrNull,
} from './property-metrics.js';

describe('toNumberOrNull', () => {
  it('parses Postgres numeric strings and rejects empty values', () => {
    expect(toNumberOrNull('182000.50')).toBe(182000.5);
    expect(toNumberOrNull(54.3)).toBe(54.3);
    expect(toNumberOrNull(null)).toBeNull();
    expect(toNumberOrNull('')).toBeNull();
    expect(toNumberOrNull('nope')).toBeNull();
  });
});

describe('computePropertyMetrics', () => {
  const base = {
    estimatedMarketValue: 335000,
    purchasePrice: 300000,
    loanBalance: 153000,
    monthlyRent: 1850,
    monthlyMortgagePayment: 980,
    monthlyHoaDues: 45,
    annualPropertyTax: 4944,
    annualInsurancePremium: 1416,
    leaseEndDate: '2027-02-11',
  };

  it('computes equity, LTV, cash flow, cap rate, and lease days', () => {
    const metrics = computePropertyMetrics(base, '2026-12-25');
    expect(metrics.equity).toBe(182000);
    expect(metrics.ltv).toBe(45.67);
    expect(metrics.monthlyCashFlow).toBe(295);
    expect(metrics.capRate).toBe(4.57);
    expect(metrics.daysUntilLeaseEnd).toBe(calendarDaysBetween('2026-12-25', '2027-02-11'));
  });

  it('returns null equity and LTV when value or loan is missing', () => {
    expect(
      computePropertyMetrics({ ...base, estimatedMarketValue: null }).equity,
    ).toBeNull();
    expect(
      computePropertyMetrics({ ...base, loanBalance: null }).ltv,
    ).toBeNull();
    expect(
      computePropertyMetrics({ ...base, estimatedMarketValue: 0 }).ltv,
    ).toBeNull();
  });

  it('allows negative equity', () => {
    expect(
      computePropertyMetrics({
        ...base,
        estimatedMarketValue: 100000,
        loanBalance: 140000,
      }).equity,
    ).toBe(-40000);
  });

  it('treats missing cost fields as 0 once monthly rent is set', () => {
    const metrics = computePropertyMetrics({
      ...base,
      monthlyMortgagePayment: null,
      monthlyHoaDues: null,
      annualPropertyTax: null,
      annualInsurancePremium: null,
    });
    expect(metrics.monthlyCashFlow).toBe(1850);
    expect(metrics.capRate).toBe(round2(((1850 * 12) / 335000) * 100));
  });

  it('returns null cash flow and cap rate when rent is missing', () => {
    const metrics = computePropertyMetrics({ ...base, monthlyRent: null });
    expect(metrics.monthlyCashFlow).toBeNull();
    expect(metrics.capRate).toBeNull();
  });

  it('falls back to purchase price for cap rate when market value is missing', () => {
    const metrics = computePropertyMetrics({
      ...base,
      estimatedMarketValue: null,
    });
    const annualNoi = 1850 * 12 - 4944 - 1416 - 45 * 12;
    expect(metrics.capRate).toBe(round2((annualNoi / 300000) * 100));
  });

  it('parses numeric strings from Postgres', () => {
    const metrics = computePropertyMetrics({
      estimatedMarketValue: '335000.00',
      purchasePrice: '300000.00',
      loanBalance: '153000.00',
      monthlyRent: '1850.00',
      monthlyMortgagePayment: '980.00',
      monthlyHoaDues: '45.00',
      annualPropertyTax: '4944.00',
      annualInsurancePremium: '1416.00',
      leaseEndDate: '2026-12-20',
    }, '2026-12-25');
    expect(metrics.equity).toBe(182000);
    expect(metrics.daysUntilLeaseEnd).toBe(-5);
  });

  it('returns null days until lease end when the date is missing', () => {
    expect(
      computePropertyMetrics({ ...base, leaseEndDate: null }).daysUntilLeaseEnd,
    ).toBeNull();
  });
});
