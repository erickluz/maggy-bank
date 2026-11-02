import { Routes } from '@angular/router';
import { authenticated } from './core/auth';

export const routes: Routes = [
  { path: 'login', loadComponent: () => import('./features/login').then(m => m.LoginPage) },
  {
    path: 'gerenciamento', canActivate: [authenticated], canActivateChild: [authenticated],
    loadComponent: () => import('./core/layout').then(m => m.ManagementLayout),
    children: [
      { path: 'clientes', loadComponent: () => import('./features/customers/list').then(m => m.CustomerList) },
      { path: 'clientes/novo', loadComponent: () => import('./features/customers/create').then(m => m.CreateCustomer) },
      { path: 'clientes/:id', loadComponent: () => import('./features/customers/detail').then(m => m.CustomerDetail) },
      { path: 'transacoes', loadComponent: () => import('./features/transactions/list').then(m => m.TransactionList) },
      { path: 'transacoes/:id', loadComponent: () => import('./features/transactions/detail').then(m => m.TransactionDetail) },
      { path: '', pathMatch: 'full', redirectTo: 'clientes' },
    ],
  },
  { path: '', pathMatch: 'full', redirectTo: 'gerenciamento/clientes' },
  { path: '**', redirectTo: 'gerenciamento/clientes' },
];
