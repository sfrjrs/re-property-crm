import { HttpClient } from '@angular/common/http';
import { Component, effect, inject, input, output, signal } from '@angular/core';
import type { Property, PropertyWithPhotos, UpdatePropertyInput } from '@re-property-crm/shared';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';
import { formatNumericInput, parseNumericInput } from './property-format';

interface FinancialsDraft {
  purchasePrice: string;
  purchaseDate: string;
  estimatedMarketValue: string;
  loanBalance: string;
  lenderName: string;
  loanInterestRate: string;
  loanMaturityDate: string;
  monthlyMortgagePayment: string;
  monthlyRent: string;
}

@Component({
  selector: 'app-property-financials-tab',
  templateUrl: './property-financials-tab.html',
})
export class PropertyFinancialsTab {
  private readonly http = inject(HttpClient);

  readonly property = input.required<PropertyWithPhotos>();
  readonly saved = output<Property>();
  readonly dirtyChange = output<boolean>();

  protected readonly draft = signal<FinancialsDraft>(this.emptyDraft());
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
      purchasePrice: parseNumericInput(draft.purchasePrice),
      purchaseDate: draft.purchaseDate || null,
      estimatedMarketValue: parseNumericInput(draft.estimatedMarketValue),
      loanBalance: parseNumericInput(draft.loanBalance),
      lenderName: draft.lenderName,
      loanInterestRate: parseNumericInput(draft.loanInterestRate),
      loanMaturityDate: draft.loanMaturityDate || null,
      monthlyMortgagePayment: parseNumericInput(draft.monthlyMortgagePayment),
      monthlyRent: parseNumericInput(draft.monthlyRent),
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

  protected update<K extends keyof FinancialsDraft>(key: K, value: FinancialsDraft[K]): void {
    this.draft.update((current) => ({ ...current, [key]: value }));
    this.savedMessage.set(false);
    this.dirtyChange.emit(this.isDirty());
  }

  private fromProperty(property: Property): FinancialsDraft {
    return {
      purchasePrice: formatNumericInput(property.purchasePrice, 0),
      purchaseDate: property.purchaseDate ?? '',
      estimatedMarketValue: formatNumericInput(property.estimatedMarketValue, 0),
      loanBalance: formatNumericInput(property.loanBalance, 0),
      lenderName: property.lenderName ?? '',
      loanInterestRate: property.loanInterestRate?.toString() ?? '',
      loanMaturityDate: property.loanMaturityDate ?? '',
      monthlyMortgagePayment: formatNumericInput(property.monthlyMortgagePayment, 0),
      monthlyRent: formatNumericInput(property.monthlyRent, 0),
    };
  }

  private emptyDraft(): FinancialsDraft {
    return {
      purchasePrice: '',
      purchaseDate: '',
      estimatedMarketValue: '',
      loanBalance: '',
      lenderName: '',
      loanInterestRate: '',
      loanMaturityDate: '',
      monthlyMortgagePayment: '',
      monthlyRent: '',
    };
  }
}
