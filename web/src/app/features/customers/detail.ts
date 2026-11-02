import { CurrencyPipe, DatePipe } from '@angular/common';
import { Component, DestroyRef, inject, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { EMPTY, catchError, of, switchMap } from 'rxjs';
import { Account, Customer, Entry, errorMessage, ManagementApi, Page } from '../../core/api';
import { Auth } from '../../core/auth';
import { Pagination } from '../../shared/pagination';

@Component({
  standalone: true, imports: [ReactiveFormsModule, RouterLink, CurrencyPipe, DatePipe, Pagination],
  template: `
    <a routerLink="/gerenciamento/clientes">← Clientes</a><h1>Detalhe do cliente</h1>
    @if (loading()) { <p role="status">Carregando cadastro…</p> }
    @if (error()) { <p class="error" role="alert">{{ error() }}</p> }
    @if (customer(); as client) {
      <section class="panel"><h2>{{ client.displayName }}</h2><dl><dt>Identificador</dt><dd class="identifier">{{ client.customerId }}</dd><dt>Usuário</dt><dd>{{ client.username }}</dd><dt>Estado cadastral da abertura</dt><dd>{{ client.accountStatus }}</dd></dl>
        @if (auth.has('customers:update')) {
          <form class="inline-form" [formGroup]="form" (ngSubmit)="save()"><label>Nome de exibição<input formControlName="displayName" maxlength="120" required /></label><button [disabled]="busy() || form.invalid">Salvar nome</button></form>
          <p class="muted">A edição não altera usuário, senha, nome da conta nem comprovantes históricos.</p>
        }
      </section>
      @if (message()) { <p class="notice" role="status">{{ message() }}</p> }
      <section class="panel"><div class="page-heading"><h2>Conta financeira</h2><button class="secondary" [disabled]="financeBusy() || busy()" (click)="loadFinance()">Atualizar consulta</button></div>
        @if (financeBusy()) { <p role="status">Consultando financeiro…</p> }
        @if (financeError()) { <p class="error" role="alert">{{ financeError() }}</p> }
        @if (account(); as data) {
          <dl><dt>Número</dt><dd>{{ data.accountNumber }}</dd><dt>Titular registrado na conta</dt><dd>{{ data.displayName }}</dd><dt>Saldo fictício</dt><dd class="amount">{{ data.balanceCents / 100 | currency:'BRL' }}</dd></dl>
          <a [routerLink]="['/gerenciamento/transacoes']" [queryParams]="{customerId: client.customerId}">Ver transferências deste cliente</a>
        }
        @if (accountMissing()) { <p class="notice">Não existe conta financeira para este cliente. O estado cadastral histórico não garante abertura.</p> }
        @if (auth.has('customers:update') && !financeBusy() && (accountMissing() || client.accountStatus !== 'READY')) {
          <button [disabled]="busy()" (click)="open()">{{ busy() ? 'Confirmando abertura…' : 'Retomar / confirmar abertura da conta' }}</button>
        }
      </section>
      @if (entries() || statementError()) {
        <section class="panel"><h2>Extrato fictício</h2>
        @if (statementError()) { <p class="error" role="alert">{{ statementError() }}</p> }
        @if (entries(); as data) {
        <div class="table-scroll"><table><thead><tr><th>Data</th><th>Descrição</th><th>Valor</th><th>Saldo após</th></tr></thead><tbody>
          @for (entry of data.items; track entry.operationId) { <tr><td>{{ entry.occurredAt | date:'dd/MM/yyyy HH:mm' }}</td><td>{{ entry.description }}<small>{{ entry.type }}</small></td><td>{{ entry.amountCents / 100 | currency:'BRL' }}</td><td>{{ entry.balanceAfterCents / 100 | currency:'BRL' }}</td></tr> }
          @empty { <tr><td colspan="4">Nenhum lançamento.</td></tr> }
        </tbody></table></div><app-pagination [page]="data.page" [total]="data.total" [busy]="financeBusy()" (change)="loadFinance($event)" />
        }</section>
      }
    }`,
})
export class CustomerDetail {
  private readonly api = inject(ManagementApi);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);
  readonly auth = inject(Auth);
  readonly customer = signal<Customer | null>(null);
  readonly account = signal<Account | null>(null);
  readonly entries = signal<Page<Entry> | null>(null);
  readonly accountMissing = signal(false);
  readonly loading = signal(true);
  readonly financeBusy = signal(false);
  readonly busy = signal(false);
  readonly error = signal('');
  readonly financeError = signal('');
  readonly statementError = signal('');
  readonly message = signal('');
  readonly form = inject(FormBuilder).nonNullable.group({ displayName: ['', [Validators.required, Validators.maxLength(120), Validators.pattern(/\S/)]] });
  private id = '';

  constructor() {
    this.route.paramMap.pipe(takeUntilDestroyed(), switchMap(params => {
      this.id = params.get('id') ?? '';
      this.customer.set(null); this.account.set(null); this.entries.set(null); this.message.set(''); this.statementError.set(''); this.loading.set(true); this.error.set('');
      return this.api.customer(this.id).pipe(catchError(error => { this.error.set(errorMessage(error)); this.loading.set(false); return EMPTY; }));
    })).subscribe(customer => {
      this.customer.set(customer); this.form.controls.displayName.setValue(customer.displayName); this.loading.set(false); this.loadFinance();
    });
  }

  loadFinance(page = 0) {
    if (this.financeBusy()) return;
    const id = this.id;
    this.financeBusy.set(true); this.financeError.set(''); this.statementError.set(''); this.accountMissing.set(false); this.account.set(null); this.entries.set(null);
    this.api.account(id).pipe(switchMap(account => {
      if (id === this.id) this.account.set(account);
      return this.api.statement(id, page).pipe(catchError(error => {
        if (id === this.id) this.statementError.set(errorMessage(error));
        return of(null);
      }));
    }),
      takeUntilDestroyed(this.destroyRef)).subscribe({
      next: entries => { if (id !== this.id) { this.financeBusy.set(false); this.loadFinance(); return; } this.entries.set(entries); this.financeBusy.set(false); },
      error: error => {
        this.financeBusy.set(false);
        if (id !== this.id) { this.loadFinance(); return; }
        if (error instanceof HttpErrorResponse && error.status === 404) this.accountMissing.set(true);
        else this.financeError.set(errorMessage(error));
      },
    });
  }

  save() {
    if (this.busy() || this.form.invalid) return;
    this.busy.set(true); this.error.set(''); this.message.set('');
    this.api.update(this.id, this.form.getRawValue().displayName).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: customer => { this.customer.set(customer); this.form.controls.displayName.setValue(customer.displayName); this.message.set('Nome atualizado.'); this.busy.set(false); },
      error: error => { this.error.set(errorMessage(error)); this.busy.set(false); },
    });
  }

  open() {
    if (this.busy()) return;
    this.busy.set(true); this.error.set(''); this.message.set('');
    this.api.openAccount(this.id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: customer => {
        this.customer.set(customer); this.busy.set(false);
        this.message.set(customer.accountStatus === 'READY' ? 'Abertura confirmada. Retomar não duplica o crédito inicial.' : 'Abertura não confirmada. O cadastro está preservado; tente novamente mais tarde.');
        this.loadFinance();
      },
      error: error => { this.error.set(errorMessage(error)); this.busy.set(false); },
    });
  }
}
