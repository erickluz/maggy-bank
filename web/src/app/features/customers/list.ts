import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { EMPTY, Subject, catchError, combineLatest, startWith, switchMap } from 'rxjs';
import { Customer, errorMessage, ManagementApi, Page, pageNumber } from '../../core/api';
import { Auth } from '../../core/auth';
import { Pagination } from '../../shared/pagination';

@Component({
  standalone: true, imports: [FormsModule, RouterLink, Pagination],
  template: `
    <div class="page-heading"><div><p class="eyebrow">GERENCIAMENTO</p><h1>Clientes</h1></div>
      @if (auth.has('customers:create')) { <a class="button" routerLink="novo">Criar cliente</a> }
    </div>
    <form class="filters" (ngSubmit)="search()"><label>Nome ou usuário<input name="query" [(ngModel)]="query" maxlength="120" placeholder="Pesquisar clientes" /></label><button [disabled]="busy()">Pesquisar</button></form>
    @if (error()) { <p class="error" role="alert">{{ error() }}</p><button class="secondary" (click)="reload()">Tentar novamente</button> }
    @if (busy()) { <p role="status">Carregando clientes…</p> }
    @if (result(); as data) {
      <div class="table-scroll"><table><thead><tr><th>Nome</th><th>Usuário</th><th>Estado cadastral da conta</th><th>Ação</th></tr></thead>
        <tbody>@for (customer of data.items; track customer.customerId) {
          <tr><td>{{ customer.displayName }}</td><td>{{ customer.username }}</td><td><span class="badge">{{ status(customer.accountStatus) }}</span></td><td><a [routerLink]="[customer.customerId]">Ver cliente</a></td></tr>
        } @empty { <tr><td colspan="4">Nenhum cliente encontrado.</td></tr> }</tbody>
      </table></div>
      <app-pagination [page]="data.page" [total]="data.total" [busy]="busy()" (change)="navigate($event)" />
    }
    <p class="muted">O estado de cadastros históricos não confirma a existência de conta. Consulte o detalhe financeiro.</p>`,
})
export class CustomerList {
  private readonly api = inject(ManagementApi);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  readonly auth = inject(Auth);
  readonly busy = signal(false);
  readonly error = signal('');
  readonly result = signal<Page<Customer> | null>(null);
  query = '';
  private activeQuery = '';
  private readonly refresh = new Subject<void>();

  constructor() {
    combineLatest([this.route.queryParamMap, this.refresh.pipe(startWith(undefined))]).pipe(takeUntilDestroyed(), switchMap(([params]) => {
      this.query = this.activeQuery = params.get('query') ?? '';
      this.busy.set(true); this.error.set(''); this.result.set(null);
      return this.api.customers(this.query, pageNumber(params.get('page'))).pipe(catchError(error => {
        this.error.set(errorMessage(error)); this.busy.set(false); return EMPTY;
      }));
    })).subscribe(data => { this.result.set(data); this.busy.set(false); });
  }
  search() { this.activeQuery = this.query.trim(); this.navigate(0); }
  reload() { this.refresh.next(); }
  navigate(page: number) { void this.router.navigate([], { relativeTo: this.route, queryParams: { query: this.activeQuery || null, page } }); }
  status(value: string) { return ({ READY: 'Pronta (confirmar no detalhe)', PENDING: 'Abertura pendente', OPENING_FAILED: 'Abertura não confirmada' })[value] ?? value; }
}
