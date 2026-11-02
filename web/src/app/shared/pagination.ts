import { Component, input, output } from '@angular/core';

@Component({
  selector: 'app-pagination', standalone: true,
  template: `
    <div class="pagination" aria-label="Paginação">
      <span>{{ total() }} registros · Página {{ page() + 1 }}</span>
      <button class="secondary" [disabled]="busy() || page() === 0" (click)="change.emit(page() - 1)">Anterior</button>
      <button class="secondary" [disabled]="busy() || (page() + 1) * size() >= total()" (click)="change.emit(page() + 1)">Próxima</button>
    </div>`,
})
export class Pagination {
  readonly page = input(0);
  readonly size = input(20);
  readonly total = input(0);
  readonly busy = input(false);
  readonly change = output<number>();
}
