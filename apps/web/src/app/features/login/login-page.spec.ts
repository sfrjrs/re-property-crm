import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter, Router } from '@angular/router';
import { of } from 'rxjs';
import { AuthService } from '../../core/auth.service';
import { LoginPage } from './login-page';

describe('LoginPage password sign-in', () => {
  let fixture: ComponentFixture<LoginPage>;
  let http: HttpTestingController;
  let signIn: ReturnType<typeof vi.fn>;
  let sendMagicLink: ReturnType<typeof vi.fn>;
  let router: Router;

  async function setup(query: Record<string, string> = {}): Promise<void> {
    signIn = vi.fn().mockResolvedValue(null);
    sendMagicLink = vi.fn().mockResolvedValue(undefined);

    await TestBed.configureTestingModule({
      imports: [LoginPage],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: { queryParamMap: convertToParamMap(query) },
            queryParamMap: of(convertToParamMap(query)),
          },
        },
        {
          provide: AuthService,
          useValue: {
            isConfigured: true,
            isSignedIn: () => false,
            whenReady: async () => undefined,
            sendMagicLink,
            signIn,
          },
        },
      ],
    }).compileComponents();

    http = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
    vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
    fixture = TestBed.createComponent(LoginPage);
    fixture.detectChanges();
    await fixture.whenStable();
  }

  afterEach(() => {
    http.verify();
  });

  it('shows Email and Password directly and hides magic-link UI', async () => {
    await setup();

    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('Enter your email and password to continue.');
    expect(text).toContain('Sign in');
    expect(fixture.nativeElement.querySelector('#password-email')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('#login-password')).toBeTruthy();
    expect(text).not.toContain('Email me a sign-in link');
    expect(text).not.toContain('Use a password instead');
    expect(text).not.toContain('We’ll email you a sign-in link');
    expect(text).toContain('Forgot password?');
    const reset = fixture.nativeElement.querySelector(
      'a.forgot-password',
    ) as HTMLAnchorElement | null;
    expect(reset?.getAttribute('href')).toBe('/forgot-password');
  });

  it('signs in with a password and follows the next path', async () => {
    await setup({ next: '/invite/invite-token' });
    const page = fixture.componentInstance as unknown as {
      credentials: { set: (value: { email: string; password: string }) => void };
      signIn: () => Promise<void>;
    };
    page.credentials.set({
      email: 'owner@example.com',
      password: 'password1',
    });
    await page.signIn();

    expect(signIn).toHaveBeenCalledWith('owner@example.com', 'password1');
    expect(router.navigateByUrl).toHaveBeenCalledWith('/invite/invite-token');
  });

  it('shows a clear error when password sign-in fails', async () => {
    await setup();
    signIn.mockResolvedValue('Invalid login credentials');
    const page = fixture.componentInstance as unknown as {
      credentials: { set: (value: { email: string; password: string }) => void };
      signIn: () => Promise<void>;
    };
    page.credentials.set({
      email: 'owner@example.com',
      password: 'wrong-password',
    });
    await page.signIn();
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain(
      'Invalid login credentials',
    );
    expect(router.navigateByUrl).not.toHaveBeenCalled();
  });

  it('shows the invite banner and keeps invite redirect handling', async () => {
    await setup({ invite: 'invite-token' });
    http.expectOne('/api/invites/invite-token').flush({
      status: 'pending',
      organizationName: 'Oak Street Homes',
      maskedEmail: 'o***@example.com',
    });
    await fixture.whenStable();
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain(
      'You were invited to Oak Street Homes. Sign in as o***@example.com.',
    );

    const page = fixture.componentInstance as unknown as {
      credentials: { set: (value: { email: string; password: string }) => void };
      signIn: () => Promise<void>;
    };
    page.credentials.set({
      email: 'owner@example.com',
      password: 'password1',
    });
    await page.signIn();
    expect(router.navigateByUrl).toHaveBeenCalledWith('/invite/invite-token');
  });

  it('keeps magic-link send behavior available on the page methods', async () => {
    await setup();
    const page = fixture.componentInstance as unknown as {
      magicLink: { set: (value: { email: string }) => void };
      sendMagicLink: () => Promise<void>;
    };
    page.magicLink.set({ email: 'nobody@example.com' });
    await page.sendMagicLink();
    fixture.detectChanges();

    expect(sendMagicLink).toHaveBeenCalled();
    expect(fixture.nativeElement.textContent).not.toContain(
      'If nobody@example.com has access, we sent a sign-in link.',
    );
  });
});
