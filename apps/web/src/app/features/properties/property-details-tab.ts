import { HttpClient } from '@angular/common/http';
import {
  Component,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import type {
  AddressSuggestion,
  Property,
  PropertyPhoto,
  PropertyType,
  PropertyWithPhotos,
  UpdatePropertyInput,
} from '@re-property-crm/shared';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';
import { PropertyPhotos } from './property-photos';
import { PROPERTY_TYPE_LABELS } from './property-format';
import { numericFieldError, readOptionalNumeric } from './property-numeric';

interface DetailsDraft {
  name: string;
  addressLine1: string;
  city: string;
  region: string;
  postalCode: string;
  latitude: number | null;
  longitude: number | null;
  propertyType: PropertyType | '';
  bedrooms: string;
  bathrooms: string;
  livingAreaSqft: string;
  lotSizeSqft: string;
  yearBuilt: string;
  parkingGarage: string;
}

@Component({
  selector: 'app-property-details-tab',
  imports: [PropertyPhotos],
  templateUrl: './property-details-tab.html',
  styleUrl: './property-details-tab.scss',
})
export class PropertyDetailsTab {
  private readonly http = inject(HttpClient);

  readonly property = input.required<PropertyWithPhotos>();
  readonly saved = output<Property>();
  readonly photosRefreshed = output<PropertyWithPhotos>();
  readonly dirtyChange = output<boolean>();

  protected readonly typeLabels = PROPERTY_TYPE_LABELS;
  protected readonly typeOptions = Object.keys(PROPERTY_TYPE_LABELS) as PropertyType[];
  protected readonly draft = signal<DetailsDraft>(this.emptyDraft());
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly savedMessage = signal(false);
  protected readonly fieldErrors = signal<Record<string, string>>({});

  protected readonly addressSuggestions = signal<AddressSuggestion[]>([]);
  protected readonly addressSuggestionsOpen = signal(false);
  protected readonly addressSuggestionsLoading = signal(false);
  private addressSearchToken = 0;
  private addressSearchTimer: ReturnType<typeof setTimeout> | null = null;
  private skipNextAddressSearch = false;
  private loadedId: string | null = null;

  constructor() {
    effect(() => {
      const property = this.property();
      untracked(() => {
        if (this.loadedId !== property.id || !this.isDirty()) {
          this.loadedId = property.id;
          this.draft.set(this.fromProperty(property));
          this.emitDirty();
        }
      });
    });
  }

  photos(): PropertyPhoto[] {
    return this.property().photos;
  }

  isDirty(): boolean {
    return JSON.stringify(this.draft()) !== JSON.stringify(this.fromProperty(this.property()));
  }

  reset(): void {
    this.draft.set(this.fromProperty(this.property()));
    this.error.set(null);
    this.savedMessage.set(false);
    this.fieldErrors.set({});
    this.emitDirty();
  }

  async save(): Promise<boolean> {
    const errors = this.validate();
    this.fieldErrors.set(errors);
    if (Object.keys(errors).length > 0) {
      return false;
    }

    this.busy.set(true);
    this.error.set(null);
    this.savedMessage.set(false);
    const draft = this.draft();
    const body: UpdatePropertyInput = {
      name: draft.name,
      addressLine1: draft.addressLine1,
      city: draft.city,
      region: draft.region,
      postalCode: draft.postalCode,
      latitude: draft.latitude,
      longitude: draft.longitude,
      propertyType: draft.propertyType || null,
      bedrooms: readOptionalNumeric(draft.bedrooms),
      bathrooms: readOptionalNumeric(draft.bathrooms),
      livingAreaSqft: readOptionalNumeric(draft.livingAreaSqft),
      lotSizeSqft: readOptionalNumeric(draft.lotSizeSqft),
      yearBuilt: readOptionalNumeric(draft.yearBuilt),
      parkingGarage: draft.parkingGarage,
    };

    try {
      const updated = await firstValueFrom(
        this.http.patch<Property>(
          `${environment.apiBaseUrl}/properties/${this.property().id}`,
          body,
        ),
      );
      this.draft.set(this.fromProperty(updated));
      this.saved.emit(updated);
      this.savedMessage.set(true);
      this.emitDirty();
      return true;
    } catch {
      this.error.set('Could not save this property. Check the fields and try again.');
      return false;
    } finally {
      this.busy.set(false);
    }
  }

  protected update<K extends keyof DetailsDraft>(key: K, value: DetailsDraft[K]): void {
    this.draft.update((current) => ({ ...current, [key]: value }));
    this.savedMessage.set(false);
    this.emitDirty();
  }

  protected onAddressInput(event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    this.update('addressLine1', value);
    this.update('latitude', null);
    this.update('longitude', null);
    if (this.skipNextAddressSearch) {
      this.skipNextAddressSearch = false;
      return;
    }
    this.scheduleAddressSearch(value);
  }

  protected selectAddressSuggestion(suggestion: AddressSuggestion): void {
    this.skipNextAddressSearch = true;
    this.draft.update((current) => ({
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
    this.emitDirty();
  }

  protected onPhotosRefreshed(updated: PropertyWithPhotos): void {
    this.photosRefreshed.emit(updated);
  }

  private scheduleAddressSearch(term: string): void {
    if (this.addressSearchTimer) {
      clearTimeout(this.addressSearchTimer);
    }
    const trimmed = term.trim();
    if (trimmed.length < 3) {
      this.addressSuggestions.set([]);
      this.addressSuggestionsOpen.set(false);
      return;
    }
    const token = ++this.addressSearchToken;
    this.addressSuggestionsLoading.set(true);
    this.addressSuggestionsOpen.set(true);
    this.addressSearchTimer = setTimeout(() => {
      void this.fetchAddressSuggestions(trimmed, token);
    }, 300);
  }

  private async fetchAddressSuggestions(term: string, token: number): Promise<void> {
    try {
      const results = await firstValueFrom(
        this.http.get<AddressSuggestion[]>(
          `${environment.apiBaseUrl}/address/suggestions`,
          { params: { q: term } },
        ),
      );
      if (token !== this.addressSearchToken) {
        return;
      }
      this.addressSuggestions.set(results);
      this.addressSuggestionsOpen.set(results.length > 0);
    } catch {
      if (token === this.addressSearchToken) {
        this.addressSuggestions.set([]);
        this.addressSuggestionsOpen.set(false);
      }
    } finally {
      if (token === this.addressSearchToken) {
        this.addressSuggestionsLoading.set(false);
      }
    }
  }

  private validate(): Record<string, string> {
    const draft = this.draft();
    const errors: Record<string, string> = {};
    if (!draft.name.trim()) errors['name'] = 'Name is required';
    if (!draft.addressLine1.trim()) errors['addressLine1'] = 'Address line 1 is required';
    if (!draft.city.trim()) errors['city'] = 'City is required';
    if (!draft.region.trim()) errors['region'] = 'State / region is required';
    if (!draft.postalCode.trim()) errors['postalCode'] = 'Postal code is required';
    const bedsError = numericFieldError(draft.bedrooms, 'Beds', { integer: true });
    const bathsError = numericFieldError(draft.bathrooms, 'Baths');
    const livingError = numericFieldError(draft.livingAreaSqft, 'Living area', {
      integer: true,
    });
    const lotError = numericFieldError(draft.lotSizeSqft, 'Lot size', {
      integer: true,
    });
    const yearError = numericFieldError(draft.yearBuilt, 'Year built', {
      integer: true,
    });
    if (bedsError) errors['bedrooms'] = bedsError;
    if (bathsError) errors['bathrooms'] = bathsError;
    if (livingError) errors['livingAreaSqft'] = livingError;
    if (lotError) errors['lotSizeSqft'] = lotError;
    if (yearError) errors['yearBuilt'] = yearError;
    return errors;
  }

  private emitDirty(): void {
    this.dirtyChange.emit(this.isDirty());
  }

  private fromProperty(property: Property): DetailsDraft {
    return {
      name: property.name,
      addressLine1: property.addressLine1,
      city: property.city,
      region: property.region,
      postalCode: property.postalCode,
      latitude: property.latitude,
      longitude: property.longitude,
      propertyType: property.propertyType ?? '',
      bedrooms: property.bedrooms?.toString() ?? '',
      bathrooms: property.bathrooms?.toString() ?? '',
      livingAreaSqft: property.livingAreaSqft?.toString() ?? '',
      lotSizeSqft: property.lotSizeSqft?.toString() ?? '',
      yearBuilt: property.yearBuilt?.toString() ?? '',
      parkingGarage: property.parkingGarage ?? '',
    };
  }

  private emptyDraft(): DetailsDraft {
    return {
      name: '',
      addressLine1: '',
      city: '',
      region: '',
      postalCode: '',
      latitude: null,
      longitude: null,
      propertyType: '',
      bedrooms: '',
      bathrooms: '',
      livingAreaSqft: '',
      lotSizeSqft: '',
      yearBuilt: '',
      parkingGarage: '',
    };
  }
}
