import { Component, Injectable, inject, signal } from '@angular/core';

export type ThemeMode = 'light' | 'dark';

@Injectable({ providedIn: 'root' })
export class Theme {
  readonly mode = signal<ThemeMode>('light');

  constructor() {
    const saved = localStorage.getItem('maggy-theme');
    const mode: ThemeMode = saved === 'dark' || saved === 'light'
      ? saved
      : (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
    this.apply(mode, false);
  }

  toggle() { this.apply(this.mode() === 'dark' ? 'light' : 'dark', true); }

  private apply(mode: ThemeMode, persist: boolean) {
    this.mode.set(mode);
    document.documentElement.dataset.theme = mode;
    document.documentElement.style.colorScheme = mode;
    if (persist) localStorage.setItem('maggy-theme', mode);
  }
}

@Component({
  selector: 'app-theme-toggle',
  standalone: true,
  template: `<button type="button" class="secondary theme-toggle" (click)="theme.toggle()" [attr.aria-pressed]="theme.mode() === 'dark'">{{ theme.mode() === 'dark' ? 'Tema claro' : 'Tema escuro' }}</button>`,
})
export class ThemeToggle {
  readonly theme = inject(Theme);
}
