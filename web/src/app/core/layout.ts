import { Component, inject } from '@angular/core';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { Auth } from './auth';
import { ThemeToggle } from './theme';

@Component({
  standalone: true,
  imports: [RouterLink, RouterLinkActive, RouterOutlet, ThemeToggle],
  template: `
    <header class="topbar"><a class="brand" routerLink="/gerenciamento/clientes">Maggy Bank <span>Gerenciamento</span></a>
      <div class="session"><span>{{ auth.user()?.displayName }}</span><app-theme-toggle /><button class="secondary" (click)="logout()">Sair</button></div>
    </header>
    <div class="simulation">Ambiente de estudo · Clientes e dinheiro fictícios</div>
    <div class="workspace">
      <nav aria-label="Menu principal">
        <a routerLink="/gerenciamento/clientes" routerLinkActive="active">Clientes</a>
        <a routerLink="/gerenciamento/transacoes" routerLinkActive="active">Transações</a>
      </nav>
      <main id="conteudo"><router-outlet /></main>
    </div>`,
})
export class ManagementLayout {
  readonly auth = inject(Auth);
  private readonly router = inject(Router);
  logout() { this.auth.logout(); void this.router.navigate(['/login']); }
}
