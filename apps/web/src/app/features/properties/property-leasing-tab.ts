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
  OccupancyStatus,
  Property,
  PropertyWithPhotos,
  Resident,
  UpdatePropertyInput,
  UpsertResidentInput,
} from '@re-property-crm/shared';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';
import {
  formatNumericInput,
  OCCUPANCY_LABELS,
  residentInitials,
} from './property-format';
import { numericFieldError, readOptionalNumeric } from './property-numeric';

interface LeasingDraft {
  occupancyStatus: OccupancyStatus | '';
  leaseStartDate: string;
  leaseEndDate: string;
  securityDeposit: string;
  monthlyRent: string;
}

@Component({
  selector: 'app-property-leasing-tab',
  templateUrl: './property-leasing-tab.html',
  styleUrl: './property-leasing-tab.scss',
})
export class PropertyLeasingTab {
  private readonly http = inject(HttpClient);

  readonly property = input.required<PropertyWithPhotos>();
  readonly saved = output<Property>();
  readonly detailRefresh = output<void>();
  readonly dirtyChange = output<boolean>();

  protected readonly occupancyLabels = OCCUPANCY_LABELS;
  protected readonly occupancyOptions = Object.keys(OCCUPANCY_LABELS) as OccupancyStatus[];
  protected readonly draft = signal<LeasingDraft>(this.emptyDraft());
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly savedMessage = signal(false);
  protected readonly fieldErrors = signal<Record<string, string>>({});
  protected readonly residentQuery = signal('');
  protected readonly residentMatches = signal<Resident[]>([]);
  protected readonly selectedResident = signal<Resident | null>(null);
  protected readonly changingResident = signal(false);
  protected readonly creatingResident = signal(false);
  protected readonly newResident = signal<UpsertResidentInput>({
    fullName: '',
    email: '',
    phone: '',
  });
  protected readonly residentStatus = signal<string | null>(null);
  protected readonly residentError = signal<string | null>(null);
  protected readonly undoResident = signal<Resident | null>(null);
  protected readonly residentInitials = residentInitials;
  private loadedId: string | null = null;
  private searchTimer: ReturnType<typeof setTimeout> | null = null;
  private undoTimer: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    effect(() => {
      const property = this.property();
      untracked(() => {
        if (this.loadedId !== property.id || !this.isDirty()) {
          this.loadedId = property.id;
          this.draft.set(this.fromProperty(property));
          this.dirtyChange.emit(false);
        }
      });
    });
  }

  isDirty(): boolean {
    return JSON.stringify(this.draft()) !== JSON.stringify(this.fromProperty(this.property()));
  }

  reset(): void {
    this.draft.set(this.fromProperty(this.property()));
    this.error.set(null);
    this.savedMessage.set(false);
    this.fieldErrors.set({});
    this.dirtyChange.emit(false);
  }

  async save(): Promise<boolean> {
    const errors: Record<string, string> = {};
    const draft = this.draft();
    if (draft.leaseStartDate && draft.leaseEndDate && draft.leaseEndDate < draft.leaseStartDate) {
      errors['leaseEndDate'] = 'Lease end date must be on or after the start date';
    }
    const depositError = numericFieldError(draft.securityDeposit, 'Security deposit');
    const rentError = numericFieldError(draft.monthlyRent, 'Monthly rent');
    if (depositError) errors['securityDeposit'] = depositError;
    if (rentError) errors['monthlyRent'] = rentError;
    this.fieldErrors.set(errors);
    if (Object.keys(errors).length > 0) {
      return false;
    }

    this.busy.set(true);
    this.error.set(null);
    this.savedMessage.set(false);
    const body: UpdatePropertyInput = {
      occupancyStatus: draft.occupancyStatus || null,
      leaseStartDate: draft.leaseStartDate || null,
      leaseEndDate: draft.leaseEndDate || null,
      securityDeposit: readOptionalNumeric(draft.securityDeposit),
      monthlyRent: readOptionalNumeric(draft.monthlyRent),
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

  protected update<K extends keyof LeasingDraft>(key: K, value: LeasingDraft[K]): void {
    this.draft.update((current) => ({ ...current, [key]: value }));
    this.savedMessage.set(false);
    this.dirtyChange.emit(this.isDirty());
  }

  protected onResidentSearch(event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    this.residentQuery.set(value);
    this.selectedResident.set(null);
    if (this.searchTimer) {
      clearTimeout(this.searchTimer);
    }
    this.searchTimer = setTimeout(() => {
      void this.searchResidents(value);
    }, 200);
  }

  protected chooseResident(resident: Resident): void {
    this.selectedResident.set(resident);
    this.residentQuery.set(resident.fullName);
    this.residentMatches.set([]);
  }

  protected async linkResident(): Promise<void> {
    const resident = this.selectedResident();
    if (!resident) {
      return;
    }
    await this.patchResident(resident.id);
    this.changingResident.set(false);
    this.residentStatus.set('Resident linked');
  }

  protected async unlinkResident(): Promise<void> {
    const current = this.property().currentResident;
    await this.patchResident(null);
    this.undoResident.set(current);
    this.residentStatus.set('Resident unlinked');
    if (this.undoTimer) {
      clearTimeout(this.undoTimer);
    }
    this.undoTimer = setTimeout(() => {
      this.undoResident.set(null);
      this.residentStatus.set(null);
    }, 6000);
  }

  protected async undoUnlink(): Promise<void> {
    const resident = this.undoResident();
    if (!resident) {
      return;
    }
    await this.patchResident(resident.id);
    this.undoResident.set(null);
    this.residentStatus.set('Resident linked');
  }

  protected async createAndLink(): Promise<void> {
    const input = this.newResident();
    this.residentError.set(null);
    if (!input.fullName.trim()) {
      this.residentError.set('Full name is required to create a resident.');
      return;
    }
    try {
      const created = await firstValueFrom(
        this.http.post<Resident>(`${environment.apiBaseUrl}/residents`, {
          fullName: input.fullName,
          email: input.email,
          phone: input.phone,
        }),
      );
      await this.patchResident(created.id);
      this.creatingResident.set(false);
      this.changingResident.set(false);
      this.newResident.set({ fullName: '', email: '', phone: '' });
      this.residentStatus.set('Resident linked');
    } catch {
      this.residentError.set(
        'Could not create and link this resident. Check the fields and try again.',
      );
    }
  }

  protected startCreate(): void {
    this.creatingResident.set(true);
  }

  protected cancelCreate(): void {
    this.creatingResident.set(false);
    this.newResident.set({ fullName: '', email: '', phone: '' });
  }

  protected updateNewResident<K extends keyof UpsertResidentInput>(
    key: K,
    value: string,
  ): void {
    this.newResident.update((current) => ({ ...current, [key]: value }));
  }

  private async patchResident(currentResidentId: string | null): Promise<void> {
    await firstValueFrom(
      this.http.patch<Property>(
        `${environment.apiBaseUrl}/properties/${this.property().id}`,
        { currentResidentId },
      ),
    );
    this.detailRefresh.emit();
  }

  private async searchResidents(query: string): Promise<void> {
    const results = await firstValueFrom(
      this.http.get<Resident[]>(`${environment.apiBaseUrl}/residents`, {
        params: query.trim() ? { q: query.trim() } : {},
      }),
    );
    this.residentMatches.set(results);
  }

  private fromProperty(property: Property): LeasingDraft {
    return {
      occupancyStatus: property.occupancyStatus ?? '',
      leaseStartDate: property.leaseStartDate ?? '',
      leaseEndDate: property.leaseEndDate ?? '',
      securityDeposit: formatNumericInput(property.securityDeposit, 0),
      monthlyRent: formatNumericInput(property.monthlyRent, 0),
    };
  }

  private emptyDraft(): LeasingDraft {
    return {
      occupancyStatus: '',
      leaseStartDate: '',
      leaseEndDate: '',
      securityDeposit: '',
      monthlyRent: '',
    };
  }
}
