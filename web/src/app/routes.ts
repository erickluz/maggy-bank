import { Routes } from '@angular/router';
import { authenticated } from './core/auth';
import { customerAuthenticated } from './core/personal';

export const routes: Routes = [
  { path: 'login', loadComponent: () => import('./features/login').then(m => m.LoginPage) },
  { path: 'cliente/login', loadComponent: () => import('./features/personal/login').then(m => m.CustomerLogin) },
  {
    path: 'cliente', canActivate: [customerAuthenticated], canActivateChild: [customerAuthenticated],
    loadComponent: () => import('./features/personal/layout').then(m => m.CustomerLayout),
    children: [
      { path: 'conta', loadComponent: () => import('./features/personal/account').then(m => m.CustomerAccount) },
      { path: 'extrato', loadComponent: () => import('./features/personal/statement').then(m => m.CustomerStatement) },
      { path: 'transferir', loadComponent: () => import('./features/personal/transfer').then(m => m.CustomerTransfer) },
      { path: 'configuracoes', loadComponent: () => import('./features/personal/settings').then(m => m.CustomerSettings) },
      { path: 'comprovantes/:requestId', loadComponent: () => import('./features/personal/receipt').then(m => m.CustomerReceipt) },
      { path: '', pathMatch: 'full', redirectTo: 'conta' },
    ],
  },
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
