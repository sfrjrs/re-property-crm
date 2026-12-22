import { HttpClient } from '@angular/common/http';
import {
  Component,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import type { PropertyPhoto, PropertyWithPhotos } from '@re-property-crm/shared';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';

const MAX_PHOTOS = 5;

@Component({
  selector: 'app-property-photos',
  templateUrl: './property-photos.html',
  styleUrl: './property-photos.scss',
})
export class PropertyPhotos {
  private readonly http = inject(HttpClient);

  readonly propertyId = input.required<string>();
  readonly photos = input.required<PropertyPhoto[]>();

  readonly refreshed = output<PropertyWithPhotos>();

  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);

  protected readonly maxPhotos = MAX_PHOTOS;

  protected async onFileSelected(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) {
      return;
    }

    if (this.photos().length >= MAX_PHOTOS) {
      this.error.set(`You can upload at most ${MAX_PHOTOS} photos per property.`);
      return;
    }

    this.busy.set(true);
    this.error.set(null);

    const body = new FormData();
    body.append('file', file);

    try {
      const updated = await firstValueFrom(
        this.http.post<PropertyWithPhotos>(
          `${environment.apiBaseUrl}/properties/${this.propertyId()}/photos`,
          body,
        ),
      );
      this.refreshed.emit(updated);
    } catch {
      this.error.set('Could not upload this photo. Use JPEG, PNG, or WebP under 10 MB.');
    } finally {
      this.busy.set(false);
    }
  }

  protected async removePhoto(photoId: string): Promise<void> {
    this.busy.set(true);
    this.error.set(null);

    try {
      const updated = await firstValueFrom(
        this.http.delete<PropertyWithPhotos>(
          `${environment.apiBaseUrl}/properties/${this.propertyId()}/photos/${photoId}`,
        ),
      );
      this.refreshed.emit(updated);
    } catch {
      this.error.set('Could not remove this photo.');
    } finally {
      this.busy.set(false);
    }
  }
}