import { Component, inject } from '@angular/core';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { CustomerAuth, PendingTransfer } from '../../core/personal';
import { ThemeToggle } from '../../core/theme';

@Component({
  standalone: true, imports: [RouterLink, RouterLinkActive, RouterOutlet, ThemeToggle],
  template: `<header class="topbar"><a class="brand" routerLink="/cliente/conta">Maggy Bank <span>Área do cliente</span></a>
    <div class="session"><app-theme-toggle /><button class="secondary" (click)="logout()">Sair</button></div></header>
    <div class="simulation">Ambiente de estudo · Clientes e dinheiro fictícios</div>
    <div class="workspace"><nav aria-label="Menu do cliente">
      <a routerLink="/cliente/conta" routerLinkActive="active">Minha conta</a>
      <a routerLink="/cliente/extrato" routerLinkActive="active">Extrato</a>
       <a routerLink="/cliente/transferir" routerLinkActive="active">Transferir</a>
       <a routerLink="/cliente/configuracoes" routerLinkActive="active">Configurações</a>
    </nav><main id="conteudo">
      @if (pending.attempt() && pending.attempt()?.customerId === auth.customerId()) {
        <p class="notice">Há uma transferência pendente de confirmação. <a routerLink="/cliente/transferir">Consultar ou retomar</a>.</p>
      }
      <router-outlet />
    </main></div>`,
})
export class CustomerLayout {
  readonly auth = inject(CustomerAuth);
  readonly pending = inject(PendingTransfer);
  private readonly router = inject(Router);
  logout() {
    if (this.pending.attempt() && !window.confirm('Há uma transferência pendente. Entre novamente nesta aba para retomá-la. Deseja sair?')) return;
    this.auth.logout(); void this.router.navigate(['/cliente/login']);
  }
}
