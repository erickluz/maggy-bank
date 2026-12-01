import { Component } from '@angular/core';
import { GeneratorPage } from './panel';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [GeneratorPage],
  template: `
    <header class="topbar"><span class="brand">Maggy Bank <span>Gerador</span></span></header>
    <div class="simulation">Ambiente de estudo · Dinheiro fictício</div>
    <main id="conteudo"><app-generator /></main>
  `,
})
export class App {}
