import { Component, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import {
  clearInviteNext,
  isOtpType,
  nextPathFromCallback,
  parseHashParams,
  readInviteNext,
} from '../../core/auth-redirect';
import { AuthService } from '../../core/auth.service';

@Component({
  selector: 'app-auth-callback-page',
  imports: [RouterLink],
  templateUrl: './auth-callback-page.html',
  styleUrls: ['../public-page.scss', './auth-callback-page.scss'],
})
export class AuthCallbackPage {
  private readonly auth = inject(AuthService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  protected readonly busy = signal(true);
  protected readonly error = signal<string | null>(null);

  constructor() {
    void this.complete();
  }

  private async complete(): Promise<void> {
    const query = this.route.snapshot.queryParamMap;
    const hash = parseHashParams(
      typeof window === 'undefined' ? '' : window.location.hash,
    );

    const errorCode = query.get('error') || hash.get('error');
    const errorDescription =
      query.get('error_description') || hash.get('error_description');
    if (errorCode) {
      this.fail(friendlyAuthError(errorDescription || errorCode));
      return;
    }

    const next = nextPathFromCallback(
      query.get('next') || hash.get('next') || readInviteNext(),
      query.get('redirect_to') || hash.get('redirect_to'),
    );

    const tokenHash = query.get('token_hash') || hash.get('token_hash');
    const type = query.get('type') || hash.get('type');
    const code = query.get('code');

    await this.auth.whenReady();

    if (tokenHash && type) {
      if (!isOtpType(type)) {
        this.fail('This sign-in link is not valid.');
        return;
      }
      const message = await this.auth.verifyOtp(tokenHash, type);
      if (message) {
        this.fail('This sign-in link is invalid or has expired.');
        return;
      }
      await this.auth.refreshSession();
    } else if (code) {
      const message = await this.auth.exchangeCode(code);
      if (message) {
        this.fail('This sign-in link is invalid or has expired.');
        return;
      }
      await this.auth.refreshSession();
    } else {
      await this.waitForSession();
    }

    if (!this.auth.isSignedIn()) {
      this.fail('This sign-in link is invalid or has expired.');
      return;
    }

    if (next.startsWith('/invite/')) {
      clearInviteNext();
    }
    await this.router.navigateByUrl(next);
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
    this.busy.set(false);
    this.error.set(message);
  }
}

function friendlyAuthError(value: string): string {
  const cleaned = value.replace(/\+/g, ' ').trim();
  if (!cleaned || cleaned.length > 180 || /token/i.test(cleaned)) {
    return 'Sign-in could not be completed. Request a new link and try again.';
  }
  return cleaned;
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
