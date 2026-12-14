import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';

import { AuthService } from '../../core/services/auth.service';
import { AppShellComponent } from './app-shell.component';

describe('AppShellComponent', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [AppShellComponent],
      providers: [
        provideRouter([]),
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
});
