import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter, Router } from '@angular/router';
import { of } from 'rxjs';
import { AuthService } from '../../core/auth.service';
import { OrganizationService } from '../../core/organization.service';
import { InvitePage } from './invite-page';

const TOKEN = 'invite-token';

describe('InvitePage', () => {
  let fixture: ComponentFixture<InvitePage>;
  let http: HttpTestingController;
  let signIn: ReturnType<typeof vi.fn>;
  let reloadMe: ReturnType<typeof vi.fn>;
  let select: ReturnType<typeof vi.fn>;
  let router: Router;

  async function setup(signedIn: boolean): Promise<void> {
    signIn = vi.fn().mockResolvedValue(null);
    reloadMe = vi.fn();
    select = vi.fn();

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
            signIn,
            signOut: async () => undefined,
          },
        },
        {
          provide: OrganizationService,
          useValue: {
            reloadMe,
            select,
            resetForSignOut: () => undefined,
          },
        },
      ],
    }).compileComponents();

    http = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
    vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
    fixture = TestBed.createComponent(InvitePage);
    fixture.detectChanges();
  }

  afterEach(() => {
    http.verify();
  });

  async function flushPreview(preview: Record<string, unknown>): Promise<void> {
    await fixture.whenStable();
    http.expectOne(`/api/invites/${TOKEN}`).flush(preview);
    await fixture.whenStable();
    await Promise.resolve();
    fixture.detectChanges();
  }

  it('renders the expired invite state', async () => {
    await setup(false);
    await flushPreview({
      status: 'expired',
      organizationName: 'Oak Street Homes',
      maskedEmail: 'j***@example.com',
    });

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

  it('shows password setup for a pending signed-out invite', async () => {
    await setup(false);
    await flushPreview({
      status: 'pending',
      organizationName: 'Oak Street Homes',
      maskedEmail: 'j***@example.com',
      nextStep: 'set_password',
    });

    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('Oak Street Homes');
    expect(text).toContain('j***@example.com');
    expect(text).toContain('Create password and join');
    expect(text).toContain('Sign in with an existing password');
    expect(text).not.toContain('Email me a sign-in link');
  });

  it('rejects a whitespace-only password before calling the API', async () => {
    await setup(false);
    await flushPreview({
      status: 'pending',
      organizationName: 'Oak Street Homes',
      maskedEmail: 'j***@example.com',
      nextStep: 'set_password',
    });

    const page = fixture.componentInstance as unknown as {
      passwordSetup: {
        set: (value: {
          email: string;
          password: string;
          confirmPassword: string;
        }) => void;
      };
      submitPasswordSetup: () => Promise<void>;
    };
    page.passwordSetup.set({
      email: 'jordan@example.com',
      password: '        ',
      confirmPassword: '        ',
    });
    await page.submitPasswordSetup();
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain(
      'Password must be 8 to 72 characters and cannot be only spaces.',
    );
    http.expectNone(`/api/invites/${TOKEN}/password`);
  });

  it('rejects a short password before calling the API', async () => {
    await setup(false);
    await flushPreview({
      status: 'pending',
      organizationName: 'Oak Street Homes',
      maskedEmail: 'j***@example.com',
      nextStep: 'set_password',
    });

    const page = fixture.componentInstance as unknown as {
      passwordSetup: {
        set: (value: {
          email: string;
          password: string;
          confirmPassword: string;
        }) => void;
      };
      submitPasswordSetup: () => Promise<void>;
    };
    page.passwordSetup.set({
      email: 'jordan@example.com',
      password: 'short',
      confirmPassword: 'short',
    });
    await page.submitPasswordSetup();
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain(
      'Password must be 8 to 72 characters and cannot be only spaces.',
    );
    http.expectNone(`/api/invites/${TOKEN}/password`);
  });

  it('rejects a mismatched confirmation before calling the API', async () => {
    await setup(false);
    await flushPreview({
      status: 'pending',
      organizationName: 'Oak Street Homes',
      maskedEmail: 'j***@example.com',
      nextStep: 'set_password',
    });

    const page = fixture.componentInstance as unknown as {
      passwordSetup: {
        set: (value: {
          email: string;
          password: string;
          confirmPassword: string;
        }) => void;
      };
      submitPasswordSetup: () => Promise<void>;
    };
    page.passwordSetup.set({
      email: 'jordan@example.com',
      password: 'password1',
      confirmPassword: 'password2',
    });
    await page.submitPasswordSetup();
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('Passwords do not match.');
    http.expectNone(`/api/invites/${TOKEN}/password`);
  });

  it('creates a password, signs in, and opens properties', async () => {
    await setup(false);
    await flushPreview({
      status: 'pending',
      organizationName: 'Oak Street Homes',
      maskedEmail: 'j***@example.com',
      nextStep: 'set_password',
    });

    const page = fixture.componentInstance as unknown as {
      passwordSetup: {
        set: (value: {
          email: string;
          password: string;
          confirmPassword: string;
        }) => void;
      };
      submitPasswordSetup: () => Promise<void>;
    };
    page.passwordSetup.set({
      email: 'jordan@example.com',
      password: 'password1',
      confirmPassword: 'password1',
    });
    const pending = page.submitPasswordSetup();
    const req = http.expectOne(`/api/invites/${TOKEN}/password`);
    expect(req.request.body).toEqual({ password: 'password1' });
    req.flush({
      maskedEmail: 'j***@example.com',
      status: 'accepted',
      organizationId: 'org-1',
      organizationName: 'Oak Street Homes',
      role: 'owner',
    });
    await pending;
    fixture.detectChanges();

    expect(signIn).toHaveBeenCalledWith('jordan@example.com', 'password1');
    expect(reloadMe).toHaveBeenCalled();
    expect(select).toHaveBeenCalledWith('org-1');
    expect(router.navigateByUrl).toHaveBeenCalledWith('/properties');
  });

  it('switches to existing-password sign-in when setup returns 409', async () => {
    await setup(false);
    await flushPreview({
      status: 'pending',
      organizationName: 'Oak Street Homes',
      maskedEmail: 'j***@example.com',
      nextStep: 'set_password',
    });

    const page = fixture.componentInstance as unknown as {
      passwordSetup: {
        set: (value: {
          email: string;
          password: string;
          confirmPassword: string;
        }) => void;
      };
      submitPasswordSetup: () => Promise<void>;
    };
    page.passwordSetup.set({
      email: 'jordan@example.com',
      password: 'password1',
      confirmPassword: 'password1',
    });
    const pending = page.submitPasswordSetup();
    http.expectOne(`/api/invites/${TOKEN}/password`).flush(
      {
        code: 'sign_in_required',
        maskedEmail: 'j***@example.com',
        message: 'Sign in with your existing password to accept this invite.',
      },
      { status: 409, statusText: 'Conflict' },
    );
    await pending;
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain(
      'Sign in with your existing password to accept this invite.',
    );
    expect(fixture.nativeElement.textContent).toContain(
      'Sign in with existing password',
    );
    expect(fixture.nativeElement.textContent).toContain('Set or reset password');
    const reset = fixture.nativeElement.querySelector(
      'a.invite-switch',
    ) as HTMLAnchorElement | null;
    expect(reset?.getAttribute('href')).toContain('/forgot-password');
  });

  it('signs in with an existing password and accepts the invite', async () => {
    await setup(false);
    await flushPreview({
      status: 'pending',
      organizationName: 'Oak Street Homes',
      maskedEmail: 'j***@example.com',
      nextStep: 'sign_in',
    });

    expect(fixture.nativeElement.textContent).toContain(
      'Sign in as j***@example.com with your current password.',
    );
    expect(fixture.nativeElement.textContent).toContain('Set or reset password');

    const page = fixture.componentInstance as unknown as {
      existingPassword: {
        set: (value: { email: string; password: string }) => void;
      };
      signInWithExistingPassword: () => Promise<void>;
    };
    page.existingPassword.set({
      email: 'jordan@example.com',
      password: 'password1',
    });
    const pending = page.signInWithExistingPassword();
    await Promise.resolve();
    const accept = http.expectOne(`/api/invites/${TOKEN}/accept`);
    accept.flush({
      status: 'accepted',
      organizationId: 'org-1',
      organizationName: 'Oak Street Homes',
      role: 'owner',
    });
    await pending;
    fixture.detectChanges();

    expect(signIn).toHaveBeenCalledWith('jordan@example.com', 'password1');
    expect(select).toHaveBeenCalledWith('org-1');
    expect(router.navigateByUrl).toHaveBeenCalledWith('/properties');
  });
});
