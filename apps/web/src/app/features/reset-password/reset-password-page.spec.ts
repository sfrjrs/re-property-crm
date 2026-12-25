import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter, Router } from '@angular/router';
import { of } from 'rxjs';
import { AuthService } from '../../core/auth.service';
import { ResetPasswordPage } from './reset-password-page';

describe('ResetPasswordPage', () => {
  let fixture: ComponentFixture<ResetPasswordPage>;
  let updatePassword: ReturnType<typeof vi.fn>;
  let router: Router;

  async function setup(options?: {
    signedIn?: boolean;
    query?: Record<string, string>;
  }): Promise<void> {
    sessionStorage.clear();
    updatePassword = vi.fn().mockResolvedValue(null);
    const signedIn = options?.signedIn ?? true;
    const query = options?.query ?? {};

    await TestBed.configureTestingModule({
      imports: [ResetPasswordPage],
      providers: [
        provideRouter([]),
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
            isSignedIn: () => signedIn,
            whenReady: async () => undefined,
            refreshSession: async () => (signedIn ? { access_token: 'jwt' } : null),
            verifyOtp: async () => null,
            exchangeCode: async () => null,
            updatePassword,
          },
        },
      ],
    }).compileComponents();

    router = TestBed.inject(Router);
    vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
    fixture = TestBed.createComponent(ResetPasswordPage);
    fixture.detectChanges();
    await fixture.whenStable();
    await Promise.resolve();
    fixture.detectChanges();
  }

  it('lets a recovery session set a new password and opens properties', async () => {
    await setup();

    expect(fixture.nativeElement.textContent).toContain('Choose a new password');

    const page = fixture.componentInstance as unknown as {
      fields: {
        set: (value: { password: string; confirmPassword: string }) => void;
      };
      submit: () => Promise<void>;
    };
    page.fields.set({ password: 'password1', confirmPassword: 'password1' });
    await page.submit();

    expect(updatePassword).toHaveBeenCalledWith('password1');
    expect(router.navigateByUrl).toHaveBeenCalledWith('/properties');
  });

  it('returns to the invite after a successful reset', async () => {
    await setup({ query: { next: '/invite/invite-token' } });
    const page = fixture.componentInstance as unknown as {
      fields: {
        set: (value: { password: string; confirmPassword: string }) => void;
      };
      submit: () => Promise<void>;
    };
    page.fields.set({ password: 'password1', confirmPassword: 'password1' });
    await page.submit();

    expect(router.navigateByUrl).toHaveBeenCalledWith('/invite/invite-token');
  });

  it('rejects a whitespace-only password before updating', async () => {
    await setup();
    const page = fixture.componentInstance as unknown as {
      fields: {
        set: (value: { password: string; confirmPassword: string }) => void;
      };
      submit: () => Promise<void>;
    };
    page.fields.set({ password: '        ', confirmPassword: '        ' });
    await page.submit();
    fixture.detectChanges();

    expect(updatePassword).not.toHaveBeenCalled();
    expect(fixture.nativeElement.textContent).toContain(
      'Password must be 8 to 72 characters and cannot be only spaces.',
    );
  });

  it('shows an error when the recovery session is missing', async () => {
    await setup({ signedIn: false });
    await new Promise((resolve) => setTimeout(resolve, 600));
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain(
      'This reset link is invalid or has expired.',
    );
  });
});
