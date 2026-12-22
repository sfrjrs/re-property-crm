import { httpResource } from '@angular/common/http';
import { Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { Property } from '@re-property-crm/shared';
import { environment } from '../../../environments/environment';
import { OrganizationService } from '../../core/organization.service';

@Component({
  selector: 'app-properties-page',
  imports: [RouterLink],
  templateUrl: './properties-page.html',
  styleUrl: './properties-page.scss',
})
export class PropertiesPage {
  private readonly organizations = inject(OrganizationService);

  protected readonly properties = httpResource<Property[]>(() => {
    const organizationId = this.organizations.selectedOrganizationId();
    if (!organizationId) {
      return undefined;
    }
    return `${environment.apiBaseUrl}/properties`;
  });
}