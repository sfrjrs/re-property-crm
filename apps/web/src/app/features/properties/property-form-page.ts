import { HttpClient } from '@angular/common/http';
import { Component, inject, signal } from '@angular/core';
import { form, FormField, required } from '@angular/forms/signals';
import { Router, RouterLink } from '@angular/router';
import type {
  AddressSuggestion,
  Property,
  UpsertPropertyInput,
} from '@re-property-crm/shared';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';

@Component({
  selector: 'app-property-form-page',
  imports: [FormField, RouterLink],
  templateUrl: './property-form-page.html',
  styleUrl: './property-form-page.scss',
})
export class PropertyFormPage {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);

  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);

  protected readonly fields = signal<UpsertPropertyInput>({
    name: '',
    addressLine1: '',
    city: '',
    region: '',
    postalCode: '',
    latitude: null,
    longitude: null,
  });

  protected readonly propertyForm = form(this.fields, (path) => {
    required(path.name);
    required(path.addressLine1);
    required(path.city);
    required(path.region);
    required(path.postalCode);
  });

  protected readonly addressSuggestions = signal<AddressSuggestion[]>([]);
  protected readonly addressSuggestionsOpen = signal(false);
  protected readonly addressSuggestionsLoading = signal(false);

  private addressSearchToken = 0;
  private addressSearchTimer: ReturnType<typeof setTimeout> | null = null;
  private skipNextAddressSearch = false;
  private readonly geoBias = signal<{ lat: number; lon: number } | null>(null);
  private geoBiasRequested = false;

  protected onAddressInput(event: Event): void {
    if (this.skipNextAddressSearch) {
      this.skipNextAddressSearch = false;
      return;
    }

    const value = (event.target as HTMLInputElement).value;
    this.fields.update((current) => ({
      ...current,
      latitude: null,
      longitude: null,
    }));
    this.scheduleAddressSearch(value);
  }

  protected onAddressFocus(): void {
    this.ensureGeoBias();
    if (this.addressSuggestions().length > 0) {
      this.addressSuggestionsOpen.set(true);
    }
  }

  protected onAddressBlur(): void {
    window.setTimeout(() => this.addressSuggestionsOpen.set(false), 150);
  }

  protected selectAddressSuggestion(suggestion: AddressSuggestion): void {
    this.skipNextAddressSearch = true;
    if (this.addressSearchTimer) {
      clearTimeout(this.addressSearchTimer);
      this.addressSearchTimer = null;
    }
    this.addressSearchToken += 1;

    this.fields.update((current) => ({
      ...current,
      addressLine1: suggestion.addressLine1,
      city: suggestion.city || current.city,
      region: suggestion.region || current.region,
      postalCode: suggestion.postalCode || current.postalCode,
      latitude: suggestion.latitude ?? null,
      longitude: suggestion.longitude ?? null,
    }));

    this.addressSuggestions.set([]);
    this.addressSuggestionsOpen.set(false);
    this.addressSuggestionsLoading.set(false);
  }

  private scheduleAddressSearch(term: string): void {
    if (this.addressSearchTimer) {
      clearTimeout(this.addressSearchTimer);
    }

    const trimmed = term.trim();
    if (trimmed.length < 3) {
      this.addressSearchToken += 1;
      this.addressSuggestions.set([]);
      this.addressSuggestionsOpen.set(false);
      this.addressSuggestionsLoading.set(false);
      return;
    }

    const token = ++this.addressSearchToken;
    this.addressSuggestionsLoading.set(true);
    this.addressSuggestionsOpen.set(true);

    this.addressSearchTimer = setTimeout(() => {
      void this.fetchAddressSuggestions(trimmed, token);
    }, 300);
  }

  private async fetchAddressSuggestions(
    term: string,
    token: number,
  ): Promise<void> {
    try {
      const bias = this.geoBias();
      const region = this.fields().region.trim();
      const results = await firstValueFrom(
        this.http.get<AddressSuggestion[]>(
          `${environment.apiBaseUrl}/address/suggestions`,
          {
            params: {
              q: term,
              ...(bias
                ? { lat: String(bias.lat), lon: String(bias.lon) }
                : {}),
              ...(region.length === 2 ? { state: region.toUpperCase() } : {}),
            },
          },
        ),
      );
      if (token !== this.addressSearchToken) {
        return;
      }
      this.addressSuggestions.set(results);
      this.addressSuggestionsOpen.set(results.length > 0);
    } catch {
      if (token !== this.addressSearchToken) {
        return;
      }
      this.addressSuggestions.set([]);
      this.addressSuggestionsOpen.set(false);
    } finally {
      if (token === this.addressSearchToken) {
        this.addressSuggestionsLoading.set(false);
      }
    }
  }

  private ensureGeoBias(): void {
    if (this.geoBiasRequested || this.geoBias()) {
      return;
    }
    this.geoBiasRequested = true;

    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (position) => {
        this.geoBias.set({
          lat: position.coords.latitude,
          lon: position.coords.longitude,
        });
        const currentAddress = this.fields().addressLine1.trim();
        if (currentAddress.length >= 3) {
          this.scheduleAddressSearch(currentAddress);
        }
      },
      () => {},
      { maximumAge: 600_000, timeout: 8_000, enableHighAccuracy: false },
    );
  }

  protected async save(): Promise<void> {
    this.busy.set(true);
    this.error.set(null);

    try {
      const created = await firstValueFrom(
        this.http.post<Property>(
          `${environment.apiBaseUrl}/properties`,
          this.fields(),
        ),
      );
      await this.router.navigate(['/properties', created.id]);
    } catch {
      this.error.set('Could not save this property. Check the fields and try again.');
    } finally {
      this.busy.set(false);
    }
  }
}
