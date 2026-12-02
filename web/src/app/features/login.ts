import { Component, DestroyRef, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Auth } from '../core/auth';
import { errorMessage } from '../core/api';
import { ThemeToggle } from '../core/theme';

@Component({
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink, ThemeToggle],
  template: `
    <main class="login-page"><section class="login-card">
      <app-theme-toggle />
      <p class="eyebrow">MAGGY BANK · AMBIENTE FICTÍCIO</p><h1>Gerenciamento</h1>
      <p>Entre com seu acesso administrativo.</p>
      <form [formGroup]="form" (ngSubmit)="login()">
        <label>Usuário<input formControlName="username" autocomplete="username" maxlength="60" required /></label>
        <label>Senha<input type="password" formControlName="password" autocomplete="current-password" required /></label>
        @if (error()) { <p class="error" role="alert">{{ error() }}</p> }
        <button [disabled]="form.invalid || busy()">{{ busy() ? 'Entrando…' : 'Entrar' }}</button>
      </form>
      <p class="muted">O acesso não é mantido após recarregar a página. Usuários são provisionados fora desta interface.</p>
      <p><a routerLink="/cliente/login">Acesso do cliente</a></p>
    </section></main>`,
})
export class LoginPage {
  private readonly auth = inject(Auth);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  readonly busy = signal(false);
  readonly error = signal('');
  readonly form = inject(FormBuilder).nonNullable.group({ username: ['', Validators.required], password: ['', Validators.required] });

  login() {
    if (this.form.invalid || this.busy()) return;
    this.busy.set(true); this.error.set('');
    const { username, password } = this.form.getRawValue();
    this.auth.login(username.trim(), password).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => { this.form.controls.password.reset(); void this.router.navigate(['/gerenciamento/clientes']); },
      error: error => { this.form.controls.password.reset(); this.error.set(errorMessage(error)); this.busy.set(false); },
    });
  }
}
