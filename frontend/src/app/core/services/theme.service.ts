import { DOCUMENT } from '@angular/common';
import { Injectable, computed, inject, signal } from '@angular/core';

export type BalanzTheme = 'light' | 'dark';

const THEME_STORAGE_KEY = 'balanz_theme';

@Injectable({ providedIn: 'root' })
export class ThemeService {
  private readonly document = inject(DOCUMENT);
  private readonly _theme = signal<BalanzTheme>(this.resolveInitialTheme());

  readonly theme = this._theme.asReadonly();
  readonly isDark = computed(() => this._theme() === 'dark');

  constructor() {
    this.applyToDom(this._theme());
  }

  setTheme(next: BalanzTheme): void {
    this._theme.set(next);
    this.applyToDom(next);
    this.persist(next);
  }

  toggle(): void {
    this.setTheme(this._theme() === 'dark' ? 'light' : 'dark');
  }

  private resolveInitialTheme(): BalanzTheme {
    try {
      const saved = this.document.defaultView?.localStorage?.getItem(THEME_STORAGE_KEY);
      if (saved === 'dark' || saved === 'light') {
        return saved;
      }
      const attr = this.document.documentElement?.getAttribute('data-theme');
      if (attr === 'dark' || attr === 'light') {
        return attr;
      }
      if (this.document.defaultView?.matchMedia?.('(prefers-color-scheme: dark)').matches) {
        return 'dark';
      }
    } catch {
      // Fallback safely in restricted storage environments
    }
    return 'light';
  }

  private applyToDom(theme: BalanzTheme): void {
    const root = this.document.documentElement;
    if (!root) {
      return;
    }
    root.setAttribute('data-theme', theme);
    root.classList.toggle('dark', theme === 'dark');
  }

  private persist(theme: BalanzTheme): void {
    try {
      this.document.defaultView?.localStorage?.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // Ignore storage quota / privacy mode errors
    }
  }
}
