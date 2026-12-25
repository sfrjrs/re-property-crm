import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { AuthService } from '../../core/auth.service';
import { ForgotPasswordPage } from './forgot-password-page';

describe('ForgotPasswordPage', () => {
  let fixture: ComponentFixture<ForgotPasswordPage>;
  let requestPasswordReset: ReturnType<typeof vi.fn>;

  async function setup(query: Record<string, string> = {}): Promise<void> {
    requestPasswordReset = vi.fn().mockResolvedValue(undefined);

    await TestBed.configureTestingModule({
      imports: [ForgotPasswordPage],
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
            requestPasswordReset,
          },
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(ForgotPasswordPage);
    fixture.detectChanges();
  }

  it('sends a reset email and always shows the same check-your-email copy', async () => {
    await setup({ next: '/invite/invite-token' });
    const page = fixture.componentInstance as unknown as {
      fields: { set: (value: { email: string }) => void };
      submit: () => Promise<void>;
    };
    page.fields.set({ email: 'owner@example.com' });
    await page.submit();
    fixture.detectChanges();

    expect(requestPasswordReset).toHaveBeenCalledWith(
      'owner@example.com',
      `${window.location.origin}/reset-password?next=${encodeURIComponent('/invite/invite-token')}`,
    );
    expect(fixture.nativeElement.textContent).toContain(
      'If owner@example.com has an account, we sent a password reset link.',
    );
  });

  it('still shows check-your-email copy when the reset request fails', async () => {
    await setup();
    requestPasswordReset.mockRejectedValue(new Error('User not found'));
    const page = fixture.componentInstance as unknown as {
      fields: { set: (value: { email: string }) => void };
      submit: () => Promise<void>;
    };
    page.fields.set({ email: 'missing@example.com' });
    await page.submit();
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain(
      'If missing@example.com has an account, we sent a password reset link.',
    );
    expect(fixture.nativeElement.textContent).not.toContain('User not found');
  });
});
