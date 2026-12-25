import { HttpClient } from '@angular/common/http';
import { Component, effect, inject, input, output, signal } from '@angular/core';
import type { Property, PropertyWithPhotos, UpdatePropertyInput } from '@re-property-crm/shared';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';
import {
  daysUntil,
  formatNumericInput,
  monthlyEquivalent,
  parseNumericInput,
} from './property-format';

interface CostsDraft {
  annualPropertyTax: string;
  insuranceCarrier: string;
  annualInsurancePremium: string;
  insuranceRenewalDate: string;
  hoaName: string;
  monthlyHoaDues: string;
  hoaContact: string;
}

@Component({
  selector: 'app-property-costs-tab',
  templateUrl: './property-costs-tab.html',
})
export class PropertyCostsTab {
  private readonly http = inject(HttpClient);

  readonly property = input.required<PropertyWithPhotos>();
  readonly saved = output<Property>();
  readonly dirtyChange = output<boolean>();

  protected readonly draft = signal<CostsDraft>(this.emptyDraft());
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly savedMessage = signal(false);
  private loadedId: string | null = null;

  constructor() {
    effect(() => {
      const property = this.property();
      if (this.loadedId !== property.id || !this.isDirty()) {
        this.loadedId = property.id;
        this.draft.set(this.fromProperty(property));
        this.dirtyChange.emit(false);
      }
    });
  }

  isDirty(): boolean {
    return JSON.stringify(this.draft()) !== JSON.stringify(this.fromProperty(this.property()));
  }

  reset(): void {
    this.draft.set(this.fromProperty(this.property()));
    this.error.set(null);
    this.savedMessage.set(false);
    this.dirtyChange.emit(false);
  }

  async save(): Promise<boolean> {
    this.busy.set(true);
    this.error.set(null);
    this.savedMessage.set(false);
    const draft = this.draft();
    const body: UpdatePropertyInput = {
      annualPropertyTax: parseNumericInput(draft.annualPropertyTax),
      insuranceCarrier: draft.insuranceCarrier,
      annualInsurancePremium: parseNumericInput(draft.annualInsurancePremium),
      insuranceRenewalDate: draft.insuranceRenewalDate || null,
      hoaName: draft.hoaName,
      monthlyHoaDues: parseNumericInput(draft.monthlyHoaDues),
      hoaContact: draft.hoaContact,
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
      this.dirtyChange.emit(false);
      return true;
    } catch {
      this.error.set('Could not save this property. Check the fields and try again.');
      return false;
    } finally {
      this.busy.set(false);
    }
  }

  protected update<K extends keyof CostsDraft>(key: K, value: CostsDraft[K]): void {
    this.draft.update((current) => ({ ...current, [key]: value }));
    this.savedMessage.set(false);
    this.dirtyChange.emit(this.isDirty());
  }

  protected taxHint(): string | null {
    const monthly = monthlyEquivalent(parseNumericInput(this.draft().annualPropertyTax));
    return monthly ? `≈ ${monthly}/mo` : null;
  }

  protected insuranceHint(): string | null {
    const monthly = monthlyEquivalent(parseNumericInput(this.draft().annualInsurancePremium));
    return monthly ? `≈ ${monthly}/mo` : null;
  }

  protected renewalBadge(): { label: string; className: string } | null {
    const days = daysUntil(this.draft().insuranceRenewalDate || null);
    if (days == null) {
      return null;
    }
    if (days < 0) {
      return { label: 'Renewal passed', className: 'badge badge--danger' };
    }
    if (days <= 30) {
      return { label: `Renews in ${days} days`, className: 'badge badge--warning' };
    }
    return null;
  }

  private fromProperty(property: Property): CostsDraft {
    return {
      annualPropertyTax: formatNumericInput(property.annualPropertyTax, 0),
      insuranceCarrier: property.insuranceCarrier ?? '',
      annualInsurancePremium: formatNumericInput(property.annualInsurancePremium, 0),
      insuranceRenewalDate: property.insuranceRenewalDate ?? '',
      hoaName: property.hoaName ?? '',
      monthlyHoaDues: formatNumericInput(property.monthlyHoaDues, 0),
      hoaContact: property.hoaContact ?? '',
    };
  }

  private emptyDraft(): CostsDraft {
    return {
      annualPropertyTax: '',
      insuranceCarrier: '',
      annualInsurancePremium: '',
      insuranceRenewalDate: '',
      hoaName: '',
      monthlyHoaDues: '',
      hoaContact: '',
    };
  }
}
