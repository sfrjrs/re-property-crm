import { HttpClient } from '@angular/common/http';
import { Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import type { AcceptInviteResponse, InvitePreview } from '@re-property-crm/shared';
import { firstValueFrom, map } from 'rxjs';
import { environment } from '../../../environments/environment';
import { apiErrorMessage, isInviteEmailMismatch } from '../../core/api-error';
import {
  checkYourEmailMessage,
  rememberInviteNext,
} from '../../core/auth-redirect';
import { AuthService } from '../../core/auth.service';
import { OrganizationService } from '../../core/organization.service';

@Component({
  selector: 'app-invite-page',
  imports: [RouterLink],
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

  protected readonly signedIn = this.auth.isSignedIn;
  protected readonly sessionEmail = this.auth.sessionEmail;
  protected readonly configured = this.auth.isConfigured;

  protected readonly status = computed(() => this.preview()?.status ?? null);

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
      this.organizations.reloadMe();
      if (result.organizationId) {
        this.organizations.select(result.organizationId);
      }
      await this.router.navigateByUrl('/properties');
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
