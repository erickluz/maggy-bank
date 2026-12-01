import { Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { errorMessage } from '../../core/api';
import { CustomerAuth, PersonalApi, Profile } from '../../core/personal';

@Component({ standalone: true, imports: [ReactiveFormsModule], template: `
  <h1>Configurações da conta</h1>
  @if (auth.passwordChangeRequired()) { <p class="notice">Por segurança, troque a senha inicial antes de acessar sua conta e fazer transferências.</p> }
  <section class="panel narrow">
    <h2>Dados pessoais</h2>
    <form [formGroup]="profileForm" (ngSubmit)="saveName()">
      <label>Nome de exibição<input formControlName="displayName" maxlength="120" required /></label>
      <p class="muted">Este é o nome do cadastro atual. A conta financeira, a conferência de destinatário e os comprovantes continuam com o nome registrado na conta, que pode ser outro.</p>
      <label>Usuário<input [value]="profile()?.username ?? ''" readonly /></label>
      @if (nameMessage()) { <p [class.error]="nameError()" role="alert">{{ nameMessage() }}</p> }
      <button [disabled]="profileForm.invalid || busy()">Salvar nome</button>
    </form>
  </section>
  <section class="panel narrow">
    <h2>Senha</h2>
    <form [formGroup]="passwordForm" (ngSubmit)="savePassword()">
      <label>Nova senha<input type="password" formControlName="newPassword" autocomplete="new-password" required /></label>
      <label>Confirme a nova senha<input type="password" formControlName="confirmation" autocomplete="new-password" required /></label>
      @if (passwordMessage()) { <p [class.error]="passwordError()" role="alert">{{ passwordMessage() }}</p> }
      <button [disabled]="passwordForm.invalid || busy()">Alterar senha</button>
    </form>
  </section>
` })
export class CustomerSettings {
  private readonly api = inject(PersonalApi); private readonly destroyRef = inject(DestroyRef); private readonly router = inject(Router); private readonly fb = inject(FormBuilder);
  readonly auth = inject(CustomerAuth); readonly profile = signal<Profile | null>(null); readonly busy = signal(false);
  readonly nameMessage = signal(''); readonly nameError = signal(false); readonly passwordMessage = signal(''); readonly passwordError = signal(false);
  readonly profileForm = this.fb.nonNullable.group({ displayName: ['', [Validators.required, Validators.maxLength(120)]] });
  readonly passwordForm = this.fb.nonNullable.group({ newPassword: ['', [Validators.required, Validators.minLength(8), Validators.maxLength(72)]], confirmation: ['', Validators.required] });
  constructor() { this.api.profile().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({ next: profile => { this.profile.set(profile); this.profileForm.controls.displayName.setValue(profile.displayName); }, error: error => this.nameMessage.set(errorMessage(error)) }); }
  saveName() {
    if (this.profileForm.invalid || this.busy()) return; this.busy.set(true); this.nameMessage.set('');
    this.api.updateProfile(this.profileForm.getRawValue().displayName).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({ next: profile => { this.profile.set(profile); this.nameMessage.set('Nome cadastral atualizado. A conta financeira e os comprovantes mantêm o nome registrado na conta.'); this.nameError.set(false); this.busy.set(false); }, error: error => { this.nameMessage.set(errorMessage(error)); this.nameError.set(true); this.busy.set(false); } });
  }
  savePassword() {
    if (this.passwordForm.invalid || this.busy()) return;
    const { newPassword, confirmation } = this.passwordForm.getRawValue();
    if (newPassword !== confirmation) { this.passwordMessage.set('A confirmação não coincide com a nova senha.'); this.passwordError.set(true); return; }
    this.busy.set(true); this.passwordMessage.set('');
    this.api.changePassword(newPassword).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({ next: () => { this.passwordForm.reset(); this.auth.passwordChanged(newPassword); this.passwordMessage.set('Senha alterada com sucesso.'); this.passwordError.set(false); this.busy.set(false); void this.router.navigate(['/cliente/conta']); }, error: error => { this.passwordMessage.set(errorMessage(error)); this.passwordError.set(true); this.busy.set(false); } });
  }
}
