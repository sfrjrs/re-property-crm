import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from './auth.service';
import { supabase } from './supabase.client';

export const authGuard: CanActivateFn = async () => {
  const auth = inject(AuthService);
  const router = inject(Router);

  if (!auth.isConfigured) {
    return router.createUrlTree(['/login']);
  }

  await auth.whenReady();

  if (auth.isSignedIn()) {
    return true;
  }

  const session = (await supabase?.auth.getSession())?.data.session;
  return session ? true : router.createUrlTree(['/login']);
};
