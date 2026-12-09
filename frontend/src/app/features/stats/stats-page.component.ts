import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';

import { PersonalStatsResponse } from '../../core/models/finance.model';
import { FinanceService } from '../../core/services/finance.service';
import { PrivacyService } from '../../core/services/privacy.service';
import { MoneyPipe } from '../../shared/pipes/money.pipe';

type StatsPreset = 'all' | 'this_month' | 'last_30' | 'last_180' | 'custom';

@Component({
  selector: 'app-stats-page',
  imports: [RouterLink, MoneyPipe],
  template: `
    <div class="space-y-6">
      <header class="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p class="text-xs font-semibold uppercase tracking-wider text-emerald-700">Resumen analítico</p>
          <h1 class="mt-1 text-2xl font-bold tracking-tight text-stone-900">Estadísticas personales</h1>
          <p class="mt-0.5 text-sm text-stone-600">
            Distingue entre lo que desembolsaste y tu gasto personal real (tu cuota).
          </p>
        </div>

        <div class="flex flex-wrap items-center gap-2">
          <button
            type="button"
            (click)="privacyService.toggle()"
            [attr.aria-pressed]="privacyService.hideBalances()"
            [attr.aria-label]="privacyService.hideBalances() ? 'Mostrar montos' : 'Ocultar montos'"
            class="inline-flex min-h-10 items-center justify-center gap-2 rounded-xl border border-stone-300 bg-white px-3 text-xs font-semibold text-stone-700 hover:bg-stone-50 cursor-pointer"
          >
            @if (privacyService.hideBalances()) {
              <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path stroke-linecap="round" stroke-linejoin="round" d="M3 3l18 18M10.58 10.58a2 2 0 1 0 2.83 2.83M9.88 5.09A10.45 10.45 0 0 1 12 4.5c5.25 0 9.27 3.74 10.5 7.5a11.73 11.73 0 0 1-3.09 4.74M6.61 6.61A11.75 11.75 0 0 0 1.5 12c1.23 3.76 5.25 7.5 10.5 7.5 1.72 0 3.34-.4 4.78-1.1" />
              </svg>
              Mostrar saldos
            } @else {
              <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path stroke-linecap="round" stroke-linejoin="round" d="M1.5 12C2.73 8.24 6.75 4.5 12 4.5s9.27 3.74 10.5 7.5c-1.23 3.76-5.25 7.5-10.5 7.5S2.73 15.76 1.5 12Z" />
                <circle cx="12" cy="12" r="3" />
              </svg>
              Ocultar saldos
            }
          </button>

          <a
            routerLink="/history"
            class="inline-flex min-h-10 items-center justify-center rounded-xl border border-stone-300 bg-white px-4 text-xs font-semibold text-stone-700 hover:bg-stone-50"
          >
            Ver movimientos
          </a>
        </div>
      </header>

      <!-- Selector de período -->
      <section class="rounded-2xl border border-stone-200 bg-white p-4 shadow-xs space-y-3" aria-label="Filtro de período">
        <div class="flex flex-wrap gap-1.5" role="group" aria-label="Períodos rápidos">
          @for (p of presets; track p.value) {
            <button
              type="button"
              (click)="selectPreset(p.value)"
              [attr.aria-pressed]="preset() === p.value"
              [class.bg-emerald-800]="preset() === p.value"
              [class.text-white]="preset() === p.value"
              class="min-h-9 rounded-xl border border-stone-200 bg-stone-50 px-3 text-xs font-semibold text-stone-700 transition cursor-pointer"
            >
              {{ p.label }}
            </button>
          }
        </div>

        <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label for="stats_from" class="block text-xs font-medium text-stone-600">Desde</label>
            <input
              id="stats_from"
              type="date"
              [value]="dateFrom()"
              (change)="onDateFromChange($event)"
              class="mt-1 min-h-10 w-full rounded-xl border border-stone-300 px-3 text-sm"
            />
          </div>
          <div>
            <label for="stats_to" class="block text-xs font-medium text-stone-600">Hasta</label>
            <input
              id="stats_to"
              type="date"
              [value]="dateTo()"
              (change)="onDateToChange($event)"
              class="mt-1 min-h-10 w-full rounded-xl border border-stone-300 px-3 text-sm"
            />
          </div>
        </div>
      </section>

      @if (error(); as err) {
        <div role="alert" class="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {{ err }}
        </div>
      }

      @if (loading()) {
        <div class="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div class="h-28 animate-pulse rounded-2xl border border-stone-200 bg-white"></div>
          <div class="h-28 animate-pulse rounded-2xl border border-stone-200 bg-white"></div>
          <div class="h-28 animate-pulse rounded-2xl border border-stone-200 bg-white"></div>
          <div class="h-28 animate-pulse rounded-2xl border border-stone-200 bg-white"></div>
        </div>
      } @else if (stats(); as data) {
        <!-- Indicadores principales -->
        <section class="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4" aria-label="Indicadores financieros">
          <article class="rounded-2xl border border-emerald-200/80 bg-white p-5 shadow-xs">
            <p class="text-xs font-medium uppercase tracking-wide text-stone-500">Tu gasto real</p>
            <p class="mt-2 text-2xl font-bold tabular-nums text-emerald-800">
              {{ data.total_personal_share | money: data.currency }}
            </p>
            <p class="mt-1 text-xs text-stone-500">Cuota que te correspondió en el período</p>
          </article>

          <article class="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs">
            <p class="text-xs font-medium uppercase tracking-wide text-stone-500">Pagado por ti</p>
            <p class="mt-2 text-2xl font-bold tabular-nums text-stone-900">
              {{ data.total_paid_amount | money: data.currency }}
            </p>
            <p class="mt-1 text-xs text-stone-500">Desembolso total (incluye aportes por otros)</p>
          </article>

          <article class="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs">
            <p class="text-xs font-medium uppercase tracking-wide text-stone-500">Abonos confirmados</p>
            <p class="mt-2 text-2xl font-bold tabular-nums text-stone-900">
              {{ data.confirmed_payments_total | money: data.currency }}
            </p>
            <p class="mt-1 text-xs text-stone-500">
              Recibidos {{ data.confirmed_payments_received | money: data.currency }} · Enviados
              {{ data.confirmed_payments_sent | money: data.currency }}
            </p>
          </article>

          <article class="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs">
            <p class="text-xs font-medium uppercase tracking-wide text-stone-500">Actividad</p>
            <p class="mt-2 text-2xl font-bold tabular-nums text-stone-900">
              {{ data.group_outings_count }}
              <span class="text-sm font-medium text-stone-500">
                {{ data.group_outings_count === 1 ? 'salida' : 'salidas' }}
              </span>
            </p>
            <p class="mt-1 text-xs text-stone-500">
              y {{ data.individual_expenses_count }}
              {{ data.individual_expenses_count === 1 ? 'gasto individual' : 'gastos individuales' }}
            </p>
          </article>
        </section>

        <!-- Saldos abiertos actuales -->
        <section class="grid grid-cols-1 gap-4 sm:grid-cols-3" aria-label="Saldos actuales">
          <a
            routerLink="/history"
            [queryParams]="{ direction: 'owed_to_me', status: 'open' }"
            class="rounded-2xl border border-emerald-200/80 bg-white p-4 shadow-xs transition hover:border-emerald-400"
          >
            <p class="text-xs font-medium text-stone-500">Te deben actualmente</p>
            <p class="mt-1 text-xl font-bold tabular-nums text-emerald-800">
              {{ data.owed_to_me_total | money: data.currency: true }}
            </p>
          </a>
          <a
            routerLink="/history"
            [queryParams]="{ direction: 'i_owe', status: 'open' }"
            class="rounded-2xl border border-stone-200 bg-white p-4 shadow-xs transition hover:border-rose-700/40"
          >
            <p class="text-xs font-medium text-stone-500">Debes actualmente</p>
            <p class="mt-1 text-xl font-bold tabular-nums text-rose-700">
              {{ data.i_owe_total | money: data.currency: true }}
            </p>
          </a>
          <article class="rounded-2xl border border-stone-200 bg-white p-4 shadow-xs">
            <p class="text-xs font-medium text-stone-500">Balance neto</p>
            <p
              class="mt-1 text-xl font-bold tabular-nums"
              [class.text-emerald-800]="asNumber(data.net_balance) >= 0"
              [class.text-rose-700]="asNumber(data.net_balance) < 0"
            >
              {{ !privacyService.hideBalances() && asNumber(data.net_balance) > 0 ? '+' : '' }}{{ data.net_balance | money: data.currency: true }}
            </p>
          </article>
        </section>

        <!-- Gasto personal por mes -->
        <section class="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs space-y-4">
          <div>
            <h2 class="text-base font-semibold text-stone-900">Gasto personal por mes</h2>
            <p class="text-xs text-stone-500">
              Comparación entre tu cuota real y el total desembolsado cada mes.
            </p>
          </div>

          @if (data.monthly_spending.length === 0) {
            <p class="rounded-xl border border-dashed border-stone-200 p-6 text-center text-sm text-stone-500">
              No hay gastos registrados en este período.
            </p>
          } @else {
            <div class="space-y-3">
              @for (item of data.monthly_spending; track item.month) {
                <div class="space-y-1.5">
                  <div class="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span class="font-semibold text-stone-800">
                      {{ item.month }}
                      <span class="font-normal text-stone-500">
                        ({{ item.expenses_count }} {{ item.expenses_count === 1 ? 'movimiento' : 'movimientos' }})
                      </span>
                    </span>
                    <span class="tabular-nums text-stone-600">
                      Tu gasto: <strong class="text-emerald-800">{{ item.personal_share | money: data.currency }}</strong>
                      · Pagaste {{ item.paid_amount | money: data.currency }}
                    </span>
                  </div>
                  <div class="h-2.5 w-full overflow-hidden rounded-full bg-stone-100">
                    <div
                      class="h-full rounded-full bg-emerald-800 transition-all"
                      [style.width.%]="barWidth(item.personal_share)"
                    ></div>
                  </div>
                </div>
              }
            </div>
          }
        </section>

        <!-- Personas con más interacciones -->
        <section class="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs space-y-3">
          <div>
            <h2 class="text-base font-semibold text-stone-900">Personas con más interacciones</h2>
            <p class="text-xs text-stone-500">
              Contactos con los que más compartiste gastos en el período seleccionado.
            </p>
          </div>

          @if (data.top_counterparties.length === 0) {
            <p class="rounded-xl border border-dashed border-stone-200 p-6 text-center text-sm text-stone-500">
              Aún no hay interacciones registradas en este período.
            </p>
          } @else {
            <div class="divide-y divide-stone-100">
              @for (cp of data.top_counterparties; track cp.person_key) {
                <a
                  routerLink="/history"
                  [queryParams]="{ person: cp.display_name }"
                  class="flex items-center justify-between gap-3 py-3 transition hover:opacity-80"
                >
                  <div class="min-w-0">
                    <div class="flex items-center gap-2">
                      <p class="truncate text-sm font-semibold text-stone-900">{{ cp.display_name }}</p>
                      @if (cp.is_guest_unlinked) {
                        <span class="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-900">
                          Invitado
                        </span>
                      }
                    </div>
                    <p class="text-xs text-stone-500">
                      {{ cp.interactions_count }}
                      {{ cp.interactions_count === 1 ? 'gasto compartido' : 'gastos compartidos' }}
                    </p>
                  </div>

                  <div class="shrink-0 text-right text-xs tabular-nums">
                    @if (asNumber(cp.open_owed_to_me) > 0) {
                      <p class="font-semibold text-emerald-800">
                        Te debe {{ cp.open_owed_to_me | money: data.currency }}
                      </p>
                    }
                    @if (asNumber(cp.open_i_owe) > 0) {
                      <p class="font-semibold text-rose-700">
                        Le debes {{ cp.open_i_owe | money: data.currency }}
                      </p>
                    }
                    @if (asNumber(cp.open_owed_to_me) === 0 && asNumber(cp.open_i_owe) === 0) {
                      <p class="text-stone-500">Sin saldo abierto</p>
                    }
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
export class StatsPageComponent implements OnInit {
  private readonly financeService = inject(FinanceService);
  protected readonly privacyService = inject(PrivacyService);

  protected readonly presets: { value: StatsPreset; label: string }[] = [
    { value: 'all', label: 'Todo' },
    { value: 'this_month', label: 'Este mes' },
    { value: 'last_30', label: 'Últimos 30 días' },
    { value: 'last_180', label: 'Últimos 6 meses' },
  ];

  protected readonly preset = signal<StatsPreset>('all');
  protected readonly dateFrom = signal('');
  protected readonly dateTo = signal('');
  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);
  protected readonly stats = signal<PersonalStatsResponse | null>(null);

  private readonly maxMonthlyShare = computed(() => {
    const rows = this.stats()?.monthly_spending ?? [];
    const max = rows.reduce((acc, row) => Math.max(acc, this.asNumber(row.personal_share)), 0);
    return max > 0 ? max : 1;
  });

  ngOnInit(): void {
    this.loadStats();
  }

  protected asNumber(value: string): number {
    return Number.parseFloat(value) || 0;
  }

  protected barWidth(shareAmount: string): number {
    const val = this.asNumber(shareAmount);
    if (val <= 0) {
      return 0;
    }
    return Math.max(6, Math.round((val / this.maxMonthlyShare()) * 100));
  }

  protected selectPreset(next: StatsPreset): void {
    this.preset.set(next);
    const today = new Date();
    if (next === 'all') {
      this.dateFrom.set('');
      this.dateTo.set('');
    } else if (next === 'this_month') {
      const start = new Date(today.getFullYear(), today.getMonth(), 1);
      this.dateFrom.set(this.formatIso(start));
      this.dateTo.set(this.formatIso(today));
    } else if (next === 'last_30') {
      const start = new Date(today);
      start.setDate(start.getDate() - 30);
      this.dateFrom.set(this.formatIso(start));
      this.dateTo.set(this.formatIso(today));
    } else if (next === 'last_180') {
      const start = new Date(today);
      start.setDate(start.getDate() - 180);
      this.dateFrom.set(this.formatIso(start));
      this.dateTo.set(this.formatIso(today));
    }
    this.loadStats();
  }

  protected onDateFromChange(event: Event): void {
    this.preset.set('custom');
    this.dateFrom.set((event.target as HTMLInputElement).value);
    this.loadStats();
  }

  protected onDateToChange(event: Event): void {
    this.preset.set('custom');
    this.dateTo.set((event.target as HTMLInputElement).value);
    this.loadStats();
  }

  private loadStats(): void {
    this.loading.set(true);
    this.error.set(null);

    this.financeService
      .getStats({
        date_from: this.dateFrom() || undefined,
        date_to: this.dateTo() || undefined,
      })
      .subscribe({
        next: (res) => {
          this.stats.set(res);
          this.loading.set(false);
        },
        error: () => {
          this.error.set('No se pudieron cargar tus estadísticas personales.');
          this.loading.set(false);
        },
      });
  }

  private formatIso(d: Date): string {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }
}
