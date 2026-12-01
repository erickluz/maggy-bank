import { CurrencyPipe, DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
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
        <p class="muted">Os nomes são os registrados nas contas financeiras na operação. Eles podem divergir do cadastro atual.</p>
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
      const id = params.get('id') ?? '';
      return this.api.transfer(id).pipe(catchError(error => {
        const unavailable = error instanceof HttpErrorResponse && [0, 502, 503, 504].includes(error.status);
        this.error.set(error instanceof HttpErrorResponse && error.status === 404
          ? 'Comprovante não localizado nesta consulta. A ausência não prova que a operação não ocorreu. Confira o extrato do cliente e o identificador antes de concluir que não houve transferência.'
          : unavailable
            ? `${errorMessage(error)} Isso é indisponibilidade do serviço, não a confirmação de que a transferência não existe.`
            : errorMessage(error));
        this.busy.set(false); return EMPTY;
      }));
    })).subscribe(receipt => { this.receipt.set(receipt); this.busy.set(false); });
  }
  print() { window.print(); }
}
