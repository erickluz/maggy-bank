import { Component } from '@angular/core';
import { GeneratorPage } from './panel';
import { ThemeToggle } from './theme';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [GeneratorPage, ThemeToggle],
  template: `
    <header class="topbar"><span class="brand">Maggy Bank <span>Gerador</span></span><app-theme-toggle /></header>
    <div class="simulation">Ambiente de estudo · Dinheiro fictício</div>
    <main id="conteudo"><app-generator /></main>
  `,
})
export class App {}
