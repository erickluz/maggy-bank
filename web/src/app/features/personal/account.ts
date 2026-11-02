import { CurrencyPipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { Account, errorMessage } from '../../core/api';
import { PersonalApi } from '../../core/personal';

@Component({ standalone: true, imports: [CurrencyPipe, RouterLink], template: `
  <div class="page-heading"><h1>Minha conta</h1><button class="secondary" (click)="load()" [disabled]="busy()">Atualizar</button></div>
  @if (busy()) { <p role="status">Carregando conta…</p> }
  @if (error()) { <p class="error" role="alert">{{ error() }}</p> }
  @if (account(); as data) { <section class="panel narrow"><h2>Olá, {{ data.displayName }}</h2>
    <p>Conta {{ data.accountNumber }}</p><p>Saldo disponível</p><p class="amount">{{ data.balanceCents / 100 | currency:'BRL' }}</p>
    <div class="actions"><a class="button" routerLink="/cliente/transferir">Transferir</a><a routerLink="/cliente/extrato">Ver extrato</a></div>
  </section> }
` })
export class CustomerAccount {
  private readonly api = inject(PersonalApi);
  private readonly destroyRef = inject(DestroyRef);
  readonly account = signal<Account | null>(null); readonly error = signal(''); readonly busy = signal(false);
  constructor() { this.load(); }
  load() {
    if (this.busy()) return;
    this.busy.set(true); this.error.set('');
    this.api.account().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: data => { this.account.set(data); this.busy.set(false); },
      error: error => { this.account.set(null); this.error.set(error instanceof HttpErrorResponse && error.status === 404 ? 'Conta não encontrada. Solicite ao administrador a verificação da abertura.' : errorMessage(error)); this.busy.set(false); },
    });
  }
}
