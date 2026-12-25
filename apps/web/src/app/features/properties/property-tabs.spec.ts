import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { PropertyDetailsTab } from './property-details-tab';
import { PropertyFinancialsTab } from './property-financials-tab';
import { PropertyLeasingTab } from './property-leasing-tab';
import { PropertyMaintenanceTab } from './property-maintenance-tab';
import { propertyFixture } from './property-test-fixture';

describe('property detail tabs', () => {
  let http: HttpTestingController;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [
        PropertyDetailsTab,
        PropertyFinancialsTab,
        PropertyLeasingTab,
        PropertyMaintenanceTab,
      ],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
  });

  it('keeps saved select values after the first render', () => {
    const property = propertyFixture();

    const details = TestBed.createComponent(PropertyDetailsTab);
    details.componentRef.setInput('property', property);
    details.detectChanges();
    expect(
      (details.nativeElement.querySelector('#detail-type') as HTMLSelectElement)
        .value,
    ).toBe('single_family');

    const leasing = TestBed.createComponent(PropertyLeasingTab);
    leasing.componentRef.setInput('property', property);
    leasing.detectChanges();
    expect(
      (
        leasing.nativeElement.querySelector(
          '#lease-occupancy',
        ) as HTMLSelectElement
      ).value,
    ).toBe('occupied');

    const maintenance = TestBed.createComponent(PropertyMaintenanceTab);
    maintenance.componentRef.setInput('property', property);
    maintenance.detectChanges();
    expect(
      (
        maintenance.nativeElement.querySelector(
          '#maint-condition',
        ) as HTMLSelectElement
      ).value,
    ).toBe('good');
  });

  it('does not loop when saving, resetting, or refreshing the property input', async () => {
    const fixture = TestBed.createComponent(PropertyFinancialsTab);
    const property = propertyFixture();
    fixture.componentRef.setInput('property', property);
    fixture.detectChanges();

    fixture.componentInstance['update']('monthlyRent', '1900');
    fixture.detectChanges();
    const savePromise = fixture.componentInstance.save();
    http.expectOne(`/api/properties/${property.id}`).flush({
      ...property,
      monthlyRent: 1900,
    });
    await expect(savePromise).resolves.toBe(true);

    fixture.componentInstance.reset();
    fixture.componentRef.setInput('property', {
      ...property,
      monthlyRent: 1900,
    });
    fixture.detectChanges();
    fixture.componentInstance['update']('monthlyRent', '1,900');
    fixture.detectChanges();
    expect(fixture.componentInstance.isDirty()).toBe(false);
  });

  it('blocks save for invalid numeric input and clears blank values to null', async () => {
    const fixture: ComponentFixture<PropertyFinancialsTab> =
      TestBed.createComponent(PropertyFinancialsTab);
    const property = propertyFixture();
    fixture.componentRef.setInput('property', property);
    fixture.detectChanges();

    fixture.componentInstance['update']('monthlyRent', '12abc');
    await expect(fixture.componentInstance.save()).resolves.toBe(false);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain(
      'Monthly rent must be a number',
    );
    http.expectNone(`/api/properties/${property.id}`);

    fixture.componentInstance['update']('monthlyRent', '');
    const savePromise = fixture.componentInstance.save();
    const request = http.expectOne(`/api/properties/${property.id}`);
    expect(request.request.body.monthlyRent).toBeNull();
    request.flush({ ...property, monthlyRent: null });
    await expect(savePromise).resolves.toBe(true);
  });
});
