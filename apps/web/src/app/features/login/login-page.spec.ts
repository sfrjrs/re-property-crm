import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AuthService } from '../../core/auth.service';
import { LoginPage } from './login-page';

describe('LoginPage magic link', () => {
  let fixture: ComponentFixture<LoginPage>;
  let sendMagicLink: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    sendMagicLink = vi.fn().mockRejectedValue(new Error('User not found'));

    await TestBed.configureTestingModule({
      imports: [LoginPage],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: AuthService,
          useValue: {
            isConfigured: true,
            isSignedIn: () => false,
            whenReady: async () => undefined,
            sendMagicLink,
            signIn: async () => null,
          },
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(LoginPage);
    fixture.detectChanges();
    await fixture.whenStable();
  });

  it('shows the same check-your-email copy when Auth reports a missing account', async () => {
    const page = fixture.componentInstance as unknown as {
      magicLink: { set: (value: { email: string }) => void };
      sendMagicLink: () => Promise<void>;
    };
    page.magicLink.set({ email: 'nobody@example.com' });
    await page.sendMagicLink();
    fixture.detectChanges();

    expect(sendMagicLink).toHaveBeenCalled();
    expect(fixture.nativeElement.textContent).toContain(
      'If nobody@example.com has access, we sent a sign-in link.',
    );
    expect(fixture.nativeElement.textContent).not.toContain('User not found');
  });

  it('rejects an invalid email before sending a magic link', async () => {
    const page = fixture.componentInstance as unknown as {
      magicLink: { set: (value: { email: string }) => void };
      sendMagicLink: () => Promise<void>;
    };
    page.magicLink.set({ email: 'not-an-email' });
    await page.sendMagicLink();
    fixture.detectChanges();

    expect(sendMagicLink).not.toHaveBeenCalled();
    expect(fixture.nativeElement.textContent).toContain('Enter a valid email.');
  });

  it('offers resend and a different email after the check-your-email state', async () => {
    sendMagicLink.mockResolvedValue(undefined);
    const page = fixture.componentInstance as unknown as {
      magicLink: { set: (value: { email: string }) => void };
      sendMagicLink: () => Promise<void>;
    };
    page.magicLink.set({ email: 'owner@example.com' });
    await page.sendMagicLink();
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('Resend');
    expect(fixture.nativeElement.textContent).toContain('Use a different email');
  });
});
