import { Routes } from '@angular/router';

import { adminGuard, authGuard, guestGuard } from './core/guards/auth.guard';
import { LoginPageComponent } from './features/auth/login-page.component';
import { AppShellComponent } from './shared/layout/app-shell.component';

export const routes: Routes = [
  {
    path: 'login',
    component: LoginPageComponent,
    canActivate: [guestGuard],
  },
  {
    path: '',
    component: AppShellComponent,
    canActivate: [authGuard],
    children: [
      {
        path: '',
        pathMatch: 'full',
        redirectTo: 'dashboard',
      },
      {
        path: 'dashboard',
        loadComponent: () =>
          import('./features/dashboard/dashboard-page.component').then(
            (m) => m.DashboardPageComponent,
          ),
      },
      {
        path: 'expenses/new',
        loadComponent: () =>
          import('./features/expenses/new-expense-page.component').then(
            (m) => m.NewExpensePageComponent,
          ),
      },
      {
        path: 'outings/:id',
        loadComponent: () =>
          import('./features/expenses/outing-detail-page.component').then(
            (m) => m.OutingDetailPageComponent,
          ),
      },
      {
        path: 'debts/:id',
        loadComponent: () =>
          import('./features/debts/debt-detail-page.component').then(
            (m) => m.DebtDetailPageComponent,
          ),
      },
      {
        path: 'history',
        loadComponent: () =>
          import('./features/history/history-page.component').then(
            (m) => m.HistoryPageComponent,
          ),
      },
      {
        path: 'stats',
        loadComponent: () =>
          import('./features/stats/stats-page.component').then(
            (m) => m.StatsPageComponent,
          ),
      },
      {
        path: 'offsets',
        loadComponent: () =>
          import('./features/offsets/offsets-page.component').then(
            (m) => m.OffsetsPageComponent,
          ),
      },
      {
        path: 'calculator',
        loadComponent: () =>
          import('./features/calculator/calculator-page.component').then(
            (m) => m.CalculatorPageComponent,
          ),
      },
      {
        path: 'recurring',
        loadComponent: () =>
          import('./features/recurring/recurring-page.component').then(
            (m) => m.RecurringPageComponent,
          ),
      },
      {
        path: 'profile',
        loadComponent: () =>
          import('./features/profile/profile-page.component').then(
            (m) => m.ProfilePageComponent,
          ),
      },
      {
        path: 'admin/users',
        canActivate: [adminGuard],
        loadComponent: () =>
          import('./features/admin/admin-users-page.component').then(
            (m) => m.AdminUsersPageComponent,
          ),
      },
    ],
  },
  {
    path: '**',
    redirectTo: 'dashboard',
  },
];
