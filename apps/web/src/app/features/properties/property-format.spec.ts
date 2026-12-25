import type { Property } from '@re-property-crm/shared';
import {
  formatCashFlow,
  formatMoneyKpi,
  formatPercent,
  parseNumericInput,
  physicalSummary,
} from './property-format';

function property(overrides: Partial<Property> = {}): Property {
  return {
    id: 'p1',
    organizationId: 'o1',
    name: 'Maple Street House',
    addressLine1: '412 Maple St',
    city: 'Forney',
    region: 'TX',
    postalCode: '75126',
    latitude: null,
    longitude: null,
    propertyType: 'single_family',
    bedrooms: 3,
    bathrooms: 2,
    livingAreaSqft: 1640,
    lotSizeSqft: null,
    yearBuilt: null,
    parkingGarage: null,
    purchasePrice: null,
    purchaseDate: null,
    estimatedMarketValue: null,
    loanBalance: null,
    lenderName: null,
    loanInterestRate: null,
    loanMaturityDate: null,
    monthlyMortgagePayment: null,
    monthlyRent: 1850,
    occupancyStatus: 'occupied',
    leaseStartDate: null,
    leaseEndDate: null,
    securityDeposit: null,
    currentResidentId: null,
    annualPropertyTax: null,
    insuranceCarrier: null,
    annualInsurancePremium: null,
    insuranceRenewalDate: null,
    hoaName: null,
    monthlyHoaDues: null,
    hoaContact: null,
    conditionRating: null,
    roofInstallYear: null,
    hvacInstallYear: null,
    lastInspectionDate: null,
    appliances: [],
    computed: {
      equity: 182000,
      ltv: 54.3,
      monthlyCashFlow: 612,
      capRate: null,
      daysUntilLeaseEnd: 48,
    },
    ...overrides,
  };
}

describe('property format helpers', () => {
  it('builds a compact physical summary and omits empty fields', () => {
    expect(physicalSummary(property())).toBe(
      'Single-family · 3 bd · 2 ba · 1,640 sf',
    );
    expect(
      physicalSummary(
        property({
          propertyType: null,
          bedrooms: null,
          bathrooms: null,
          livingAreaSqft: null,
        }),
      ),
    ).toBeNull();
  });

  it('formats KPI money, cash flow, and percents', () => {
    expect(formatMoneyKpi(182000)).toBe('$182,000');
    expect(formatMoneyKpi(-140)).toBe('−$140');
    expect(formatCashFlow(612)).toBe('+$612/mo');
    expect(formatCashFlow(-140)).toBe('−$140/mo');
    expect(formatPercent(54.3)).toBe('54.3%');
  });

  it('does not coerce invalid numeric strings to zero or a number', () => {
    expect(parseNumericInput('12abc')).toBeNull();
    expect(parseNumericInput('')).toBeNull();
    expect(parseNumericInput('1,850')).toBe(1850);
  });
});
