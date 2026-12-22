import { Routes } from '@angular/router';
import { authGuard } from './core/auth.guard';

export const routes: Routes = [
  {
    path: 'login',
    loadComponent: () =>
      import('./features/login/login-page').then((m) => m.LoginPage),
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
          import('./features/properties/property-form-page').then(
            (m) => m.PropertyFormPage,
          ),
      },
    ],
  },
  { path: '**', redirectTo: '' },
];