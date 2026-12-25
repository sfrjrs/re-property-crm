import { httpResource } from '@angular/common/http';
import {
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import type { Property } from '@re-property-crm/shared';
import { environment } from '../../../environments/environment';
import { OrganizationService } from '../../core/organization.service';
import {
  formatMoney,
  locationLine,
  OCCUPANCY_LABELS,
  occupancyBadgeClass,
  physicalSummary,
} from './property-format';

@Component({
  selector: 'app-properties-page',
  imports: [RouterLink],
  templateUrl: './properties-page.html',
  styleUrl: './properties-page.scss',
})
export class PropertiesPage {
  protected readonly organizations = inject(OrganizationService);

  private readonly searchInput =
    viewChild<ElementRef<HTMLInputElement>>('searchInput');

  protected readonly searchQuery = signal('');
  protected readonly skeletonRows = [1, 2, 3, 4, 5];
  protected readonly occupancyLabels = OCCUPANCY_LABELS;

  constructor() {
    effect(() => {
      this.organizations.selectedOrganizationId();
      this.searchQuery.set('');
    });
  }

  protected readonly properties = httpResource<Property[]>(() => {
    const organizationId = this.organizations.selectedOrganizationId();
    if (!organizationId) {
      return undefined;
    }
    return `${environment.apiBaseUrl}/properties?org=${organizationId}`;
  });

  protected readonly filteredProperties = computed(() => {
    const list = this.properties.hasValue() ? this.properties.value()! : [];
    const query = this.searchQuery().trim().toLowerCase();
    if (!query) {
      return list;
    }
    return list.filter((property) =>
      [
        property.name,
        property.addressLine1,
        property.city,
        property.region,
        property.postalCode,
      ].some((value) => value.toLowerCase().includes(query)),
    );
  });

  protected readonly countLabel = computed(() => {
    const total = this.properties.hasValue() ? this.properties.value()!.length : 0;
    const shown = this.filteredProperties().length;
    const noun = total === 1 ? 'property' : 'properties';
    if (this.searchQuery().trim() && shown !== total) {
      return `${shown} of ${total} ${noun}`;
    }
    return `${total} ${noun}`;
  });

  protected physicalSummary = physicalSummary;
  protected locationLine = locationLine;
  protected occupancyBadgeClass = occupancyBadgeClass;
  protected formatMoney = formatMoney;

  protected onSearch(event: Event): void {
    this.searchQuery.set((event.target as HTMLInputElement).value);
  }

  protected clearSearch(): void {
    this.searchQuery.set('');
    setTimeout(() => this.searchInput()?.nativeElement.focus(), 0);
  }
}
