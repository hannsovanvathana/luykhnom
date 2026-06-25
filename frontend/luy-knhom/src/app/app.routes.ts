import { Routes } from '@angular/router';
import { authGuard } from './core/auth.guard';

export const routes: Routes = [
  {
    path: 'login',
    loadComponent: () => import('./features/login/login').then((m) => m.LoginComponent),
  },
  {
    path: '',
    loadComponent: () => import('./features/shell/shell').then((m) => m.ShellComponent),
    canActivate: [authGuard],
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'home' },
      { path: 'home', loadComponent: () => import('./features/home/home').then((m) => m.HomeComponent) },
      { path: 'add', loadComponent: () => import('./features/add-transaction/add-transaction').then((m) => m.AddTransactionComponent) },
      { path: 'debts', loadComponent: () => import('./features/debts/debts').then((m) => m.DebtsComponent) },
      { path: 'debts/:id', loadComponent: () => import('./features/debt-detail/debt-detail').then((m) => m.DebtDetailComponent) },
      { path: 'settings', loadComponent: () => import('./features/settings/settings').then((m) => m.SettingsComponent) },
    ],
  },
  { path: '**', redirectTo: '' },
];
