import { Component, inject, signal } from '@angular/core';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';

import { AuthService } from '../../core/services/auth.service';

@Component({
  selector: 'app-shell',
  imports: [RouterOutlet, RouterLink, RouterLinkActive],
  template: `
    <div class="min-h-dvh bg-stone-50 text-stone-900 md:flex">
      <!-- Sidebar escritorio -->
      <aside
        class="hidden md:flex md:w-64 md:flex-col md:border-r md:border-stone-200 md:bg-white md:px-4 md:py-6"
      >
        <div class="px-2">
          <div class="flex items-center gap-2.5">
            <span
              class="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-800 text-sm font-bold text-white"
              aria-hidden="true"
            >
              B
            </span>
            <div>
              <p class="text-lg font-bold tracking-tight text-stone-900 leading-none">Balanz</p>
              <p class="mt-0.5 text-xs text-stone-500">Cuentas claras</p>
            </div>
          </div>
        </div>

        <a
          routerLink="/expenses/new"
          class="mt-6 flex min-h-11 items-center justify-center gap-2 rounded-xl bg-emerald-800 px-3 text-sm font-semibold text-white shadow-xs transition hover:bg-emerald-900"
        >
          <svg class="h-4 w-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
            <path stroke-linecap="round" stroke-linejoin="round" d="M12 5v14m-7-7h14" />
          </svg>
          Registrar gasto
        </a>

        <nav class="mt-5 flex-1 space-y-1" aria-label="Navegación principal">
          <a
            routerLink="/dashboard"
            routerLinkActive="bg-emerald-50 text-emerald-900 font-semibold"
            class="flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm text-stone-700 transition hover:bg-stone-100"
          >
            <svg class="h-5 w-5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
              <path stroke-linecap="round" stroke-linejoin="round" d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1v-9.5Z" />
            </svg>
            Inicio
          </a>

          <a
            routerLink="/history"
            routerLinkActive="bg-emerald-50 text-emerald-900 font-semibold"
            class="flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm text-stone-700 transition hover:bg-stone-100"
          >
            <svg class="h-5 w-5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
              <path stroke-linecap="round" stroke-linejoin="round" d="M4 6h16M4 12h16M4 18h10" />
            </svg>
            Movimientos
          </a>

          <a
            routerLink="/stats"
            routerLinkActive="bg-emerald-50 text-emerald-900 font-semibold"
            class="flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm text-stone-700 transition hover:bg-stone-100"
          >
            <svg class="h-5 w-5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
              <path stroke-linecap="round" stroke-linejoin="round" d="M4 20h16M7 16v-5m5 5V6m5 10v-8" />
            </svg>
            Estadísticas
          </a>

          <a
            routerLink="/offsets"
            routerLinkActive="bg-emerald-50 text-emerald-900 font-semibold"
            class="flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm text-stone-700 transition hover:bg-stone-100"
          >
            <svg class="h-5 w-5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
              <path stroke-linecap="round" stroke-linejoin="round" d="M7 16V4m0 0L3 8m4-4 4 4m6 0v12m0 0 4-4m-4 4-4-4" />
            </svg>
            Cuadrar cuentas
          </a>

          <a
            routerLink="/recurring"
            routerLinkActive="bg-emerald-50 text-emerald-900 font-semibold"
            class="flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm text-stone-700 transition hover:bg-stone-100"
          >
            <svg class="h-5 w-5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
              <path stroke-linecap="round" stroke-linejoin="round" d="M4 12a8 8 0 0 1 13.66-5.66L20 8.5M20 4v4.5h-4.5M20 12a8 8 0 0 1-13.66 5.66L4 15.5M4 20v-4.5h4.5" />
            </svg>
            Recurrentes
          </a>

          <a
            routerLink="/calculator"
            routerLinkActive="bg-emerald-50 text-emerald-900 font-semibold"
            class="flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm text-stone-700 transition hover:bg-stone-100"
          >
            <svg class="h-5 w-5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
              <rect x="4" y="3" width="16" height="18" rx="2" />
              <path stroke-linecap="round" d="M8 7h8M8 12h2m4 0h2M8 16h2m4 0h2" />
            </svg>
            Calculadora privada
          </a>

          @if (authService.isAdmin()) {
            <a
              routerLink="/admin/users"
              routerLinkActive="bg-emerald-50 text-emerald-900 font-semibold"
              class="flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm text-stone-700 transition hover:bg-stone-100"
            >
              <svg class="h-5 w-5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
                <path stroke-linecap="round" stroke-linejoin="round" d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2m14-10a4 4 0 1 0-8 0 4 4 0 0 0 8 0Zm6 10v-2a4 4 0 0 0-3-3.87m-1-12a4 4 0 0 1 0 7.75" />
              </svg>
              Administración
            </a>
          }

          <a
            routerLink="/profile"
            routerLinkActive="bg-emerald-50 text-emerald-900 font-semibold"
            class="flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm text-stone-700 transition hover:bg-stone-100"
          >
            <svg class="h-5 w-5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
              <path stroke-linecap="round" stroke-linejoin="round" d="M20 21a8 8 0 0 0-16 0m8-10a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z" />
            </svg>
            Perfil y ajustes
          </a>
        </nav>

        @if (authService.user(); as user) {
          <div class="mt-auto border-t border-stone-200 pt-4">
            <div class="px-2">
              <p class="truncate text-sm font-semibold text-stone-900">{{ user.display_name }}</p>
              <p class="truncate text-xs text-stone-500">&#64;{{ user.username }}</p>
            </div>
            <button
              type="button"
              (click)="onLogout()"
              [disabled]="loggingOut()"
              class="mt-3 flex min-h-11 w-full items-center justify-center rounded-xl border border-stone-200 bg-stone-50 px-3 text-sm font-medium text-stone-700 transition hover:bg-stone-100 disabled:opacity-50 cursor-pointer"
            >
              {{ loggingOut() ? 'Saliendo…' : 'Cerrar sesión' }}
            </button>
          </div>
        }
      </aside>

      <!-- Contenedor principal -->
      <div class="flex min-h-dvh flex-1 flex-col">
        <!-- Encabezado móvil -->
        <header
          class="sticky top-0 z-20 flex items-center justify-between border-b border-stone-200 bg-white/95 px-4 py-3 backdrop-blur md:hidden"
        >
          <a routerLink="/dashboard" class="flex items-center gap-2">
            <span
              class="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-800 text-xs font-bold text-white"
              aria-hidden="true"
            >
              B
            </span>
            <span class="text-base font-bold tracking-tight text-stone-900">Balanz</span>
          </a>

          <div class="flex items-center gap-2">
            @if (authService.isAdmin()) {
              <a
                routerLink="/admin/users"
                routerLinkActive="bg-emerald-800 text-white"
                class="inline-flex min-h-8 items-center rounded-full border border-emerald-200 bg-emerald-50 px-3 text-xs font-semibold text-emerald-900"
              >
                Admin
              </a>
            } @else if (authService.user(); as user) {
              <span class="text-xs font-medium text-stone-500">&#64;{{ user.username }}</span>
            }
          </div>
        </header>

        <main class="mx-auto w-full max-w-4xl flex-1 px-4 py-6 pb-28 md:px-8 md:py-8 md:pb-8">
          <router-outlet />
        </main>
      </div>

      <!-- Navegación inferior móvil -->
      <nav
        class="fixed inset-x-0 bottom-0 z-30 border-t border-stone-200 bg-white/95 backdrop-blur md:hidden"
        aria-label="Navegación móvil"
      >
        <div class="mx-auto grid max-w-md grid-cols-5 items-center">
          <a
            routerLink="/dashboard"
            routerLinkActive="text-emerald-800 font-semibold"
            class="flex min-h-16 flex-col items-center justify-center gap-1 text-[11px] text-stone-500"
          >
            <svg class="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
              <path stroke-linecap="round" stroke-linejoin="round" d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1v-9.5Z" />
            </svg>
            Inicio
          </a>

          <a
            routerLink="/history"
            routerLinkActive="text-emerald-800 font-semibold"
            class="flex min-h-16 flex-col items-center justify-center gap-1 text-[11px] text-stone-500"
          >
            <svg class="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
              <path stroke-linecap="round" stroke-linejoin="round" d="M4 6h16M4 12h16M4 18h10" />
            </svg>
            Movimientos
          </a>

          <a
            routerLink="/expenses/new"
            routerLinkActive="ring-2 ring-emerald-700/30"
            class="mx-auto my-2 flex h-11 w-12 items-center justify-center rounded-2xl bg-emerald-800 text-white shadow-sm transition hover:bg-emerald-900"
            aria-label="Registrar gasto"
          >
            <svg class="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4">
              <path stroke-linecap="round" stroke-linejoin="round" d="M12 5v14m-7-7h14" />
            </svg>
          </a>

          <a
            routerLink="/stats"
            routerLinkActive="text-emerald-800 font-semibold"
            class="flex min-h-16 flex-col items-center justify-center gap-1 text-[11px] text-stone-500"
          >
            <svg class="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
              <path stroke-linecap="round" stroke-linejoin="round" d="M4 20h16M7 16v-5m5 5V6m5 10v-8" />
            </svg>
            Estadísticas
          </a>

          <a
            routerLink="/profile"
            routerLinkActive="text-emerald-800 font-semibold"
            class="flex min-h-16 flex-col items-center justify-center gap-1 text-[11px] text-stone-500"
          >
            <svg class="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
              <path stroke-linecap="round" stroke-linejoin="round" d="M20 21a8 8 0 0 0-16 0m8-10a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z" />
            </svg>
            Ajustes
          </a>
        </div>
      </nav>
    </div>
  `,
})
export class AppShellComponent {
  protected readonly authService = inject(AuthService);
  private readonly router = inject(Router);
  protected readonly loggingOut = signal(false);

  protected onLogout(): void {
    this.loggingOut.set(true);
    this.authService.logout().subscribe({
      next: () => {
        this.loggingOut.set(false);
        void this.router.navigate(['/login']);
      },
      error: () => {
        this.loggingOut.set(false);
        void this.router.navigate(['/login']);
      },
    });
  }
}
