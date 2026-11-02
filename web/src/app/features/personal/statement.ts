import { CurrencyPipe, DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Entry, errorMessage } from '../../core/api';
import { PersonalApi } from '../../core/personal';

@Component({ standalone: true, imports: [CurrencyPipe, DatePipe], template: `
  <div class="page-heading"><h1>Extrato</h1><button class="secondary" (click)="load()" [disabled]="busy()">Atualizar</button></div>
  @if (busy()) { <p role="status">Carregando extrato…</p> }
  @if (error()) { <p class="error" role="alert">{{ error() }}</p> }
  @if (entries(); as data) {
    @if (!data.length) { <p>Nenhuma movimentação encontrada.</p> }
    @else { <div class="table-scroll"><table><thead><tr><th>Data</th><th>Descrição</th><th>Valor</th><th>Saldo após operação</th></tr></thead><tbody>
      @for (entry of data; track entry.operationId + entry.type) { <tr><td>{{ entry.occurredAt | date:'dd/MM/yyyy HH:mm' }}</td><td>{{ entry.description }}</td><td>{{ entry.amountCents / 100 | currency:'BRL' }}</td><td>{{ entry.balanceAfterCents / 100 | currency:'BRL' }}</td></tr> }
    </tbody></table></div> }
  }
` })
export class CustomerStatement {
  private readonly api = inject(PersonalApi); private readonly destroyRef = inject(DestroyRef);
  readonly entries = signal<Entry[] | null>(null); readonly error = signal(''); readonly busy = signal(false);
  constructor() { this.load(); }
  load() {
    if (this.busy()) return;
    this.busy.set(true); this.error.set('');
    this.api.statement().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: data => { this.entries.set(data); this.busy.set(false); },
      error: error => { this.entries.set(null); this.error.set(error instanceof HttpErrorResponse && error.status === 404 ? 'Conta não encontrada. Solicite ao administrador a verificação da abertura.' : errorMessage(error)); this.busy.set(false); },
    });
  }
}
