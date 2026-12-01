import { CurrencyPipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectorRef, Component, DestroyRef, Directive, ElementRef, forwardRef, inject, NgZone, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ControlValueAccessor, FormBuilder, NG_VALUE_ACCESSOR, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { errorMessage } from '../../core/api';
import { CustomerAuth, PendingTransfer, PersonalApi, Recipient } from '../../core/personal';

@Directive({
  selector: 'input[formControlName="id"]',
  standalone: true,
  providers: [{ provide: NG_VALUE_ACCESSOR, useExisting: forwardRef(() => LookupValueAccessor), multi: true }],
})
export class LookupValueAccessor implements ControlValueAccessor {
  private readonly input = inject(ElementRef<HTMLInputElement>).nativeElement;
  private readonly zone = inject(NgZone);
  private readonly cd = inject(ChangeDetectorRef);
  private onChange: (value: string) => void = () => {};
  private onTouched: () => void = () => {};
  private writing = false;
  constructor() {
    this.input.addEventListener('input', () => this.publish());
    this.input.addEventListener('blur', () => this.onTouched());
  }
  writeValue(value: string | null) {
    if (this.writing) return;
    const next = value ?? '';
    if (document.activeElement === this.input && next.length < this.input.value.length) {
      this.writing = true;
      try { this.onChange(this.input.value); } finally { this.writing = false; }
      queueMicrotask(() => this.cd.detectChanges());
      return;
    }
    this.input.value = next;
  }
  registerOnChange(fn: (value: string) => void) {
    this.onChange = fn;
    if (this.input.value) this.publish();
  }
  registerOnTouched(fn: () => void) { this.onTouched = fn; }
  private publish() {
    this.zone.run(() => {
      this.onChange(this.input.value);
      this.cd.detectChanges();
    });
  }
}

@Component({ standalone: true, imports: [ReactiveFormsModule, RouterLink, CurrencyPipe, LookupValueAccessor], template: `
  <h1>Transferir</h1>
  @if (pending.attempt(); as attempt) {
    @if (attempt.customerId === auth.customerId()) {
      <section class="panel narrow"><h2>Transferência pendente</h2>
        <p class="notice">O resultado é desconhecido: isso não confirma sucesso nem falha. Guarde o identificador. Enquanto esta aba estiver aberta, retome a mesma tentativa. Fechar ou recarregar apaga a tentativa da memória. Se o comprovante não aparecer, consulte o extrato e peça apoio administrativo antes de outra transferência. Não use um identificador novo enquanto o resultado for incerto.</p>
        <p>Conta de destino: {{ attempt.destinationAccountNumber }}<br>Valor: {{ attempt.amountCents / 100 | currency:'BRL' }}</p>
        <p>Identificador desta tentativa (requestId):</p><p class="identifier">{{ attempt.requestId }}</p>
        @if (error()) { <p class="error" role="alert">{{ error() }}</p> }
        <div class="actions"><button (click)="send()" [disabled]="busy()">{{ busy() ? 'Consultando…' : 'Retomar tentativa' }}</button>
          <a [routerLink]="['/cliente/comprovantes', attempt.requestId]">Consultar comprovante</a>
          <a routerLink="/cliente/extrato">Consultar extrato</a></div>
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
          <p>O nome é o registrado na conta financeira. Ele pode divergir do cadastro atual do destinatário.</p>
          <button (click)="confirm()" [disabled]="busy()">Confirmar transferência</button></div>
      }
    </section>
  }
  <section class="panel narrow"><h2>Consultar comprovante</h2><p>Informe o identificador que você guardou. Não encontrar o comprovante não prova que a transferência falhou. Nesse caso, consulte o extrato e peça apoio administrativo antes de outra tentativa.</p>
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
      error: error => {
        if (error instanceof HttpErrorResponse && error.status === 404) this.error.set('Conta de destino não encontrada.');
        else if (error instanceof HttpErrorResponse && [0, 502, 503, 504].includes(error.status)) this.error.set(`${errorMessage(error)} A indisponibilidade não significa que a conta não exista.`);
        else this.error.set(errorMessage(error));
        this.busy.set(false);
      },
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
        } else if (error instanceof HttpErrorResponse && [0, 502, 503, 504].includes(error.status)) {
          this.error.set(`${errorMessage(error)} O serviço ficou indisponível; isso não confirma sucesso nem falha. Guarde o identificador, consulte o extrato e peça apoio administrativo antes de outra tentativa. Retome esta mesma tentativa.`);
        } else {
          this.error.set('O resultado desta tentativa é desconhecido. Isso não confirma sucesso nem falha. Guarde o identificador, consulte o extrato e peça apoio administrativo antes de outra tentativa. Retome esta mesma tentativa.');
        }
      },
    });
  }
  lookup() { if (this.lookupForm.valid) void this.router.navigate(['/cliente/comprovantes', this.lookupForm.getRawValue().id.trim()]); }
}
