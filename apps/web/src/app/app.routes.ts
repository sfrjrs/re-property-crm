import { Routes } from '@angular/router';
import { adminGuard } from './core/admin.guard';
import { authGuard } from './core/auth.guard';
import { propertyDetailDeactivateGuard } from './features/properties/property-detail.guard';

export const routes: Routes = [
  {
    path: 'login',
    loadComponent: () =>
      import('./features/login/login-page').then((m) => m.LoginPage),
  },
  {
    path: 'forgot-password',
    loadComponent: () =>
      import('./features/forgot-password/forgot-password-page').then(
        (m) => m.ForgotPasswordPage,
      ),
  },
  {
    path: 'reset-password',
    loadComponent: () =>
      import('./features/reset-password/reset-password-page').then(
        (m) => m.ResetPasswordPage,
      ),
  },
  {
    path: 'auth/callback',
    loadComponent: () =>
      import('./features/auth-callback/auth-callback-page').then(
        (m) => m.AuthCallbackPage,
      ),
  },
  {
    path: 'invite/:token',
    loadComponent: () =>
      import('./features/invite/invite-page').then((m) => m.InvitePage),
  },
  {
    path: 'confirm-email/:token',
    loadComponent: () =>
      import('./features/confirm-email/confirm-email-page').then(
        (m) => m.ConfirmEmailPage,
      ),
  },
  {
    path: '',
    loadComponent: () =>
      import('./features/shell/shell-page').then((m) => m.ShellPage),
    canActivate: [authGuard],
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'properties' },
      {
        path: 'properties',
        loadComponent: () =>
          import('./features/properties/properties-page').then(
            (m) => m.PropertiesPage,
          ),
      },
      {
        path: 'properties/new',
        loadComponent: () =>
          import('./features/properties/property-form-page').then(
            (m) => m.PropertyFormPage,
          ),
      },
      {
        path: 'properties/:propertyId',
        loadComponent: () =>
          import('./features/properties/property-detail-page').then(
            (m) => m.PropertyDetailPage,
          ),
        canDeactivate: [propertyDetailDeactivateGuard],
      },
      {
        path: 'admin',
        canActivate: [adminGuard],
        loadComponent: () =>
          import('./features/admin/admin-organizations-page').then(
            (m) => m.AdminOrganizationsPage,
          ),
      },
    ],
  },
  { path: '**', redirectTo: '' },
];
