import { inject, Injectable, signal } from '@angular/core';
import { HttpClient, HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { CanActivateFn, Router } from '@angular/router';
import { catchError, tap, throwError } from 'rxjs';
import { Account, Entry, Receipt } from './api';

export interface Recipient { accountNumber: string; displayName: string; }
export interface TransferAttempt { requestId: string; destinationAccountNumber: string; amountCents: number; customerId: string; uncertain: boolean; }

@Injectable({ providedIn: 'root' })
export class CustomerAuth {
  private readonly http = inject(HttpClient);
  private authorization = '';
  readonly customerId = signal<string | null>(null);
  login(username: string, password: string) {
    const bytes = new TextEncoder().encode(`${username}:${password}`);
    const header = `Basic ${btoa(Array.from(bytes, byte => String.fromCharCode(byte)).join(''))}`;
    return this.http.post<{ customerId: string }>('/api/identity/login', { username, password }).pipe(
      tap(result => { this.authorization = header; this.customerId.set(result.customerId); }),
    );
  }
  header() { return this.authorization; }
  logout() { this.authorization = ''; this.customerId.set(null); }
}

export const customerAuthenticated: CanActivateFn = () => inject(CustomerAuth).customerId()
  ? true : inject(Router).createUrlTree(['/cliente/login']);

export const personalHttp: HttpInterceptorFn = (request, next) => {
  const auth = inject(CustomerAuth);
  const router = inject(Router);
  const protectedRequest = request.url === '/api/finance' || request.url.startsWith('/api/finance/');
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
  transfer(attempt: TransferAttempt) {
    return this.http.post<Receipt>('/api/finance/transfers', {
      requestId: attempt.requestId, destinationAccountNumber: attempt.destinationAccountNumber, amountCents: attempt.amountCents,
    });
  }
  receipt(id: string) { return this.http.get<Receipt>(`/api/finance/transfers/${encodeURIComponent(id)}`); }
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
