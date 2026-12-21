import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { of } from 'rxjs';

import { AuthService } from '../../core/services/auth.service';
import { AppShellComponent } from './app-shell.component';

@Component({ template: '' })
class DummyRouteComponent {}

describe('AppShellComponent', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [AppShellComponent],
      providers: [
        provideRouter([
          { path: 'dashboard', component: DummyRouteComponent },
          { path: 'history', component: DummyRouteComponent },
          { path: 'stats', component: DummyRouteComponent },
          { path: 'offsets', component: DummyRouteComponent },
        ]),
        {
          provide: AuthService,
          useValue: {
            user: signal({
              id: 'u-1',
              email: 'admin@balanz.local',
              username: 'admin',
              display_name: 'Admin Balanz',
              role: 'admin',
              is_active: true,
              created_at: '2026-12-08T10:00:00Z',
            }),
            isAdmin: signal(true),
            isManager: signal(false),
            canManageUsers: signal(true),
            logout: () => of({ detail: 'Sesión cerrada' }),
          },
        },
      ],
    }).compileComponents();
  });

  it('opens and closes the mobile More bottom sheet with all tools and settings', () => {
    const fixture = TestBed.createComponent(AppShellComponent);
    fixture.detectChanges();

    const host = fixture.nativeElement as HTMLElement;
    expect(host.querySelector('[role="dialog"]')).toBeNull();

    const moreBtn = host.querySelector(
      'button[aria-label="Abrir más opciones"]',
    ) as HTMLButtonElement | null;
    expect(moreBtn).not.toBeNull();
    moreBtn?.click();
    fixture.detectChanges();

    const dialog = host.querySelector('[role="dialog"]');
    expect(dialog).not.toBeNull();
    const dialogText = dialog?.textContent ?? '';
    expect(dialogText).toContain('Cuadrar cuentas');
    expect(dialogText).toContain('Gastos recurrentes');
    expect(dialogText).toContain('Calculadora privada');
    expect(dialogText).toContain('Perfil y configuraciones');
    expect(dialogText).toContain('Administración');

    const closeBtn = host.querySelector(
      'button[aria-label="Cerrar menú"]',
    ) as HTMLButtonElement | null;
    closeBtn?.click();
    fixture.detectChanges();
    expect(host.querySelector('[role="dialog"]')).toBeNull();
  });

  it('marks active mobile tab cleanly without conflicting inactive classes and highlights More routes', async () => {
    const router = TestBed.inject(Router);
    const fixture = TestBed.createComponent(AppShellComponent);
    fixture.detectChanges();

    await router.navigateByUrl('/history');
    fixture.detectChanges();

    const host = fixture.nativeElement as HTMLElement;
    const mobileNav = host.querySelector('nav[aria-label="Navegación móvil"]') as HTMLElement;
    const historyLink = mobileNav.querySelector('a[href="/history"]') as HTMLElement;
    const dashboardLink = mobileNav.querySelector('a[href="/dashboard"]') as HTMLElement;

    expect(historyLink.getAttribute('aria-current')).toBe('page');
    expect(historyLink.className).toContain('text-emerald-700');
    expect(historyLink.className).not.toContain('text-stone-500');
    expect(dashboardLink.getAttribute('aria-current')).toBeNull();
    expect(dashboardLink.className).toContain('text-stone-500');

    // Navigating to a route inside "Más" activates the Más button and marks the item as "Actual"
    await router.navigateByUrl('/offsets');
    fixture.detectChanges();

    const moreBtn = mobileNav.querySelector(
      'button[aria-label="Abrir más opciones"]',
    ) as HTMLButtonElement;
    expect(moreBtn.getAttribute('aria-current')).toBe('page');
    expect(moreBtn.className).toContain('text-emerald-700');
    expect(moreBtn.className).not.toContain('text-stone-500');

    moreBtn.click();
    fixture.detectChanges();
    const activeSheetItem = host.querySelector(
      'nav[aria-label="Herramientas adicionales"] a[aria-current="page"]',
    );
    expect(activeSheetItem?.textContent).toContain('Cuadrar cuentas');
    expect(activeSheetItem?.textContent).toContain('Actual');
  });
});
