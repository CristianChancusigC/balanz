import { Component, OnInit, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';

import { DashboardResponse } from '../../core/models/finance.model';
import { AuthService } from '../../core/services/auth.service';
import { FinanceService } from '../../core/services/finance.service';
import { MoneyPipe } from '../../shared/pipes/money.pipe';

@Component({
  selector: 'app-dashboard-page',
  imports: [RouterLink, MoneyPipe],
  template: `
    <div class="space-y-6">
      <header class="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p class="text-xs font-semibold uppercase tracking-wider text-emerald-700">Tu balance</p>
          <h1 class="mt-1 text-2xl font-bold tracking-tight text-stone-900">
            Hola, {{ authService.user()?.display_name }}
          </h1>
          <p class="mt-0.5 text-sm text-stone-600">
            Saldos calculados únicamente con abonos confirmados.
          </p>
        </div>

        <a
          routerLink="/expenses/new"
          class="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-emerald-800 px-4 text-sm font-semibold text-white shadow-xs transition hover:bg-emerald-900"
        >
          <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
            <path stroke-linecap="round" stroke-linejoin="round" d="M12 5v14m-7-7h14" />
          </svg>
          Registrar gasto
        </a>
      </header>

      @if (error(); as err) {
        <div role="alert" class="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {{ err }}
        </div>
      }

      @if (loading()) {
        <div class="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div class="h-28 animate-pulse rounded-2xl border border-stone-200 bg-white"></div>
          <div class="h-28 animate-pulse rounded-2xl border border-stone-200 bg-white"></div>
          <div class="h-28 animate-pulse rounded-2xl border border-stone-200 bg-white"></div>
        </div>
      } @else if (dashboard(); as data) {
        <section class="grid grid-cols-1 gap-4 sm:grid-cols-3" aria-label="Resumen de saldos">
          <article class="rounded-2xl border border-emerald-200/80 bg-white p-5 shadow-xs">
            <p class="text-xs font-medium uppercase tracking-wide text-stone-500">Te deben</p>
            <p class="mt-2 text-2xl font-bold tabular-nums text-emerald-800">
              {{ data.owed_to_me_total | money: data.currency }}
            </p>
            <p class="mt-1 text-xs text-stone-500">Saldo pendiente a tu favor</p>
          </article>

          <article class="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs">
            <p class="text-xs font-medium uppercase tracking-wide text-stone-500">Debes</p>
            <p
              class="mt-2 text-2xl font-bold tabular-nums"
              [class.text-rose-700]="asNumber(data.i_owe_total) > 0"
              [class.text-stone-900]="asNumber(data.i_owe_total) === 0"
            >
              {{ data.i_owe_total | money: data.currency }}
            </p>
            <p class="mt-1 text-xs text-stone-500">Saldo pendiente por pagar</p>
          </article>

          <article class="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs">
            <p class="text-xs font-medium uppercase tracking-wide text-stone-500">Abonos por confirmar</p>
            <p class="mt-2 text-2xl font-bold tabular-nums text-stone-900">
              {{ data.pending_confirmations_count }}
            </p>
            <p class="mt-1 text-xs text-stone-500">Pagos recibidos pendientes</p>
          </article>
        </section>

        <section class="space-y-3" aria-label="Movimientos recientes">
          <div class="flex items-center justify-between">
            <h2 class="text-base font-semibold text-stone-900">Movimientos recientes</h2>
            <a
              routerLink="/history"
              class="text-sm font-medium text-emerald-800 hover:underline"
            >
              Ver todos
            </a>
          </div>

          @if (data.recent_debts.length === 0) {
            <div class="rounded-2xl border border-dashed border-stone-300 bg-white p-8 text-center">
              <p class="text-sm font-medium text-stone-800">Aún no tienes movimientos registrados.</p>
              <p class="mt-1 text-sm text-stone-500">
                Registra un gasto entre personas para empezar a llevar tus cuentas claras.
              </p>
              <a
                routerLink="/expenses/new"
                class="mt-4 inline-flex min-h-11 items-center rounded-xl bg-emerald-800 px-4 text-sm font-semibold text-white transition hover:bg-emerald-900"
              >
                Registrar primer gasto
              </a>
            </div>
          } @else {
            <div class="space-y-2.5">
              @for (item of data.recent_debts; track item.id) {
                <a
                  [routerLink]="['/debts', item.id]"
                  class="block rounded-2xl border border-stone-200 bg-white p-4 shadow-xs transition hover:border-emerald-300 hover:bg-emerald-50/20"
                >
                  <div class="flex items-start justify-between gap-3">
                    <div class="min-w-0">
                      <div class="flex flex-wrap items-center gap-2">
                        <h3 class="truncate text-sm font-semibold text-stone-900">
                          {{ item.expense_title }}
                        </h3>
                        @if (item.counterparty.is_guest_unlinked) {
                          <span class="inline-flex rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-900">
                            Invitado
                          </span>
                        }
                        @if (item.status === 'cancelled') {
                          <span class="inline-flex rounded-full bg-stone-200 px-2 py-0.5 text-[11px] font-medium text-stone-700">
                            Cancelado
                          </span>
                        } @else if (item.status === 'settled') {
                          <span class="inline-flex rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-medium text-emerald-900">
                            Saldada
                          </span>
                        }
                      </div>
                      <p class="mt-1 text-xs text-stone-600">
                        {{ item.direction === 'owed_to_me' ? 'Te debe' : 'Le debes a' }}
                        <strong class="font-medium text-stone-800">{{ item.counterparty.current_display_name }}</strong>
                        · {{ item.expense_date }}
                      </p>
                    </div>

                    <div class="shrink-0 text-right">
                      <p
                        class="text-sm font-bold tabular-nums"
                        [class.text-stone-400]="item.status === 'cancelled'"
                        [class.line-through]="item.status === 'cancelled'"
                        [class.text-emerald-800]="item.status !== 'cancelled' && item.direction === 'owed_to_me'"
                        [class.text-rose-700]="item.status !== 'cancelled' && item.direction === 'i_owe'"
                      >
                        {{ (item.status === 'cancelled' ? item.original_amount : item.remaining_amount) | money: item.currency }}
                      </p>
                      @if (asNumber(item.pending_amount) > 0) {
                        <p class="mt-0.5 text-[11px] text-amber-700">
                          {{ item.pending_amount | money: item.currency }} por confirmar
                        </p>
                      }
                    </div>
                  </div>
                </a>
              }
            </div>
          }
        </section>
      }
    </div>
  `,
})
export class DashboardPageComponent implements OnInit {
  protected readonly authService = inject(AuthService);
  private readonly financeService = inject(FinanceService);

  protected readonly loading = signal(true);
  protected readonly dashboard = signal<DashboardResponse | null>(null);
  protected readonly error = signal<string | null>(null);

  ngOnInit(): void {
    this.loadDashboard();
  }

  protected asNumber(value: string): number {
    return Number.parseFloat(value) || 0;
  }

  private loadDashboard(): void {
    this.loading.set(true);
    this.error.set(null);

    this.financeService.getDashboard().subscribe({
      next: (res) => {
        this.dashboard.set(res);
        this.loading.set(false);
      },
      error: () => {
        this.error.set('No se pudo cargar tu resumen de balances.');
        this.loading.set(false);
      },
    });
  }
}
