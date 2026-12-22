import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { AuthService } from '../../core/auth.service';
import { OrganizationService } from '../../core/organization.service';
import { InvitePage } from './invite-page';

const TOKEN = 'invite-token';

describe('InvitePage', () => {
  let fixture: ComponentFixture<InvitePage>;
  let http: HttpTestingController;

  async function setup(signedIn: boolean): Promise<void> {
    await TestBed.configureTestingModule({
      imports: [InvitePage],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: { paramMap: convertToParamMap({ token: TOKEN }) },
            paramMap: of(convertToParamMap({ token: TOKEN })),
          },
        },
        {
          provide: AuthService,
          useValue: {
            isConfigured: true,
            isSignedIn: () => signedIn,
            sessionEmail: () => (signedIn ? 'other@example.com' : null),
            whenReady: async () => undefined,
            sendMagicLink: async () => undefined,
            signOut: async () => undefined,
          },
        },
        {
          provide: OrganizationService,
          useValue: {
            reloadMe: () => undefined,
            select: () => undefined,
            resetForSignOut: () => undefined,
          },
        },
      ],
    }).compileComponents();

    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(InvitePage);
    fixture.detectChanges();
  }

  afterEach(() => {
    http.verify();
  });

  it('renders the expired invite state', async () => {
    await setup(false);
    await fixture.whenStable();

    const req = http.expectOne(`/api/invites/${TOKEN}`);
    req.flush({
      status: 'expired',
      organizationName: 'Oak Street Homes',
      maskedEmail: 'j***@example.com',
    });
    await fixture.whenStable();
    await Promise.resolve();
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('Invite expired');
    expect(fixture.nativeElement.textContent).toContain('Oak Street Homes');
  });

  it('asks the signed-in user to sign out when the invite email does not match', async () => {
    await setup(true);
    await fixture.whenStable();

    http.expectOne(`/api/invites/${TOKEN}`).flush({
      status: 'pending',
      organizationName: 'Oak Street Homes',
      maskedEmail: 'j***@example.com',
    });
    fixture.detectChanges();
    await fixture.whenStable();

    const accept = http.expectOne(`/api/invites/${TOKEN}/accept`);
    expect(accept.request.method).toBe('POST');
    accept.flush(
      { message: 'Invite email does not match the signed-in user' },
      { status: 403, statusText: 'Forbidden' },
    );
    await fixture.whenStable();
    await Promise.resolve();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain(
      'You are signed in as other@example.com',
    );
    expect(fixture.nativeElement.textContent).toContain('Sign out');
  });
});
