import { HttpClient } from '@angular/common/http';
import { Component, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import type {
  ConfirmEmailChangeResponse,
  EmailChangePreview,
} from '@re-property-crm/shared';
import { firstValueFrom, map } from 'rxjs';
import { environment } from '../../../environments/environment';
import { apiErrorMessage } from '../../core/api-error';

@Component({
  selector: 'app-confirm-email-page',
  imports: [RouterLink],
  templateUrl: './confirm-email-page.html',
  styleUrls: ['../public-page.scss', './confirm-email-page.scss'],
})
export class ConfirmEmailPage {
  private readonly http = inject(HttpClient);
  private readonly route = inject(ActivatedRoute);

  private readonly token = toSignal(
    this.route.paramMap.pipe(map((params) => params.get('token') ?? '')),
    { initialValue: this.route.snapshot.paramMap.get('token') ?? '' },
  );

  protected readonly preview = signal<EmailChangePreview | null>(null);
  protected readonly loading = signal(true);
  protected readonly busy = signal(false);
  protected readonly loadError = signal<string | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly confirmed = signal(false);
  protected readonly confirmFailed = signal(false);

  constructor() {
    void this.load();
  }

  protected async confirm(): Promise<void> {
    const token = this.token();
    this.busy.set(true);
    this.error.set(null);
    try {
      await firstValueFrom(
        this.http.post<ConfirmEmailChangeResponse>(
          `${environment.apiBaseUrl}/email-changes/${encodeURIComponent(token)}/confirm`,
          {},
        ),
      );
      this.confirmed.set(true);
      this.confirmFailed.set(false);
      this.preview.set({
        status: 'confirmed',
        maskedEmail: this.preview()?.maskedEmail,
      });
    } catch (error) {
      this.confirmed.set(false);
      this.confirmFailed.set(true);
      this.error.set(
        apiErrorMessage(error, 'Could not confirm this email change.'),
      );
    } finally {
      this.busy.set(false);
    }
  }

  private async load(): Promise<void> {
    try {
      const preview = await firstValueFrom(
        this.http.get<EmailChangePreview>(
          `${environment.apiBaseUrl}/email-changes/${encodeURIComponent(this.token())}`,
        ),
      );
      this.preview.set(preview);
      if (preview.status === 'confirmed') {
        this.confirmed.set(true);
      }
    } catch {
      this.loadError.set('Could not load this email confirmation.');
    } finally {
      this.loading.set(false);
    }
  }
}
