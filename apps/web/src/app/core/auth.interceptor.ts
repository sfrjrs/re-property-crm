import { HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, throwError } from 'rxjs';
import { isMembershipForbidden } from './api-error';
import { AuthService } from './auth.service';
import { OrganizationService } from './organization.service';

export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const auth = inject(AuthService);
  const organizations = inject(OrganizationService);
  const token = auth.accessToken();
  const organizationId = organizations.selectedOrganizationId();

  const authorized = token
    ? req.clone({
        setHeaders: {
          Authorization: `Bearer ${token}`,
          ...(organizationId ? { 'X-Organization-Id': organizationId } : {}),
        },
      })
    : req;

  return next(authorized).pipe(
    catchError((error: unknown) => {
      if (isMembershipForbidden(error)) {
        organizations.reloadMe();
      }
      return throwError(() => error);
    }),
  );
};
