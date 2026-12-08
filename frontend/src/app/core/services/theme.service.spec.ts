import { DOCUMENT } from '@angular/common';
import { TestBed } from '@angular/core/testing';

import { ThemeService } from './theme.service';

describe('ThemeService', () => {
  beforeEach(() => {
    localStorage.removeItem('balanz_theme');
    document.documentElement.removeAttribute('data-theme');
    document.documentElement.classList.remove('dark');
  });

  it('toggles between light and dark themes and updates root attributes', () => {
    const service = TestBed.inject(ThemeService);
    const doc = TestBed.inject(DOCUMENT);

    service.setTheme('dark');
    expect(service.theme()).toBe('dark');
    expect(service.isDark()).toBe(true);
    expect(doc.documentElement.getAttribute('data-theme')).toBe('dark');
    expect(doc.documentElement.classList.contains('dark')).toBe(true);
    expect(localStorage.getItem('balanz_theme')).toBe('dark');

    service.toggle();
    expect(service.theme()).toBe('light');
    expect(service.isDark()).toBe(false);
    expect(doc.documentElement.getAttribute('data-theme')).toBe('light');
    expect(doc.documentElement.classList.contains('dark')).toBe(false);
    expect(localStorage.getItem('balanz_theme')).toBe('light');
  });
});
