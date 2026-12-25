import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { Property } from '@re-property-crm/shared';
import { OrganizationService } from '../../core/organization.service';
import { PropertiesPage } from './properties-page';

const PROPERTY: Property = {
  id: 'p1',
  organizationId: 'org-1',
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
    equity: null,
    ltv: null,
    monthlyCashFlow: 1850,
    capRate: null,
    daysUntilLeaseEnd: null,
  },
};

describe('PropertiesPage', () => {
  let fixture: ComponentFixture<PropertiesPage>;
  let http: HttpTestingController;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [PropertiesPage],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: OrganizationService,
          useValue: {
            selectedOrganizationId: () => 'org-1',
            me: { isLoading: () => false, hasValue: () => true },
            hasNoOrganizations: () => false,
          },
        },
      ],
    }).compileComponents();

    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(PropertiesPage);
    fixture.detectChanges();
    http.expectOne('/api/properties?org=org-1').flush([PROPERTY]);
    await fixture.whenStable();
    fixture.detectChanges();
  });

  afterEach(() => {
    http.verify();
  });

  it('shows the merged location, occupancy pill, and monthly rent', () => {
    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('Maple Street House');
    expect(text).toContain('Single-family · 3 bd · 2 ba · 1,640 sf');
    expect(text).toContain('412 Maple St');
    expect(text).toContain('Forney, TX 75126');
    expect(text).toContain('Occupied');
    expect(text).toContain('$1,850');
    expect(fixture.nativeElement.querySelector('.table--properties')).toBeTruthy();
  });
});
