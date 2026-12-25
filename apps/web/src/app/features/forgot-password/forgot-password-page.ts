import { Component, inject, signal } from '@angular/core';
import { email, form, FormField, required } from '@angular/forms/signals';
import { ActivatedRoute, RouterLink } from '@angular/router';
import {
  checkYourResetEmailMessage,
  passwordResetRedirectTo,
  rememberInviteNext,
  safeNextPath,
} from '../../core/auth-redirect';
import { AuthService } from '../../core/auth.service';

interface ForgotPasswordFields {
  email: string;
}

@Component({
  selector: 'app-forgot-password-page',
  imports: [FormField, RouterLink],
  templateUrl: './forgot-password-page.html',
  styleUrls: ['../public-page.scss', './forgot-password-page.scss'],
})
export class ForgotPasswordPage {
  private readonly auth = inject(AuthService);
  private readonly route = inject(ActivatedRoute);

  protected readonly configured = this.auth.isConfigured;
  protected readonly error = signal<string | null>(null);
  protected readonly busy = signal(false);
  protected readonly sentMessage = signal<string | null>(null);

  protected readonly fields = signal<ForgotPasswordFields>({ email: '' });
  protected readonly forgotForm = form(this.fields, (path) => {
    required(path.email);
    email(path.email);
  });

  constructor() {
    const next = this.nextPath();
    if (next?.startsWith('/invite/')) {
      rememberInviteNext(safeNextPath(next));
    }
  }

  protected loginLink(): string {
    const next = this.nextPath();
    return next ? `/login?next=${encodeURIComponent(next)}` : '/login';
  }

  protected async submit(): Promise<void> {
    const currentEmail = this.fields().email.trim();
    if (!isValidEmail(currentEmail)) {
      this.error.set('Enter a valid email.');
      return;
    }

    this.busy.set(true);
    this.error.set(null);

    try {
      await this.auth.requestPasswordReset(
        currentEmail,
        passwordResetRedirectTo(this.nextPath()),
      );
    } catch {
      // Always show the same copy so account existence is not revealed.
    }

    this.busy.set(false);
    this.sentMessage.set(checkYourResetEmailMessage(currentEmail));
  }

  private nextPath(): string | null {
    return this.route.snapshot.queryParamMap.get('next');
  }
}

function isValidEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}
