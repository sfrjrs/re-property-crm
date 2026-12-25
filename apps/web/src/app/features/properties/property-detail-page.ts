import { httpResource } from '@angular/common/http';
import {
  Component,
  computed,
  effect,
  HostListener,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import type { Property, PropertyWithPhotos } from '@re-property-crm/shared';
import { map } from 'rxjs';
import { environment } from '../../../environments/environment';
import { OrganizationService } from '../../core/organization.service';
import { PropertyCostsTab } from './property-costs-tab';
import { PropertyDetailsTab } from './property-details-tab';
import { PropertyFinancialsTab } from './property-financials-tab';
import {
  fullAddress,
  OCCUPANCY_LABELS,
  occupancyBadgeClass,
} from './property-format';
import { PropertyKpiStrip } from './property-kpi-strip';
import { PropertyLeasingTab } from './property-leasing-tab';
import { PropertyMaintenanceTab } from './property-maintenance-tab';
import {
  parsePropertyTab,
  PROPERTY_TABS,
  type PropertyTabId,
} from './property-tabs';

@Component({
  selector: 'app-property-detail-page',
  imports: [
    RouterLink,
    PropertyKpiStrip,
    PropertyDetailsTab,
    PropertyFinancialsTab,
    PropertyLeasingTab,
    PropertyCostsTab,
    PropertyMaintenanceTab,
  ],
  templateUrl: './property-detail-page.html',
  styleUrl: './property-detail-page.scss',
})
export class PropertyDetailPage {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly organizations = inject(OrganizationService);

  private readonly detailsTab = viewChild(PropertyDetailsTab);
  private readonly financialsTab = viewChild(PropertyFinancialsTab);
  private readonly leasingTab = viewChild(PropertyLeasingTab);
  private readonly costsTab = viewChild(PropertyCostsTab);
  private readonly maintenanceTab = viewChild(PropertyMaintenanceTab);

  protected readonly tabs = PROPERTY_TABS;
  protected readonly occupancyLabels = OCCUPANCY_LABELS;
  protected readonly occupancyBadgeClass = occupancyBadgeClass;
  protected readonly fullAddress = fullAddress;
  protected readonly dirty = signal(false);
  protected readonly pendingTab = signal<PropertyTabId | null>(null);
  protected readonly focusedTab = signal<PropertyTabId>('details');

  private readonly propertyId = toSignal(
    this.route.paramMap.pipe(map((params) => params.get('propertyId'))),
    { initialValue: null as string | null },
  );

  private readonly tabParam = toSignal(
    this.route.queryParamMap.pipe(map((params) => params.get('tab'))),
    { initialValue: null as string | null },
  );

  protected readonly activeTab = computed(() => parsePropertyTab(this.tabParam()));

  protected readonly detail = httpResource<PropertyWithPhotos>(() => {
    const id = this.propertyId();
    const organizationId = this.organizations.selectedOrganizationId();
    if (!id || !organizationId) {
      return undefined;
    }
    return `${environment.apiBaseUrl}/properties/${id}?org=${organizationId}`;
  });

  constructor() {
    effect(() => {
      this.focusedTab.set(this.activeTab());
    });
  }

  canLeave(): boolean {
    return !this.dirty();
  }

  @HostListener('window:beforeunload', ['$event'])
  protected onBeforeUnload(event: BeforeUnloadEvent): void {
    if (this.dirty()) {
      event.preventDefault();
    }
  }

  protected onDirtyChange(dirty: boolean): void {
    this.dirty.set(dirty);
  }

  protected onTabClick(tab: PropertyTabId): void {
    this.requestTab(tab);
  }

  protected onTabKeydown(event: KeyboardEvent, index: number): void {
    const last = this.tabs.length - 1;
    let next = index;
    if (event.key === 'ArrowRight') {
      next = index === last ? 0 : index + 1;
    } else if (event.key === 'ArrowLeft') {
      next = index === 0 ? last : index - 1;
    } else if (event.key === 'Home') {
      next = 0;
    } else if (event.key === 'End') {
      next = last;
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      this.requestTab(this.tabs[index]!.id);
      return;
    } else {
      return;
    }
    event.preventDefault();
    this.focusedTab.set(this.tabs[next]!.id);
    queueMicrotask(() => {
      document.getElementById(`tab-${this.tabs[next]!.id}`)?.focus();
    });
  }

  protected async saveAndContinue(): Promise<void> {
    const saved = await this.saveActiveTab();
    if (saved && this.pendingTab()) {
      this.activateTab(this.pendingTab()!);
      this.pendingTab.set(null);
    }
  }

  protected discardAndContinue(): void {
    this.resetActiveTab();
    if (this.pendingTab()) {
      this.activateTab(this.pendingTab()!);
      this.pendingTab.set(null);
    }
  }

  protected keepEditing(): void {
    this.pendingTab.set(null);
  }

  protected onSaved(_property: Property): void {
    this.detail.reload();
    this.dirty.set(false);
  }

  protected onPhotosRefreshed(_updated: PropertyWithPhotos): void {
    this.detail.reload();
  }

  protected reloadDetail(): void {
    this.detail.reload();
  }

  protected tabLabel(tab: PropertyTabId): string {
    return this.tabs.find((item) => item.id === tab)?.label ?? tab;
  }

  private requestTab(tab: PropertyTabId): void {
    if (tab === this.activeTab()) {
      return;
    }
    if (this.dirty()) {
      this.pendingTab.set(tab);
      return;
    }
    this.activateTab(tab);
  }

  private activateTab(tab: PropertyTabId): void {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: tab === 'details' ? { tab: null } : { tab },
      queryParamsHandling: 'merge',
    });
  }

  private async saveActiveTab(): Promise<boolean> {
    switch (this.activeTab()) {
      case 'details':
        return (await this.detailsTab()?.save()) ?? false;
      case 'financials':
        return (await this.financialsTab()?.save()) ?? false;
      case 'leasing':
        return (await this.leasingTab()?.save()) ?? false;
      case 'costs':
        return (await this.costsTab()?.save()) ?? false;
      case 'maintenance':
        return (await this.maintenanceTab()?.save()) ?? false;
    }
  }

  private resetActiveTab(): void {
    switch (this.activeTab()) {
      case 'details':
        this.detailsTab()?.reset();
        break;
      case 'financials':
        this.financialsTab()?.reset();
        break;
      case 'leasing':
        this.leasingTab()?.reset();
        break;
      case 'costs':
        this.costsTab()?.reset();
        break;
      case 'maintenance':
        this.maintenanceTab()?.reset();
        break;
    }
    this.dirty.set(false);
  }
}
