import { CurrencyPipe, DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { EMPTY, Subject, catchError, combineLatest, startWith, switchMap } from 'rxjs';
import { errorMessage, ManagementApi, Page, pageNumber, Receipt } from '../../core/api';
import { Pagination } from '../../shared/pagination';

@Component({
  standalone: true, imports: [FormsModule, RouterLink, CurrencyPipe, DatePipe, Pagination],
  template: `
    <p class="eyebrow">GERENCIAMENTO</p><h1>Transações</h1><p>Consulta de transferências concluídas. Sem edição, aprovação ou estorno. Os nomes são os registrados nas contas financeiras na operação e podem divergir do cadastro atual. Lista vazia não prova que uma tentativa falhou; erro de serviço é indisponibilidade, não inexistência.</p>
    <form class="filters wrap" (ngSubmit)="search()">
      <label>Cliente (UUID)<input name="customerId" [(ngModel)]="filters.customerId" maxlength="36" /></label>
      <label>Conta de origem ou destino<input name="accountNumber" [(ngModel)]="filters.accountNumber" maxlength="30" pattern="[0-9]*" /></label>
      <label>Tentativa (requestId)<input name="requestId" [(ngModel)]="filters.requestId" maxlength="36" /></label>
      <label>Desde (horário local)<input type="datetime-local" name="from" [(ngModel)]="filters.from" /></label>
      <label>Até, exclusivo (horário local)<input type="datetime-local" name="to" [(ngModel)]="filters.to" /></label>
      <button [disabled]="busy()">Filtrar</button><button type="button" class="secondary" (click)="clear()">Limpar</button>
    </form>
    @if (error()) { <p class="error" role="alert">{{ error() }}</p><button class="secondary" (click)="reload()">Tentar novamente</button> }
    @if (busy()) { <p role="status">Carregando transferências…</p> }
    @if (result(); as data) {
      <div class="table-scroll"><table><thead><tr><th>Data</th><th>Origem</th><th>Destino</th><th>Valor fictício</th><th>Ação</th></tr></thead><tbody>
        @for (receipt of data.items; track receipt.transferId) {
          <tr><td>{{ receipt.completedAt | date:'dd/MM/yyyy HH:mm' }}</td><td>{{ receipt.sourceDisplayName }}<small>Conta {{ receipt.sourceAccountNumber }}</small></td><td>{{ receipt.destinationDisplayName }}<small>Conta {{ receipt.destinationAccountNumber }}</small></td><td>{{ receipt.amountCents / 100 | currency:'BRL' }}</td><td><a [routerLink]="[receipt.transferId]">Ver comprovante</a></td></tr>
        } @empty { <tr><td colspan="5">Nenhuma transferência concluída nesta consulta. Isso não prova que uma tentativa falhou.</td></tr> }
      </tbody></table></div><app-pagination [page]="data.page" [total]="data.total" [busy]="busy()" (change)="navigate($event)" />
    }`,
})
export class TransactionList {
  private readonly api = inject(ManagementApi);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  readonly busy = signal(false);
  readonly error = signal('');
  readonly result = signal<Page<Receipt> | null>(null);
  filters = { customerId: '', accountNumber: '', requestId: '', from: '', to: '' };
  private activeFilters = { ...this.filters };
  private readonly refresh = new Subject<void>();

  constructor() {
    combineLatest([this.route.queryParamMap, this.refresh.pipe(startWith(undefined))]).pipe(takeUntilDestroyed(), switchMap(([params]) => {
      this.filters = { customerId: params.get('customerId') ?? '', accountNumber: params.get('accountNumber') ?? '', requestId: params.get('requestId') ?? '', from: params.get('from') ?? '', to: params.get('to') ?? '' };
      this.activeFilters = { ...this.filters };
      this.error.set(''); this.result.set(null);
      const requestFilters = { ...this.filters };
      for (const field of ['from', 'to'] as const) {
        if (requestFilters[field]) {
          const date = new Date(requestFilters[field]);
          if (Number.isNaN(date.getTime())) { this.error.set('Data inválida.'); this.busy.set(false); return EMPTY; }
          requestFilters[field] = date.toISOString();
        }
      }
      this.busy.set(true);
      return this.api.transfers(requestFilters, pageNumber(params.get('page'))).pipe(catchError(error => {
        const unavailable = error instanceof HttpErrorResponse && [0, 502, 503, 504].includes(error.status);
        this.error.set(unavailable
          ? `${errorMessage(error)} A indisponibilidade não significa que não haja transferências concluídas.`
          : error instanceof HttpErrorResponse && error.status === 404
            ? 'Nenhum registro nesta consulta. Isso não prova que a operação não ocorreu.'
            : errorMessage(error));
        this.busy.set(false); return EMPTY;
      }));
    })).subscribe(data => { this.result.set(data); this.busy.set(false); });
  }
  search() { this.activeFilters = { ...this.filters }; this.navigate(0); }
  reload() { this.refresh.next(); }
  clear() { this.filters = { customerId: '', accountNumber: '', requestId: '', from: '', to: '' }; this.search(); }
  navigate(page: number) {
    const params = Object.fromEntries(Object.entries(this.activeFilters).map(([key, value]) => [key, value || null]));
    void this.router.navigate([], { relativeTo: this.route, queryParams: { ...params, page } });
  }
}
