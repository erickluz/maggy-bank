import { CurrencyPipe, DatePipe } from '@angular/common';
import { Component, inject, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { EMPTY, catchError, switchMap } from 'rxjs';
import { errorMessage, ManagementApi, Receipt } from '../../core/api';

@Component({
  standalone: true, imports: [RouterLink, CurrencyPipe, DatePipe],
  template: `
    <a class="no-print" routerLink="/gerenciamento/transacoes">← Transações</a><h1>Comprovante de transferência</h1>
    <p>Operação simulada · Sem movimentação de dinheiro real</p>
    @if (busy()) { <p role="status">Carregando comprovante…</p> }
    @if (error()) { <p class="error" role="alert">{{ error() }}</p> }
    @if (receipt(); as data) {
      <section class="panel receipt"><p class="amount">{{ data.amountCents / 100 | currency:'BRL' }}</p><p>Concluída em {{ data.completedAt | date:'dd/MM/yyyy HH:mm:ss' }}</p>
        <h2>Origem</h2><p>{{ data.sourceDisplayName }} · Conta {{ data.sourceAccountNumber }}</p>
        <h2>Destino</h2><p>{{ data.destinationDisplayName }} · Conta {{ data.destinationAccountNumber }}</p>
        <dl><dt>Identificador da transferência</dt><dd class="identifier">{{ data.transferId }}</dd><dt>Identificador da tentativa (requestId)</dt><dd class="identifier">{{ data.requestId }}</dd><dt>Moeda</dt><dd>{{ data.currency }} fictício</dd></dl>
        <button class="no-print" (click)="print()">Imprimir comprovante</button>
      </section>
    }`,
})
export class TransactionDetail {
  private readonly api = inject(ManagementApi);
  readonly busy = signal(true);
  readonly error = signal('');
  readonly receipt = signal<Receipt | null>(null);

  constructor() {
    inject(ActivatedRoute).paramMap.pipe(takeUntilDestroyed(), switchMap(params => {
      this.busy.set(true); this.error.set(''); this.receipt.set(null);
      return this.api.transfer(params.get('id') ?? '').pipe(catchError(error => {
        this.error.set(errorMessage(error)); this.busy.set(false); return EMPTY;
      }));
    })).subscribe(receipt => { this.receipt.set(receipt); this.busy.set(false); });
  }
  print() { window.print(); }
}
