import { inject, Injectable, InjectionToken } from '@angular/core';
import { HttpClient, HttpErrorResponse, HttpParams } from '@angular/common/http';

export const API_URLS = new InjectionToken('API_URLS', {
  providedIn: 'root',
  factory: () => ({ users: '/api/users', customers: '/api/admin/customers', finance: '/api/admin/finance' }),
});

export interface Principal { userId: string; username: string; displayName: string; group: string; permissions: string[]; }
export interface Customer { customerId: string; displayName: string; username: string; accountStatus: 'PENDING' | 'READY' | 'OPENING_FAILED'; }
export interface Created { customer: Customer; initialPassword: string | null; }
export interface Page<T> { items: T[]; total: number; page: number; size: number; }
export interface Account { accountId: string; customerId: string; accountNumber: string; displayName: string; balanceCents: number; currency: string; }
export interface Entry { operationId: string; type: string; amountCents: number; balanceAfterCents: number; occurredAt: string; description: string; }
export interface Receipt { transferId: string; requestId: string; sourceAccountNumber: string; sourceDisplayName: string; destinationAccountNumber: string; destinationDisplayName: string; amountCents: number; currency: string; completedAt: string; }

export function errorMessage(error: unknown): string {
  if (!(error instanceof HttpErrorResponse)) return 'Não foi possível concluir a operação.';
  if (error.status === 0) return 'Sem conexão. Verifique a rede antes de tentar novamente.';
  if (error.status === 401) return 'Credenciais inválidas ou acesso desativado. Entre novamente.';
  if (error.status === 403) return 'Você não tem permissão para esta operação.';
  if (error.status === 429) return 'Muitas tentativas de autenticação. Aguarde alguns minutos.';
  if (error.status === 502) return 'Não foi possível acessar o backend. Verifique se os serviços estão em execução.';
  if (error.status === 503) return 'Serviço indisponível. Tente novamente mais tarde.';
  if (error.status === 504) return 'O backend demorou para responder. Tente novamente em instantes.';
  if (error.status === 404) return 'Registro não encontrado.';
  const message = error.error?.message;
  return typeof message === 'string' ? message : 'Não foi possível concluir a operação.';
}

export function pageNumber(value: string | null): number {
  const page = Number(value);
  return Number.isInteger(page) && page >= 0 && page <= 1000000 ? page : 0;
}

@Injectable({ providedIn: 'root' })
export class ManagementApi {
  private readonly http = inject(HttpClient);
  private readonly urls = inject(API_URLS);

  customers(query: string, page: number) {
    return this.http.get<Page<Customer>>(this.urls.customers, { params: { query, page, size: 20 } });
  }
  customer(id: string) { return this.http.get<Customer>(`${this.urls.customers}/${encodeURIComponent(id)}`); }
  create(body: { requestId: string; displayName: string; username: string }) { return this.http.post<Created>(this.urls.customers, body); }
  update(id: string, displayName: string) { return this.http.patch<Customer>(`${this.urls.customers}/${encodeURIComponent(id)}`, { displayName }); }
  openAccount(id: string) { return this.http.post<Customer>(`${this.urls.customers}/${encodeURIComponent(id)}/open-account`, {}); }
  account(id: string) { return this.http.get<Account>(`${this.urls.finance}/customers/${encodeURIComponent(id)}/account`); }
  statement(id: string, page: number) {
    return this.http.get<Page<Entry>>(`${this.urls.finance}/customers/${encodeURIComponent(id)}/statement`, { params: { page, size: 20 } });
  }
  transfers(filters: Record<string, string>, page: number) {
    let params = new HttpParams().set('page', page).set('size', 20);
    for (const [key, value] of Object.entries(filters)) if (value) params = params.set(key, value);
    return this.http.get<Page<Receipt>>(`${this.urls.finance}/transfers`, { params });
  }
  transfer(id: string) { return this.http.get<Receipt>(`${this.urls.finance}/transfers/${encodeURIComponent(id)}`); }
}
