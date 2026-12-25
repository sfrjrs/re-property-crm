import { HttpClient } from '@angular/common/http';
import {
  Component,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import type {
  ConditionRating,
  MaintenanceCategory,
  MaintenanceRecord,
  MaintenanceStatus,
  Property,
  PropertyAppliance,
  PropertyWithPhotos,
  UpdatePropertyInput,
  UpsertMaintenanceRecordInput,
} from '@re-property-crm/shared';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';
import {
  CONDITION_LABELS,
  daysUntil,
  formatDisplayDate,
  formatMoney,
  utcToday,
} from './property-format';
import { numericFieldError, readOptionalNumeric } from './property-numeric';

interface ConditionDraft {
  conditionRating: ConditionRating | '';
  roofInstallYear: string;
  hvacInstallYear: string;
  lastInspectionDate: string;
}

const CATEGORY_LABELS: Record<MaintenanceCategory, string> = {
  general: 'General',
  plumbing: 'Plumbing',
  electrical: 'Electrical',
  hvac: 'HVAC',
  roofing: 'Roofing',
  appliance: 'Appliance',
  exterior: 'Exterior',
  inspection: 'Inspection',
  other: 'Other',
};

const STATUS_LABELS: Record<MaintenanceStatus, string> = {
  scheduled: 'Scheduled',
  in_progress: 'In progress',
  completed: 'Completed',
};

@Component({
  selector: 'app-property-maintenance-tab',
  templateUrl: './property-maintenance-tab.html',
})
export class PropertyMaintenanceTab {
  private readonly http = inject(HttpClient);

  readonly property = input.required<PropertyWithPhotos>();
  readonly saved = output<Property>();
  readonly detailRefresh = output<void>();
  readonly dirtyChange = output<boolean>();

  protected readonly conditionLabels = CONDITION_LABELS;
  protected readonly conditionOptions = Object.keys(CONDITION_LABELS) as ConditionRating[];
  protected readonly categoryLabels = CATEGORY_LABELS;
  protected readonly categoryOptions = Object.keys(CATEGORY_LABELS) as MaintenanceCategory[];
  protected readonly statusLabels = STATUS_LABELS;
  protected readonly statusOptions = Object.keys(STATUS_LABELS) as MaintenanceStatus[];
  protected readonly draft = signal<ConditionDraft>(this.emptyDraft());
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly savedMessage = signal(false);
  protected readonly fieldErrors = signal<Record<string, string>>({});
  protected readonly addingAppliance = signal(false);
  protected readonly applianceName = signal('');
  protected readonly applianceExpiry = signal('');
  protected readonly addingMaintenance = signal(false);
  protected readonly maintenanceDraft = signal<UpsertMaintenanceRecordInput>({
    occurredOn: utcToday(),
    summary: '',
    category: 'general',
    status: 'completed',
    vendorName: '',
    cost: null,
    notes: '',
  });
  protected readonly listStatus = signal<string | null>(null);
  protected readonly undoAppliance = signal<PropertyAppliance | null>(null);
  protected readonly undoMaintenance = signal<MaintenanceRecord | null>(null);
  protected readonly formatDisplayDate = formatDisplayDate;
  protected readonly formatMoney = formatMoney;
  private loadedId: string | null = null;
  private undoTimer: ReturnType<typeof setTimeout> | null = null;

  protected readonly maintenanceTotals = computed(() => {
    const records = this.property().maintenanceRecords;
    const year = utcToday().slice(0, 4);
    const total = records.reduce((sum, row) => sum + (row.cost ?? 0), 0);
    const thisYear = records
      .filter((row) => row.occurredOn.startsWith(year))
      .reduce((sum, row) => sum + (row.cost ?? 0), 0);
    return { total, thisYear, hasThisYear: records.some((row) => row.occurredOn.startsWith(year)) };
  });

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
      conditionRating: draft.conditionRating || null,
      roofInstallYear: readOptionalNumeric(draft.roofInstallYear),
      hvacInstallYear: readOptionalNumeric(draft.hvacInstallYear),
      lastInspectionDate: draft.lastInspectionDate || null,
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

  protected update<K extends keyof ConditionDraft>(key: K, value: ConditionDraft[K]): void {
    this.draft.update((current) => ({ ...current, [key]: value }));
    this.savedMessage.set(false);
    this.dirtyChange.emit(this.isDirty());
  }

  protected warrantyStatus(appliance: PropertyAppliance): { label: string; className: string } | null {
    const days = daysUntil(appliance.warrantyExpiresOn);
    if (days == null) {
      return null;
    }
    if (days < 0) {
      return { label: 'Expired', className: 'badge badge--danger' };
    }
    if (days <= 60) {
      return { label: `Expires in ${days} days`, className: 'badge badge--warning' };
    }
    return { label: 'Under warranty', className: 'badge badge--success' };
  }

  protected async addAppliance(): Promise<void> {
    const name = this.applianceName().trim();
    if (!name) {
      return;
    }
    const appliances = [
      ...this.property().appliances,
      {
        id: crypto.randomUUID(),
        name,
        warrantyExpiresOn: this.applianceExpiry() || null,
      },
    ];
    await this.patchAppliances(appliances);
    this.applianceName.set('');
    this.applianceExpiry.set('');
    this.addingAppliance.set(true);
    queueMicrotask(() => document.getElementById('appliance-name')?.focus());
  }

  protected async removeAppliance(appliance: PropertyAppliance): Promise<void> {
    await this.patchAppliances(
      this.property().appliances.filter((item) => item.id !== appliance.id),
    );
    this.undoAppliance.set(appliance);
    this.listStatus.set('Appliance removed');
    this.scheduleUndoClear();
  }

  protected async undoRemoveAppliance(): Promise<void> {
    const appliance = this.undoAppliance();
    if (!appliance) {
      return;
    }
    await this.patchAppliances([...this.property().appliances, appliance]);
    this.undoAppliance.set(null);
    this.listStatus.set(null);
  }

  protected async addMaintenance(): Promise<void> {
    const draft = this.maintenanceDraft();
    if (!draft.summary.trim() || !draft.occurredOn) {
      return;
    }
    const costValue =
      typeof draft.cost === 'string' ? draft.cost : draft.cost?.toString() ?? '';
    const costError = numericFieldError(costValue, 'Cost');
    if (costError) {
      this.fieldErrors.set({ cost: costError });
      return;
    }
    await firstValueFrom(
      this.http.post<MaintenanceRecord>(
        `${environment.apiBaseUrl}/properties/${this.property().id}/maintenance`,
        {
          ...draft,
          cost: readOptionalNumeric(costValue),
        },
      ),
    );
    this.addingMaintenance.set(false);
    this.maintenanceDraft.set({
      occurredOn: utcToday(),
      summary: '',
      category: 'general',
      status: 'completed',
      vendorName: '',
      cost: null,
      notes: '',
    });
    this.detailRefresh.emit();
  }

  protected async removeMaintenance(record: MaintenanceRecord): Promise<void> {
    await firstValueFrom(
      this.http.delete(
        `${environment.apiBaseUrl}/properties/${this.property().id}/maintenance/${record.id}`,
      ),
    );
    this.undoMaintenance.set(record);
    this.listStatus.set('Maintenance record removed');
    this.scheduleUndoClear();
    this.detailRefresh.emit();
  }

  protected async undoRemoveMaintenance(): Promise<void> {
    const record = this.undoMaintenance();
    if (!record) {
      return;
    }
    await firstValueFrom(
      this.http.post(
        `${environment.apiBaseUrl}/properties/${this.property().id}/maintenance`,
        {
          occurredOn: record.occurredOn,
          category: record.category,
          summary: record.summary,
          vendorName: record.vendorName,
          cost: record.cost,
          status: record.status,
          notes: record.notes,
        },
      ),
    );
    this.undoMaintenance.set(null);
    this.listStatus.set(null);
    this.detailRefresh.emit();
  }

  protected updateMaintenance<K extends keyof UpsertMaintenanceRecordInput>(
    key: K,
    value: UpsertMaintenanceRecordInput[K],
  ): void {
    this.maintenanceDraft.update((current) => ({ ...current, [key]: value }));
  }

  private async patchAppliances(appliances: PropertyAppliance[]): Promise<void> {
    await firstValueFrom(
      this.http.patch(`${environment.apiBaseUrl}/properties/${this.property().id}`, {
        appliances,
      }),
    );
    this.detailRefresh.emit();
  }

  private scheduleUndoClear(): void {
    if (this.undoTimer) {
      clearTimeout(this.undoTimer);
    }
    this.undoTimer = setTimeout(() => {
      this.undoAppliance.set(null);
      this.undoMaintenance.set(null);
      this.listStatus.set(null);
    }, 6000);
  }

  private validate(): Record<string, string> {
    const draft = this.draft();
    const errors: Record<string, string> = {};
    const roofError = numericFieldError(draft.roofInstallYear, 'Roof install year', {
      integer: true,
    });
    const hvacError = numericFieldError(draft.hvacInstallYear, 'HVAC install year', {
      integer: true,
    });
    if (roofError) errors['roofInstallYear'] = roofError;
    if (hvacError) errors['hvacInstallYear'] = hvacError;
    return errors;
  }

  private fromProperty(property: Property): ConditionDraft {
    return {
      conditionRating: property.conditionRating ?? '',
      roofInstallYear: property.roofInstallYear?.toString() ?? '',
      hvacInstallYear: property.hvacInstallYear?.toString() ?? '',
      lastInspectionDate: property.lastInspectionDate ?? '',
    };
  }

  private emptyDraft(): ConditionDraft {
    return {
      conditionRating: '',
      roofInstallYear: '',
      hvacInstallYear: '',
      lastInspectionDate: '',
    };
  }
}
