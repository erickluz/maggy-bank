import { inject, Injectable, signal } from '@angular/core';
import { HttpClient, HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { CanActivateFn, Router } from '@angular/router';
import { catchError, tap, throwError } from 'rxjs';
import { Account, Entry, Receipt } from './api';

export interface Recipient { accountNumber: string; displayName: string; }
export interface Profile { customerId: string; displayName: string; username: string; passwordChangeRequired: boolean; }
export interface TransferAttempt { requestId: string; destinationAccountNumber: string; amountCents: number; customerId: string; uncertain: boolean; }

@Injectable({ providedIn: 'root' })
export class CustomerAuth {
  private readonly http = inject(HttpClient);
  private authorization = '';
  private username = '';
  readonly customerId = signal<string | null>(null);
  readonly passwordChangeRequired = signal(false);
  login(username: string, password: string) {
    const bytes = new TextEncoder().encode(`${username}:${password}`);
    const header = `Basic ${btoa(Array.from(bytes, byte => String.fromCharCode(byte)).join(''))}`;
    return this.http.post<{ customerId: string; passwordChangeRequired: boolean }>('/api/identity/login', { username, password }).pipe(
      tap(result => { this.authorization = header; this.username = username; this.customerId.set(result.customerId); this.passwordChangeRequired.set(result.passwordChangeRequired); }),
    );
  }
  header() { return this.authorization; }
  passwordChanged(password: string) {
    const bytes = new TextEncoder().encode(`${this.username}:${password}`);
    this.authorization = `Basic ${btoa(Array.from(bytes, byte => String.fromCharCode(byte)).join(''))}`;
    this.passwordChangeRequired.set(false);
  }
  logout() { this.authorization = ''; this.username = ''; this.customerId.set(null); this.passwordChangeRequired.set(false); }
}

export const customerAuthenticated: CanActivateFn = (_route, state) => {
  const auth = inject(CustomerAuth); const router = inject(Router);
  if (!auth.customerId()) return router.createUrlTree(['/cliente/login']);
  if (auth.passwordChangeRequired() && !state.url.startsWith('/cliente/configuracoes')) return router.createUrlTree(['/cliente/configuracoes']);
  return true;
};

export const personalHttp: HttpInterceptorFn = (request, next) => {
  const auth = inject(CustomerAuth);
  const router = inject(Router);
  const protectedRequest = request.url === '/api/finance' || request.url.startsWith('/api/finance/') || request.url === '/api/identity/profile' || request.url.startsWith('/api/identity/profile/');
  const header = auth.header();
  const authenticatedRequest = protectedRequest && header ? request.clone({ setHeaders: { Authorization: header } }) : request;
  return next(authenticatedRequest).pipe(catchError((error: unknown) => {
    if (protectedRequest && header && error instanceof HttpErrorResponse && error.status === 401 && auth.header() === header) {
      auth.logout();
      void router.navigate(['/cliente/login']);
    }
    return throwError(() => error);
  }));
};

@Injectable({ providedIn: 'root' })
export class PersonalApi {
  private readonly http = inject(HttpClient);
  account() { return this.http.get<Account>('/api/finance/account'); }
  statement() { return this.http.get<Entry[]>('/api/finance/account/statement'); }
  recipient(number: string) { return this.http.get<Recipient>(`/api/finance/recipients/${encodeURIComponent(number)}`); }
  recipientByUsername(username: string) { return this.http.get<Recipient>('/api/finance/recipients', { params: { username } }); }
  transfer(attempt: TransferAttempt) {
    return this.http.post<Receipt>('/api/finance/transfers', {
      requestId: attempt.requestId, destinationAccountNumber: attempt.destinationAccountNumber, amountCents: attempt.amountCents,
    });
  }
  receipt(id: string) { return this.http.get<Receipt>(`/api/finance/transfers/${encodeURIComponent(id)}`); }
  profile() { return this.http.get<Profile>('/api/identity/profile'); }
  updateProfile(displayName: string) { return this.http.patch<Profile>('/api/identity/profile', { displayName }); }
  changePassword(newPassword: string) { return this.http.patch<Profile>('/api/identity/profile/password', { newPassword }); }
}

@Injectable({ providedIn: 'root' })
export class PendingTransfer {
  readonly attempt = signal<TransferAttempt | null>(null);
  constructor() {
    window.addEventListener('beforeunload', event => {
      if (this.attempt()) { event.preventDefault(); event.returnValue = ''; }
    });
  }
}
