import { HttpClient } from '@angular/common/http';
import { httpResource } from '@angular/common/http';
import {
  Component,
  computed,
  effect,
  inject,
  signal,
} from '@angular/core';
import { form, FormField, required } from '@angular/forms/signals';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import type {
  AddressSuggestion,
  Property,
  PropertyPhoto,
  PropertyWithPhotos,
  UpsertPropertyInput,
} from '@re-property-crm/shared';
import { toSignal } from '@angular/core/rxjs-interop';
import { firstValueFrom, map } from 'rxjs';
import { environment } from '../../../environments/environment';
import { OrganizationService } from '../../core/organization.service';
import { PropertyPhotos } from './property-photos';

@Component({
  selector: 'app-property-form-page',
  imports: [FormField, RouterLink, PropertyPhotos],
  templateUrl: './property-form-page.html',
  styleUrl: './property-form-page.scss',
})
export class PropertyFormPage {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly organizations = inject(OrganizationService);

  private readonly propertyId = toSignal(
    this.route.paramMap.pipe(map((params) => params.get('propertyId'))),
    { initialValue: null as string | null },
  );

  protected readonly isCreate = computed(() => !this.propertyId());

  protected readonly pageTitle = computed(() =>
    this.isCreate() ? 'Add property' : 'Edit property',
  );

  protected readonly savedName = signal('');
  protected readonly breadcrumbLabel = computed(() =>
    this.isCreate() ? 'Add property' : this.savedName() || 'Edit property',
  );

  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly saved = signal(false);

  protected readonly fields = signal<UpsertPropertyInput>({
    name: '',
    addressLine1: '',
    city: '',
    region: '',
    postalCode: '',
  });

  protected readonly propertyForm = form(this.fields, (path) => {
    required(path.name);
    required(path.addressLine1);
    required(path.city);
    required(path.region);
    required(path.postalCode);
  });

  private readonly loadedKey = signal<string | null>(null);

  protected readonly photoList = signal<PropertyPhoto[]>([]);

  protected readonly detail = httpResource<PropertyWithPhotos>(() => {
    const id = this.propertyId();
    const organizationId = this.organizations.selectedOrganizationId();
    if (!id || !organizationId) {
      return undefined;
    }
    return `${environment.apiBaseUrl}/properties/${id}?org=${organizationId}`;
  });

  protected readonly photos = this.photoList.asReadonly();

  protected readonly addressSuggestions = signal<AddressSuggestion[]>([]);
  protected readonly addressSuggestionsOpen = signal(false);
  protected readonly addressSuggestionsLoading = signal(false);

  private addressSearchToken = 0;
  private addressSearchTimer: ReturnType<typeof setTimeout> | null = null;
  private skipNextAddressSearch = false;
  private readonly geoBias = signal<{ lat: number; lon: number } | null>(null);
  private geoBiasRequested = false;

  constructor() {
    effect(() => {
      const id = this.propertyId();
      const organizationId = this.organizations.selectedOrganizationId();
      if (!id || !organizationId || !this.detail.hasValue()) {
        return;
      }

      const property = this.detail.value()!;
      const key = `${organizationId}:${id}`;
      this.photoList.set(property.photos);

      if (this.loadedKey() !== key) {
        this.loadedKey.set(key);
        this.savedName.set(property.name);
        this.fields.set({
          name: property.name,
          addressLine1: property.addressLine1,
          city: property.city,
          region: property.region,
          postalCode: property.postalCode,
        });
      }
    });

    effect(() => {
      const organizationId = this.organizations.selectedOrganizationId();
      const id = this.propertyId();
      if (!organizationId || !id) {
        this.loadedKey.set(null);
        this.savedName.set('');
        this.photoList.set([]);
      }
    });

    effect(() => {
      this.propertyId();
      this.organizations.selectedOrganizationId();
      this.saved.set(false);
    });
  }

  protected onFormEdited(): void {
    if (this.saved()) {
      this.saved.set(false);
    }
  }

  protected onPhotosRefreshed(updated: PropertyWithPhotos): void {
    this.photoList.set(updated.photos);
  }

  protected onAddressInput(event: Event): void {
    if (this.skipNextAddressSearch) {
      this.skipNextAddressSearch = false;
      return;
    }

    const value = (event.target as HTMLInputElement).value;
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
    }));

    this.addressSuggestions.set([]);
    this.addressSuggestionsOpen.set(false);
    this.addressSuggestionsLoading.set(false);
    this.onFormEdited();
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
    this.saved.set(false);

    const body = this.fields();

    try {
      if (this.isCreate()) {
        const created = await firstValueFrom(
          this.http.post<Property>(`${environment.apiBaseUrl}/properties`, body),
        );
        await this.router.navigate(['/properties', created.id]);
      } else {
        await firstValueFrom(
          this.http.patch<Property>(
            `${environment.apiBaseUrl}/properties/${this.propertyId()}`,
            body,
          ),
        );
        this.detail.reload();
        this.savedName.set(body.name);
        this.saved.set(true);
      }
    } catch {
      this.error.set('Could not save this property. Check the fields and try again.');
    } finally {
      this.busy.set(false);
    }
  }
}