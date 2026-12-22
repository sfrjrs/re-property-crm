import { HttpClient } from '@angular/common/http';
import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import type { MeResponse } from '@re-property-crm/shared';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../environments/environment';
import { AuthService } from './auth.service';

export const adminGuard: CanActivateFn = async () => {
  const auth = inject(AuthService);
  const router = inject(Router);
  const http = inject(HttpClient);

  await auth.whenReady();
  if (!auth.isSignedIn()) {
    return router.createUrlTree(['/login']);
  }

  try {
    const me = await firstValueFrom(
      http.get<MeResponse>(`${environment.apiBaseUrl}/me`),
    );
    return me.isPlatformAdmin ? true : router.createUrlTree(['/properties']);
  } catch {
    return router.createUrlTree(['/properties']);
  }
};
