import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import type { AdminOrganization } from '@re-property-crm/shared';
import { AdminOrganizationsPage } from './admin-organizations-page';

function org(
  inviteStatus: AdminOrganization['inviteStatus'],
  name: string,
): AdminOrganization {
  return {
    id: name,
    name,
    slug: name,
    createdAt: '2026-12-22T00:00:00.000Z',
    owner: { userId: null, email: 'owner@example.com', name: 'Owner' },
    inviteStatus,
    inviteId: `${name}-invite`,
    inviteExpiresAt: '2026-12-29T00:00:00.000Z',
    pendingEmailChange: null,
    pendingTransfer: null,
    memberCount: 0,
    ownerBelongsToMultipleOrganizations: false,
  };
}

describe('AdminOrganizationsPage invite status', () => {
  let fixture: ComponentFixture<AdminOrganizationsPage>;
  let http: HttpTestingController;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [AdminOrganizationsPage],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();

    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(AdminOrganizationsPage);
    fixture.detectChanges();
  });

  afterEach(() => {
    http.verify();
  });

  it('shows Revoked without a Revoke button, and keeps Expired separate', async () => {
    await fixture.whenStable();
    http.expectOne('/api/admin/organizations').flush([
      org('revoked', 'Revoked Org'),
      org('expired', 'Expired Org'),
    ]);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const rows = [...fixture.nativeElement.querySelectorAll('tbody tr')] as HTMLElement[];
    const revoked = rows.find((row) => row.textContent?.includes('Revoked Org'));
    const expired = rows.find((row) => row.textContent?.includes('Expired Org'));

    const revokedButtons = [...(revoked?.querySelectorAll('button') ?? [])].map(
      (button) => button.textContent?.trim(),
    );
    const expiredButtons = [...(expired?.querySelectorAll('button') ?? [])].map(
      (button) => button.textContent?.trim(),
    );

    expect(revoked?.querySelector('.badge')?.textContent?.trim()).toBe('Revoked');
    expect(revokedButtons).toContain('Send new invite');
    expect(revokedButtons).not.toContain('Revoke');

    expect(expired?.querySelector('.badge')?.textContent?.trim()).toBe('Expired');
    expect(expiredButtons).toContain('Revoke');
  });
});
