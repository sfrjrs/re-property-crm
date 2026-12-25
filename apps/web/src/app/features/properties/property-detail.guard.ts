import { CanDeactivateFn } from '@angular/router';
import type { PropertyDetailPage } from './property-detail-page';

export const propertyDetailDeactivateGuard: CanDeactivateFn<PropertyDetailPage> = (
  component,
) => {
  if (component.canLeave()) {
    return true;
  }
  return window.confirm('You have unsaved changes. Leave this page?');
};
