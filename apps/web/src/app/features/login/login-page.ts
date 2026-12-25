import { HttpClient } from '@angular/common/http';
import { Component, inject, signal } from '@angular/core';
import { email, form, FormField, required } from '@angular/forms/signals';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import type { InvitePreview } from '@re-property-crm/shared';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';
import {
  checkYourEmailMessage,
  magicLinkRedirectTo,
  rememberInviteNext,
  safeNextPath,
} from '../../core/auth-redirect';
import { AuthService } from '../../core/auth.service';

interface MagicLinkFields {
  email: string;
}

interface LoginCredentials {
  email: string;
  password: string;
}

@Component({
  selector: 'app-login-page',
  imports: [FormField, RouterLink],
  templateUrl: './login-page.html',
  styleUrls: ['../public-page.scss', './login-page.scss'],
})
export class LoginPage {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly http = inject(HttpClient);

  protected readonly configured = this.auth.isConfigured;
  protected readonly magicLinkEnabled = environment.magicLinkEnabled;
  protected readonly error = signal<string | null>(null);
  protected readonly busy = signal(false);
  protected readonly sentMessage = signal<string | null>(null);
  protected readonly inviteBanner = signal<string | null>(null);
  protected readonly passwordOpen = signal(false);

  protected readonly magicLink = signal<MagicLinkFields>({ email: '' });
  protected readonly magicLinkForm = form(this.magicLink, (path) => {
    required(path.email);
    email(path.email);
  });

  protected readonly credentials = signal<LoginCredentials>({
    email: '',
    password: '',
  });

  protected readonly credentialsForm = form(this.credentials, (path) => {
    required(path.email);
    email(path.email);
    required(path.password);
  });

  constructor() {
    void this.bootstrap();
  }

  protected async sendMagicLink(): Promise<void> {
    const currentEmail = this.magicLink().email.trim();
    if (!isValidEmail(currentEmail)) {
      this.error.set('Enter a valid email.');
      return;
    }
    this.busy.set(true);
    this.error.set(null);

    try {
      await this.auth.sendMagicLink(currentEmail, magicLinkRedirectTo(this.nextPath()));
    } catch {
      // Always show the same copy so account existence is not revealed.
    }

    this.busy.set(false);
    this.sentMessage.set(checkYourEmailMessage(currentEmail));
  }

  protected async signIn(): Promise<void> {
    const current = this.credentials();
    this.busy.set(true);
    this.error.set(null);

    const message = await this.auth.signIn(current.email, current.password);
    this.busy.set(false);

    if (message) {
      this.error.set(message);
      return;
    }

    await this.router.navigateByUrl(safeNextPath(this.nextPath()));
  }

  protected togglePassword(): void {
    this.passwordOpen.update((open) => !open);
  }

  protected forgotPasswordLink(): string {
    const next = this.nextPath();
    return next ? `/forgot-password?next=${encodeURIComponent(next)}` : '/forgot-password';
  }

  protected async resendMagicLink(): Promise<void> {
    await this.sendMagicLink();
  }

  protected useDifferentEmail(): void {
    this.sentMessage.set(null);
    this.error.set(null);
    this.magicLink.set({ email: '' });
  }

  private nextPath(): string | null {
    const params = this.route.snapshot.queryParamMap;
    const invite = params.get('invite');
    if (invite) {
      return `/invite/${invite}`;
    }
    return params.get('next');
  }

  private async bootstrap(): Promise<void> {
    await this.auth.whenReady();
    const next = this.nextPath();
    if (next?.startsWith('/invite/')) {
      rememberInviteNext(safeNextPath(next));
    }

    if (this.auth.isSignedIn()) {
      await this.router.navigateByUrl(safeNextPath(next));
      return;
    }

    const invite = this.route.snapshot.queryParamMap.get('invite');
    if (!invite) {
      return;
    }

    try {
      const preview = await firstValueFrom(
        this.http.get<InvitePreview>(
          `${environment.apiBaseUrl}/invites/${encodeURIComponent(invite)}`,
        ),
      );
      if (preview.organizationName) {
        const masked = preview.maskedEmail
          ? ` Sign in as ${preview.maskedEmail}.`
          : '';
        this.inviteBanner.set(
          `You were invited to ${preview.organizationName}.${masked}`,
        );
      }
    } catch {
      this.inviteBanner.set('Sign in to accept your organization invite.');
    }
  }
}

function isValidEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}
