import { inject, Injectable, signal } from '@angular/core';
import { HttpClient, HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { CanActivateFn, Router } from '@angular/router';
import { catchError, tap, throwError } from 'rxjs';
import { API_URLS, Principal } from './api';

@Injectable({ providedIn: 'root' })
export class Auth {
  private readonly http = inject(HttpClient);
  private readonly urls = inject(API_URLS);
  private authorization = '';
  readonly user = signal<Principal | null>(null);

  login(username: string, password: string) {
    const bytes = new TextEncoder().encode(`${username}:${password}`);
    const authorization = `Basic ${btoa(Array.from(bytes, byte => String.fromCharCode(byte)).join(''))}`;
    return this.http.get<Principal>(`${this.urls.users}/me`, { headers: { Authorization: authorization } }).pipe(
      tap(user => { this.authorization = authorization; this.user.set(user); }),
    );
  }
  header() { return this.authorization; }
  has(permission: string) { return this.user()?.permissions.includes(permission) ?? false; }
  logout() { this.authorization = ''; this.user.set(null); }
}

export const authenticated: CanActivateFn = () => {
  const auth = inject(Auth);
  return auth.user() ? true : inject(Router).createUrlTree(['/login']);
};

export const administrativeHttp: HttpInterceptorFn = (request, next) => {
  const auth = inject(Auth);
  const urls = inject(API_URLS);
  const router = inject(Router);
  // Only attach credentials to explicitly configured administrative destinations.
  const protectedRequest = [urls.customers, urls.finance].some(base => request.url === base || request.url.startsWith(`${base}/`));
  const header = auth.header();
  const authenticatedRequest = protectedRequest && header
    ? request.clone({ setHeaders: { Authorization: header } }) : request;
  return next(authenticatedRequest).pipe(catchError((error: unknown) => {
    if (protectedRequest && error instanceof HttpErrorResponse && error.status === 401 && auth.header() === header) {
      auth.logout();
      void router.navigate(['/login']);
    }
    return throwError(() => error);
  }));
};
