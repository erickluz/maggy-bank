import { CurrencyPipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { errorMessage } from '../../core/api';
import { CustomerAuth, PendingTransfer, PersonalApi, Recipient } from '../../core/personal';

@Component({ standalone: true, imports: [ReactiveFormsModule, RouterLink, CurrencyPipe], template: `
  <h1>Transferir</h1>
  @if (pending.attempt(); as attempt) {
    @if (attempt.customerId === auth.customerId()) {
      <section class="panel narrow"><h2>Transferência pendente</h2>
        <p class="notice">O resultado pode ser desconhecido. Não crie outra transferência: retome esta tentativa com o mesmo identificador.</p>
        <p>Conta de destino: {{ attempt.destinationAccountNumber }}<br>Valor: {{ attempt.amountCents / 100 | currency:'BRL' }}</p>
        <p>Guarde o identificador antes de fechar ou recarregar esta página:</p><p class="identifier">{{ attempt.requestId }}</p>
        @if (error()) { <p class="error" role="alert">{{ error() }}</p> }
        <div class="actions"><button (click)="send()" [disabled]="busy()">{{ busy() ? 'Consultando…' : 'Retomar tentativa' }}</button>
          <a [routerLink]="['/cliente/comprovantes', attempt.requestId]">Consultar comprovante</a></div>
      </section>
    } @else { <p class="notice">Há uma tentativa pendente de outro cliente nesta aba. Entre novamente com aquele cliente para retomá-la.</p> }
  } @else {
    <section class="panel narrow">
      <form [formGroup]="form" (ngSubmit)="checkRecipient()">
        <label>Conta ou usuário do destinatário<input formControlName="destination" maxlength="60" [readOnly]="busy()" required /></label>
        <label>Valor em reais<input formControlName="amount" inputmode="decimal" placeholder="Ex.: 12,50" [readOnly]="busy()" required /></label>
        @if (error()) { <p class="error" role="alert">{{ error() }}</p> }
        <button [disabled]="form.invalid || busy()">{{ busy() ? 'Consultando…' : 'Conferir destinatário' }}</button>
      </form>
      @if (recipient(); as target) {
        <div class="notice"><h2>Confirme os dados</h2><p>Destinatário: {{ target.displayName }}<br>Conta: {{ target.accountNumber }}<br>Valor: {{ amountCents() / 100 | currency:'BRL' }}</p>
          <button (click)="confirm()" [disabled]="busy()">Confirmar transferência</button></div>
      }
    </section>
  }
  <section class="panel narrow"><h2>Consultar comprovante</h2><p>Informe o identificador de uma tentativa anterior.</p>
    <form [formGroup]="lookupForm" (ngSubmit)="lookup()"><label>Identificador da tentativa<input formControlName="id" maxlength="36" required /></label>
      <button class="secondary" [disabled]="lookupForm.invalid">Consultar</button></form>
  </section>
` })
export class CustomerTransfer {
  private readonly api = inject(PersonalApi); private readonly router = inject(Router); private readonly destroyRef = inject(DestroyRef);
  readonly auth = inject(CustomerAuth); readonly pending = inject(PendingTransfer);
  readonly busy = signal(false); readonly error = signal(''); readonly recipient = signal<Recipient | null>(null); readonly amountCents = signal(0);
  private readonly fb = inject(FormBuilder);
  readonly form = this.fb.nonNullable.group({ destination: ['', Validators.required], amount: ['', Validators.required] });
  readonly lookupForm = this.fb.nonNullable.group({ id: ['', [Validators.required, Validators.pattern(/^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/)]] });
  constructor() { this.form.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => { this.recipient.set(null); this.error.set(''); }); }
  checkRecipient() {
    if (this.busy() || this.form.invalid) return;
    this.recipient.set(null); this.error.set('');
    const { destination, amount } = this.form.getRawValue();
    const match = /^(\d+)(?:[,.](\d{1,2}))?$/.exec(amount.trim());
    const cents = match ? Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0')) : NaN;
    if (!destination.trim() || !Number.isSafeInteger(cents) || cents <= 0) { this.error.set('Informe uma conta e um valor positivo com até duas casas decimais, sem separador de milhar.'); return; }
    this.busy.set(true);
    const lookup = destination.trim().match(/^\d+$/) ? this.api.recipient(destination.trim()) : this.api.recipientByUsername(destination.trim());
    lookup.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: target => { this.recipient.set(target); this.amountCents.set(cents); this.busy.set(false); },
      error: error => { this.error.set(error instanceof HttpErrorResponse && error.status === 404 ? 'Conta de destino não encontrada.' : errorMessage(error)); this.busy.set(false); },
    });
  }
  confirm() {
    const target = this.recipient(); const customerId = this.auth.customerId();
    if (!target || !customerId || this.busy() || this.pending.attempt()) return;
    this.pending.attempt.set({ requestId: crypto.randomUUID(), destinationAccountNumber: target.accountNumber, amountCents: this.amountCents(), customerId, uncertain: false });
    this.send();
  }
  send() {
    const attempt = this.pending.attempt();
    if (!attempt || attempt.customerId !== this.auth.customerId() || this.busy()) return;
    this.busy.set(true); this.error.set('');
    // A cancelled subscription (navigation) also leaves the attempt marked uncertain.
    this.pending.attempt.set({ ...attempt, uncertain: true });
    this.api.transfer(attempt).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: receipt => { this.pending.attempt.set(null); this.busy.set(false); void this.router.navigate(['/cliente/comprovantes', receipt.requestId]); },
      error: error => {
        this.busy.set(false);
        if (!attempt.uncertain && error instanceof HttpErrorResponse && (error.status === 400 || error.status === 404)) {
          this.pending.attempt.set(null); this.recipient.set(null); this.error.set(errorMessage(error));
        } else {
          this.error.set(`${errorMessage(error)} O resultado pode ser desconhecido; retome a mesma tentativa.`);
        }
      },
    });
  }
  lookup() { if (this.lookupForm.valid) void this.router.navigate(['/cliente/comprovantes', this.lookupForm.getRawValue().id.trim()]); }
}
