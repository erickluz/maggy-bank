import { Component, DestroyRef, inject, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Created, errorMessage, ManagementApi } from '../../core/api';

@Component({
  standalone: true, imports: [ReactiveFormsModule, RouterLink],
  template: `
    <a routerLink="/gerenciamento/clientes">← Clientes</a><h1>Criar cliente</h1>
    @if (result(); as created) {
      <section class="panel"><h2>Cliente cadastrado</h2><p>{{ created.customer.displayName }} · {{ created.customer.username }}</p>
        @if (created.initialPassword) {
          <div class="notice"><strong>Senha inicial — exibida uma única vez</strong><p class="secret">{{ created.initialPassword }}</p><p>Entregue ao cliente por um canal externo seguro. Esta senha não poderá ser consultada novamente.</p></div>
        } @else { <p class="notice">Esta tentativa já havia sido registrada. A senha não volta nesta resposta. Repetir o cadastro ou retomar a abertura não a recupera; não há redefinição.</p> }
        @if (created.customer.accountStatus === 'READY') { <p class="success">Conta financeira confirmada, com crédito inicial fictício único de R$ 1.000,00.</p> }
        @else { <p class="notice">Cliente cadastrado, mas a abertura da conta não foi confirmada. Retome a abertura no detalhe; não crie outro cadastro.</p> }
        <div class="actions"><a class="button" [routerLink]="['/gerenciamento/clientes', created.customer.customerId]">Abrir cliente</a><button class="secondary" (click)="newAttempt()">Cadastrar outro cliente</button></div>
      </section>
    } @else {
      <p class="notice">A senha inicial aparece só na primeira resposta deste cadastro. Não há redefinição. Repetir o cadastro ou retomar a abertura da conta não a recupera. Guarde-a e entregue ao cliente por um meio adequado; o sistema não poderá devolvê-la depois.</p>
      <p>A abertura da conta será tentada agora. A mesma tentativa não duplica cadastro nem crédito.</p>
      <form class="panel narrow" [formGroup]="form" (ngSubmit)="create()">
        <label>Nome de exibição fictício<input formControlName="displayName" maxlength="120" required /></label>
        <label>Nome de usuário<input formControlName="username" maxlength="60" autocomplete="off" required /></label>
        <p class="muted">Usuário: 3 a 60 letras, números, pontos, hífens ou sublinhados.</p>
        @if (error()) { <p class="error" role="alert">{{ error() }}</p> }
        @if (attempt) { <p class="notice">Os dados desta tentativa estão preservados. Tentar novamente usa a mesma chave e não duplica o cadastro. Se a primeira resposta se perdeu, a senha não volta; retomar também não a recupera.</p> }
        <div class="actions"><button [disabled]="form.invalid || busy()">{{ busy() ? 'Cadastrando e abrindo conta…' : attempt ? 'Retomar a mesma tentativa' : 'Criar cliente e conta' }}</button>
          @if (attempt) { <button type="button" class="secondary" [disabled]="busy()" (click)="newAttempt()">Iniciar outra tentativa</button> }
        </div>
      </form>
    }`,
})
export class CreateCustomer {
  private readonly api = inject(ManagementApi);
  private readonly destroyRef = inject(DestroyRef);
  readonly form = inject(FormBuilder).nonNullable.group({
    displayName: ['', [Validators.required, Validators.maxLength(120), Validators.pattern(/\S/)]],
    username: ['', [Validators.required, Validators.pattern(/^[a-zA-Z0-9._-]{3,60}$/)]],
  });
  readonly busy = signal(false);
  readonly error = signal('');
  readonly result = signal<Created | null>(null);
  attempt: { requestId: string; displayName: string; username: string } | null = null;

  create() {
    if (this.busy() || this.form.invalid) return;
    this.attempt ??= { requestId: crypto.randomUUID(), ...this.form.getRawValue() };
    this.form.disable(); this.busy.set(true); this.error.set('');
    this.api.create(this.attempt).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: result => { this.result.set(result); this.busy.set(false); },
      error: error => {
        this.error.set(errorMessage(error));
        if (error instanceof HttpErrorResponse && (error.status === 400 || error.status === 409)) {
          // Validation/conflict rejected this payload; let the administrator correct it.
          // Keep the same attempt locked for uncertain network/server failures.
          this.attempt = null;
          this.form.enable();
        }
        this.busy.set(false);
      },
    });
  }
  newAttempt() {
    if (this.attempt && !this.result() && !confirm('A tentativa anterior pode ter criado o cliente. Consulte a lista antes de iniciar outro cadastro. Outro cadastro não recupera a senha inicial. Continuar?')) return;
    this.result.set(null); this.attempt = null; this.error.set(''); this.form.reset(); this.form.enable();
  }
}
