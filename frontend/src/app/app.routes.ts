import { Routes } from '@angular/router';
import { authGuard } from './core/guards/auth.guard';
import { MainLayout } from './layout/main-layout';

export const routes: Routes = [
  {
    path: 'login',
    loadComponent: () => import('./features/auth/login').then((m) => m.Login),
  },
  {
    path: '',
    component: MainLayout,
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'dashboard' },
      {
        path: 'dashboard',
        loadComponent: () => import('./features/dashboard/dashboard').then((m) => m.Dashboard),
      },
      {
        path: 'transactions',
        loadComponent: () =>
          import('./features/transactions/transaction-list').then((m) => m.TransactionList),
      },
      {
        path: 'add',
        loadComponent: () =>
          import('./features/transactions/add-transaction').then((m) => m.AddTransaction),
      },
      {
        path: 'debts',
        canActivate: [authGuard],
        loadComponent: () => import('./features/debts/debts').then((m) => m.Debts),
      },
      {
        path: 'debts/new',
        canActivate: [authGuard],
        loadComponent: () => import('./features/debts/debt-form').then((m) => m.DebtForm),
      },
      {
        path: 'debts/:id/edit',
        canActivate: [authGuard],
        loadComponent: () => import('./features/debts/debt-form').then((m) => m.DebtForm),
      },
      {
        path: 'settings',
        loadComponent: () => import('./features/settings/settings').then((m) => m.Settings),
      },
    ],
  },
  { path: '**', redirectTo: 'dashboard' },
];
