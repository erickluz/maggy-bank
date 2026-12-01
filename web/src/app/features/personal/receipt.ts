import { CurrencyPipe, DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { EMPTY, catchError } from 'rxjs';
import { errorMessage, Receipt } from '../../core/api';
import { CustomerAuth, PendingTransfer, PersonalApi } from '../../core/personal';

@Component({ standalone: true, imports: [RouterLink, CurrencyPipe, DatePipe], template: `
  <a class="no-print" routerLink="/cliente/transferir">← Transferências</a><h1>Comprovante de transferência</h1>
  <p>Operação simulada · Sem movimentação de dinheiro real</p>
  @if (busy()) { <p role="status">Carregando comprovante…</p> }
  @if (error()) { <p class="error" role="alert">{{ error() }}</p><button class="secondary" (click)="load()">Tentar novamente</button> }
  @if (receipt(); as data) { <section class="panel receipt"><p class="amount">{{ data.amountCents / 100 | currency:'BRL' }}</p><p>Concluída em {{ data.completedAt | date:'dd/MM/yyyy HH:mm:ss' }}</p>
    <h2>Origem</h2><p>{{ data.sourceDisplayName }} · Conta {{ data.sourceAccountNumber }}</p>
    <h2>Destino</h2><p>{{ data.destinationDisplayName }} · Conta {{ data.destinationAccountNumber }}</p>
    <p class="muted">Os nomes são os registrados nas contas financeiras na operação. Eles podem divergir do cadastro atual.</p>
    <dl><dt>Transferência</dt><dd class="identifier">{{ data.transferId }}</dd><dt>Identificador da tentativa</dt><dd class="identifier">{{ data.requestId }}</dd></dl>
    <button class="no-print" (click)="print()">Imprimir comprovante</button></section> }
` })
export class CustomerReceipt {
  private readonly api = inject(PersonalApi); private readonly route = inject(ActivatedRoute); private readonly destroyRef = inject(DestroyRef);
  private readonly pending = inject(PendingTransfer); private readonly auth = inject(CustomerAuth);
  readonly busy = signal(false); readonly error = signal(''); readonly receipt = signal<Receipt | null>(null);
  constructor() { this.route.paramMap.pipe(takeUntilDestroyed()).subscribe(() => this.load()); }
  load() {
    if (this.busy()) return;
    this.busy.set(true); this.error.set(''); this.receipt.set(null);
    const id = this.route.snapshot.paramMap.get('requestId') ?? '';
    this.api.receipt(id).pipe(takeUntilDestroyed(this.destroyRef), catchError(error => {
      const unavailable = error instanceof HttpErrorResponse && [0, 502, 503, 504].includes(error.status);
      const missing = error instanceof HttpErrorResponse && error.status === 404;
      this.error.set(missing
        ? `Comprovante não encontrado para o identificador ${id}. A ausência não prova falha nem que não haja operação em andamento. Guarde esse identificador, consulte o extrato e peça apoio administrativo antes de outra tentativa. Se a tentativa ainda estiver nesta aba, retome-a com o mesmo identificador.`
        : unavailable
          ? `${errorMessage(error)} Isso é indisponibilidade do serviço, não a confirmação de que o comprovante não existe. Guarde o identificador ${id} e consulte de novo.`
          : errorMessage(error));
      this.busy.set(false); return EMPTY;
    })).subscribe(data => {
      const attempt = this.pending.attempt();
      if (attempt && attempt.customerId === this.auth.customerId() && attempt.requestId === data.requestId) this.pending.attempt.set(null);
      this.receipt.set(data); this.busy.set(false);
    });
  }
  print() { window.print(); }
}
