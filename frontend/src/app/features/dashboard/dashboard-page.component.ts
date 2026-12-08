import { Component, OnInit, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';

import { AuthService } from '../../core/services/auth.service';
import { HealthResponse, HealthService } from '../../core/services/health.service';

@Component({
  selector: 'app-dashboard-page',
  imports: [RouterLink],
  template: `
    <div class="space-y-6">
      <header class="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p class="text-xs font-semibold uppercase tracking-wider text-emerald-700">Resumen personal</p>
          <h1 class="mt-1 text-2xl font-bold tracking-tight text-stone-900">
            Hola, {{ authService.user()?.display_name }}
          </h1>
          <p class="mt-0.5 text-sm text-stone-600">Tu sesión está activa y protegida en Balanz.</p>
        </div>

        @if (health(); as h) {
          <span
            class="inline-flex w-fit items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium"
            [class.border-emerald-200]="h.status === 'ok'"
            [class.bg-emerald-50]="h.status === 'ok'"
            [class.text-emerald-800]="h.status === 'ok'"
            [class.border-amber-200]="h.status !== 'ok'"
            [class.bg-amber-50]="h.status !== 'ok'"
            [class.text-amber-800]="h.status !== 'ok'"
          >
            <span
              class="h-2 w-2 rounded-full"
              [class.bg-emerald-600]="h.status === 'ok'"
              [class.bg-amber-500]="h.status !== 'ok'"
            ></span>
            API {{ h.environment }} · BD {{ h.database }}
          </span>
        }
      </header>

      <section class="grid grid-cols-1 gap-4 sm:grid-cols-3" aria-label="Indicadores principales">
        <article class="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs">
          <p class="text-xs font-medium uppercase tracking-wide text-stone-500">Te deben</p>
          <p class="mt-2 text-2xl font-bold tabular-nums text-emerald-800">USD 0.00</p>
          <p class="mt-1 text-xs text-stone-500">Solo abonos confirmados</p>
        </article>

        <article class="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs">
          <p class="text-xs font-medium uppercase tracking-wide text-stone-500">Debes</p>
          <p class="mt-2 text-2xl font-bold tabular-nums text-stone-900">USD 0.00</p>
          <p class="mt-1 text-xs text-stone-500">Saldo pendiente total</p>
        </article>

        <article class="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs">
          <p class="text-xs font-medium uppercase tracking-wide text-stone-500">Por confirmar</p>
          <p class="mt-2 text-2xl font-bold tabular-nums text-stone-900">0</p>
          <p class="mt-1 text-xs text-stone-500">Abonos recibidos pendientes</p>
        </article>
      </section>

      <section class="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs sm:p-6">
        <h2 class="text-base font-semibold text-stone-900">Próximos módulos</h2>
        <p class="mt-1 text-sm text-stone-600">
          La base de cuentas y sesiones de la Fase 1 ya está operativa. El registro de gastos individuales,
          participantes invitados y deudas se habilitará en la Fase 2.
        </p>

        <div class="mt-4 flex flex-wrap gap-3">
          <a
            routerLink="/profile"
            class="inline-flex min-h-11 items-center rounded-xl border border-stone-300 bg-white px-4 text-sm font-medium text-stone-800 transition hover:bg-stone-50"
          >
            Gestionar mi perfil
          </a>

          @if (authService.isAdmin()) {
            <a
              routerLink="/admin/users"
              class="inline-flex min-h-11 items-center rounded-xl bg-emerald-800 px-4 text-sm font-semibold text-white transition hover:bg-emerald-900"
            >
              Administrar usuarios
            </a>
          }
        </div>
      </section>
    </div>
  `,
})
export class DashboardPageComponent implements OnInit {
  protected readonly authService = inject(AuthService);
  private readonly healthService = inject(HealthService);
  protected readonly health = signal<HealthResponse | null>(null);

  ngOnInit(): void {
    this.healthService.checkHealth().subscribe({
      next: (res) => this.health.set(res),
      error: () => this.health.set(null),
    });
  }
}
