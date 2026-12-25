import { Component, inject, signal } from '@angular/core';
import { form, FormField, required } from '@angular/forms/signals';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import {
  clearInviteNext,
  isOtpType,
  parseHashParams,
  readInviteNext,
  safeNextPath,
} from '../../core/auth-redirect';
import { AuthService } from '../../core/auth.service';
import { passwordValidationError } from '../../core/password';

interface ResetPasswordFields {
  password: string;
  confirmPassword: string;
}

@Component({
  selector: 'app-reset-password-page',
  imports: [FormField, RouterLink],
  templateUrl: './reset-password-page.html',
  styleUrls: ['../public-page.scss', './reset-password-page.scss'],
})
export class ResetPasswordPage {
  private readonly auth = inject(AuthService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  protected readonly configured = this.auth.isConfigured;
  protected readonly loading = signal(true);
  protected readonly ready = signal(false);
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly loadError = signal<string | null>(null);

  protected readonly fields = signal<ResetPasswordFields>({
    password: '',
    confirmPassword: '',
  });
  protected readonly resetForm = form(this.fields, (path) => {
    required(path.password);
    required(path.confirmPassword);
  });

  constructor() {
    void this.bootstrap();
  }

  protected async submit(): Promise<void> {
    const { password, confirmPassword } = this.fields();
    const passwordError = passwordValidationError(password);
    if (passwordError) {
      this.error.set(passwordError);
      return;
    }
    if (password !== confirmPassword) {
      this.error.set('Passwords do not match.');
      return;
    }

    this.busy.set(true);
    this.error.set(null);
    const message = await this.auth.updatePassword(password);
    this.busy.set(false);
    if (message) {
      this.error.set(message);
      return;
    }

    await this.router.navigateByUrl(this.successPath());
  }

  private async bootstrap(): Promise<void> {
    const query = this.route.snapshot.queryParamMap;
    const hash = parseHashParams(
      typeof window === 'undefined' ? '' : window.location.hash,
    );

    const errorCode = query.get('error') || hash.get('error');
    if (errorCode) {
      this.fail('This reset link is invalid or has expired.');
      return;
    }

    const tokenHash = query.get('token_hash') || hash.get('token_hash');
    const type = query.get('type') || hash.get('type');
    const code = query.get('code');

    await this.auth.whenReady();

    if (tokenHash && type) {
      if (!isOtpType(type)) {
        this.fail('This reset link is not valid.');
        return;
      }
      const message = await this.auth.verifyOtp(tokenHash, type);
      if (message) {
        this.fail('This reset link is invalid or has expired.');
        return;
      }
      await this.auth.refreshSession();
    } else if (code) {
      const message = await this.auth.exchangeCode(code);
      if (message) {
        this.fail('This reset link is invalid or has expired.');
        return;
      }
      await this.auth.refreshSession();
    } else {
      await this.waitForSession();
    }

    if (!this.auth.isSignedIn()) {
      this.fail('This reset link is invalid or has expired.');
      return;
    }

    this.loading.set(false);
    this.ready.set(true);
  }

  private successPath(): string {
    const next = safeNextPath(
      this.route.snapshot.queryParamMap.get('next') || readInviteNext(),
    );
    if (next.startsWith('/invite/')) {
      clearInviteNext();
      return next;
    }
    if (this.auth.isSignedIn()) {
      return '/properties';
    }
    return '/login';
  }

  private async waitForSession(): Promise<void> {
    if (this.auth.isSignedIn()) {
      return;
    }
    for (let attempt = 0; attempt < 10; attempt += 1) {
      const session = await this.auth.refreshSession();
      if (session) {
        return;
      }
      await delay(50);
    }
  }

  private fail(message: string): void {
    this.loading.set(false);
    this.ready.set(false);
    this.loadError.set(message);
  }
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
