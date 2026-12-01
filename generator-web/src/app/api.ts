import { inject, Injectable } from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';

export interface Principal { userId: string; username: string; displayName: string; group: string; permissions: string[]; }
export interface GeneratorOperation {
  requestId: string;
  sourceNumber: string;
  destinationNumber: string;
  amountCents: number;
  state: 'IN_FLIGHT' | 'COMPLETED' | 'REJECTED' | 'UNCERTAIN';
  attempts: number;
  createdAt: string;
  updatedAt: string;
  nextRetryAt: string | null;
  result: string | null;
}
export interface GeneratorStatus {
  state: 'PAUSED' | 'RUNNING' | 'UNAVAILABLE';
  targetPerMinute: number;
  minPerMinute: number;
  maxPerMinute: number;
  effectivePerMinute: number | null;
  inFlight: number;
  started: number;
  completed: number;
  rejected: number;
  uncertain: number;
  eligibleAccounts: number | null;
  blockedReason: string | null;
  persistence: 'MEMORY' | 'DURABLE' | null;
  observationStartedAt: string;
  lastError: string | null;
  operations: GeneratorOperation[];
}

export function errorMessage(error: unknown): string {
  if (!(error instanceof HttpErrorResponse)) return 'Não foi possível concluir a operação.';
  if (error.status === 0) return 'Sem conexão. Verifique a rede antes de tentar novamente.';
  if (error.status === 401) return 'O serviço recusou a chamada. Esta tela não envia autenticação.';
  if (error.status === 403) return 'Você não tem permissão para esta operação.';
  if (error.status === 429) return 'Muitas tentativas de autenticação. Aguarde alguns minutos.';
  if (error.status === 502) return 'Não foi possível acessar o backend. Verifique se os serviços estão em execução.';
  if (error.status === 503) return 'Serviço indisponível. Tente novamente mais tarde.';
  if (error.status === 504) return 'O backend demorou para responder. Tente novamente em instantes.';
  if (error.status === 404) return 'Registro não encontrado.';
  const message = error.error?.message;
  return typeof message === 'string' ? message : 'Não foi possível concluir a operação.';
}

@Injectable({ providedIn: 'root' })
export class GeneratorApi {
  private readonly http = inject(HttpClient);
  private readonly base = '/api/generator';

  status() { return this.http.get<GeneratorStatus>(this.base); }
  start() { return this.http.post<GeneratorStatus>(`${this.base}/start`, {}); }
  pause() { return this.http.post<GeneratorStatus>(`${this.base}/pause`, {}); }
  rate(targetPerMinute: number) { return this.http.put<GeneratorStatus>(`${this.base}/rate`, { targetPerMinute }); }
  reconcile(requestId: string) { return this.http.post<GeneratorStatus>(`${this.base}/reconcile/${encodeURIComponent(requestId)}`, {}); }
  operations(page: number, size = 50) { return this.http.get<unknown>(`${this.base}/operations`, { params: { page, size } }); }
}
