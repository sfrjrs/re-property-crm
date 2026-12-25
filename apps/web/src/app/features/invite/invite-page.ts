import { HttpClient } from '@angular/common/http';
import { Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { email, form, FormField, required } from '@angular/forms/signals';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import type {
  AcceptInviteResponse,
  InvitePasswordSetupResponse,
  InvitePreview,
} from '@re-property-crm/shared';
import { firstValueFrom, map } from 'rxjs';
import { environment } from '../../../environments/environment';
import {
  apiErrorMessage,
  isInviteEmailMismatch,
  isSignInRequired,
} from '../../core/api-error';
import {
  checkYourEmailMessage,
  rememberInviteNext,
} from '../../core/auth-redirect';
import { AuthService } from '../../core/auth.service';
import { OrganizationService } from '../../core/organization.service';
import { passwordValidationError } from '../../core/password';

interface PasswordSetupFields {
  email: string;
  password: string;
  confirmPassword: string;
}

interface ExistingPasswordFields {
  email: string;
  password: string;
}

@Component({
  selector: 'app-invite-page',
  imports: [RouterLink, FormField],
  templateUrl: './invite-page.html',
  styleUrls: ['../public-page.scss', './invite-page.scss'],
})
export class InvitePage {
  private readonly http = inject(HttpClient);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly auth = inject(AuthService);
  private readonly organizations = inject(OrganizationService);

  private readonly token = toSignal(
    this.route.paramMap.pipe(map((params) => params.get('token') ?? '')),
    { initialValue: this.route.snapshot.paramMap.get('token') ?? '' },
  );

  protected readonly preview = signal<InvitePreview | null>(null);
  protected readonly loadError = signal<string | null>(null);
  protected readonly loading = signal(true);
  protected readonly busy = signal(false);
  protected readonly sentMessage = signal<string | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly emailMismatch = signal(false);
  protected readonly sessionReady = signal(false);
  protected readonly magicLinkEnabled = environment.magicLinkEnabled;
  protected readonly passwordMode = signal<'set_password' | 'sign_in'>(
    'set_password',
  );

  protected readonly signedIn = this.auth.isSignedIn;
  protected readonly sessionEmail = this.auth.sessionEmail;
  protected readonly configured = this.auth.isConfigured;

  protected readonly status = computed(() => this.preview()?.status ?? null);

  protected readonly passwordSetup = signal<PasswordSetupFields>({
    email: '',
    password: '',
    confirmPassword: '',
  });
  protected readonly passwordSetupForm = form(this.passwordSetup, (path) => {
    required(path.email);
    email(path.email);
    required(path.password);
    required(path.confirmPassword);
  });

  protected readonly existingPassword = signal<ExistingPasswordFields>({
    email: '',
    password: '',
  });
  protected readonly existingPasswordForm = form(
    this.existingPassword,
    (path) => {
      required(path.email);
      email(path.email);
      required(path.password);
    },
  );

  constructor() {
    void this.load();
  }

  protected async sendMagicLink(): Promise<void> {
    const preview = this.preview();
    const token = this.token();
    if (!preview || preview.status !== 'pending' || !token) {
      return;
    }

    this.busy.set(true);
    this.error.set(null);
    rememberInviteNext(`/invite/${token}`);

    try {
      await firstValueFrom(
        this.http.post(`${environment.apiBaseUrl}/invites/${encodeURIComponent(token)}/sign-in`, {}),
      );
      this.sentMessage.set(
        checkYourEmailMessage(preview.maskedEmail || 'the invited email'),
      );
    } catch (error) {
      this.error.set('Could not send a sign-in link. Try again.');
    } finally {
      this.busy.set(false);
    }
  }

  protected switchPasswordMode(mode: 'set_password' | 'sign_in'): void {
    this.passwordMode.set(mode);
    this.error.set(null);
  }

  protected forgotPasswordLink(): string {
    const token = this.token();
    return token
      ? `/forgot-password?next=${encodeURIComponent(`/invite/${token}`)}`
      : '/forgot-password';
  }

  protected async submitPasswordSetup(): Promise<void> {
    const token = this.token();
    const { email: invitedEmail, password, confirmPassword } = this.passwordSetup();
    if (!token) {
      return;
    }
    if (!invitedEmail.trim()) {
      this.error.set('Enter the invited email.');
      return;
    }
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

    try {
      const result = await firstValueFrom(
        this.http.post<InvitePasswordSetupResponse>(
          `${environment.apiBaseUrl}/invites/${encodeURIComponent(token)}/password`,
          { password },
        ),
      );
      const signInError = await this.auth.signIn(invitedEmail.trim(), password);
      if (signInError) {
        this.error.set(signInError);
        return;
      }
      if (result.status === 'accepted' && result.organizationId) {
        await this.finishAccepted(result.organizationId);
        return;
      }
      await this.accept();
    } catch (error) {
      if (isSignInRequired(error)) {
        this.passwordMode.set('sign_in');
        this.error.set(
          apiErrorMessage(
            error,
            'Sign in with your existing password to accept this invite.',
          ),
        );
      } else {
        this.error.set(
          apiErrorMessage(error, 'Could not set a password for this invite.'),
        );
      }
    } finally {
      this.busy.set(false);
    }
  }

  protected async signInWithExistingPassword(): Promise<void> {
    const current = this.existingPassword();
    this.busy.set(true);
    this.error.set(null);

    const message = await this.auth.signIn(current.email, current.password);
    if (message) {
      this.busy.set(false);
      this.error.set(message);
      return;
    }

    this.busy.set(false);
    await this.accept();
  }

  protected async accept(): Promise<void> {
    const token = this.token();
    if (!token) {
      return;
    }
    this.busy.set(true);
    this.error.set(null);
    this.emailMismatch.set(false);

    try {
      const result = await firstValueFrom(
        this.http.post<AcceptInviteResponse>(
          `${environment.apiBaseUrl}/invites/${encodeURIComponent(token)}/accept`,
          {},
        ),
      );
      await this.finishAccepted(result.organizationId);
    } catch (error) {
      if (isInviteEmailMismatch(error)) {
        this.emailMismatch.set(true);
      } else {
        this.error.set(
          apiErrorMessage(error, 'Could not accept this invite. Try again.'),
        );
      }
    } finally {
      this.busy.set(false);
    }
  }

  protected async signOut(): Promise<void> {
    this.organizations.resetForSignOut();
    await this.auth.signOut();
    this.emailMismatch.set(false);
    this.error.set(null);
  }

  private async finishAccepted(organizationId: string | undefined): Promise<void> {
    this.organizations.reloadMe();
    if (organizationId) {
      this.organizations.select(organizationId);
    }
    await this.router.navigateByUrl('/properties');
  }

  private async load(): Promise<void> {
    await this.auth.whenReady();
    this.sessionReady.set(true);

    const token = this.token();
    if (token) {
      rememberInviteNext(`/invite/${token}`);
    }

    try {
      const preview = await firstValueFrom(
        this.http.get<InvitePreview>(
          `${environment.apiBaseUrl}/invites/${encodeURIComponent(token)}`,
        ),
      );
      this.preview.set(preview);
      this.passwordMode.set(
        preview.nextStep === 'sign_in' ? 'sign_in' : 'set_password',
      );
      if (preview.status === 'pending' && this.auth.isSignedIn()) {
        await this.accept();
      }
    } catch {
      this.loadError.set('Could not load this invite.');
    } finally {
      this.loading.set(false);
    }
  }
}
