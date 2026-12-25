import { ComponentFixture, TestBed } from '@angular/core/testing';
import type { Property } from '@re-property-crm/shared';
import { PropertyKpiStrip } from './property-kpi-strip';

const PROPERTY: Property = {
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
  purchasePrice: 300000,
  purchaseDate: null,
  estimatedMarketValue: 335000,
  loanBalance: 153000,
  lenderName: null,
  loanInterestRate: null,
  loanMaturityDate: null,
  monthlyMortgagePayment: 980,
  monthlyRent: 1850,
  occupancyStatus: 'occupied',
  leaseStartDate: null,
  leaseEndDate: '2027-02-11',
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
    ltv: 45.7,
    monthlyCashFlow: 870,
    capRate: null,
    daysUntilLeaseEnd: 48,
  },
};

describe('PropertyKpiStrip', () => {
  let fixture: ComponentFixture<PropertyKpiStrip>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [PropertyKpiStrip],
    }).compileComponents();
    fixture = TestBed.createComponent(PropertyKpiStrip);
  });

  it('renders computed values and empty hints', () => {
    fixture.componentRef.setInput('property', PROPERTY);
    fixture.detectChanges();
    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('$182,000');
    expect(text).toContain('45.7%');
    expect(text).toContain('+$870/mo');
    expect(text).toContain('Excludes costs not entered');
    expect(text).toContain('Add value & rent');
    expect(text).toContain('48 days');
    expect(text).toContain('Ends soon');
  });

  it('explains a zero market value instead of asking for value and loan', () => {
    fixture.componentRef.setInput('property', {
      ...PROPERTY,
      estimatedMarketValue: 0,
      loanBalance: 153000,
      computed: { ...PROPERTY.computed, ltv: null },
    });
    fixture.detectChanges();
    const hints = [
      ...fixture.nativeElement.querySelectorAll('.kpi-tile__hint'),
    ].map((node: HTMLElement) => node.textContent);
    expect(hints).toContain('Value must be > $0');
  });
});
