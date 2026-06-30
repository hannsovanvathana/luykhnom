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
      { path: 'edit/:id', loadComponent: () => import('./features/add-transaction/add-transaction').then((m) => m.AddTransactionComponent) },
      { path: 'history', loadComponent: () => import('./features/history/history').then((m) => m.HistoryComponent) },
      { path: 'insights', loadComponent: () => import('./features/insights/insights').then((m) => m.InsightsComponent) },
      { path: 'report', loadComponent: () => import('./features/report/report').then((m) => m.ReportComponent) },
      { path: 'debts', loadComponent: () => import('./features/debts/debts').then((m) => m.DebtsComponent) },
      { path: 'debts/new', loadComponent: () => import('./features/debts/debt-new').then((m) => m.DebtNewComponent) },
      { path: 'debts/:id', loadComponent: () => import('./features/debt-detail/debt-detail').then((m) => m.DebtDetailComponent) },
      { path: 'goals', loadComponent: () => import('./features/goals/goals').then((m) => m.GoalsComponent) },
      { path: 'budgets', loadComponent: () => import('./features/budgets/budgets').then((m) => m.BudgetsComponent) },
      { path: 'tontine', loadComponent: () => import('./features/tontine/tontine').then((m) => m.TontineComponent) },
      { path: 'gifts', loadComponent: () => import('./features/gifts/gifts').then((m) => m.GiftsComponent) },
      { path: 'wallets', loadComponent: () => import('./features/wallets/wallets').then((m) => m.WalletsComponent) },
      { path: 'wallets/:id', loadComponent: () => import('./features/wallets/wallet-detail').then((m) => m.WalletDetailComponent) },
      { path: 'scan', loadComponent: () => import('./features/scan/scan').then((m) => m.ScanComponent) },
      { path: 'chat', loadComponent: () => import('./features/chat/chat').then((m) => m.ChatComponent) },
      { path: 'map', loadComponent: () => import('./features/map/map').then((m) => m.MapComponent) },
      { path: 'cashflow', loadComponent: () => import('./features/cashflow/cashflow').then((m) => m.CashflowComponent) },
      { path: 'settings', loadComponent: () => import('./features/settings/settings').then((m) => m.SettingsComponent) },
    ],
  },
  { path: '**', redirectTo: '' },
];
