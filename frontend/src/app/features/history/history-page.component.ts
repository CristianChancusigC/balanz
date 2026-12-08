import { Component, OnInit, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';

import { GroupOutingSummary, HistoryItem, HistoryStatus } from '../../core/models/finance.model';
import { FinanceService } from '../../core/services/finance.service';
import { MoneyPipe } from '../../shared/pipes/money.pipe';

@Component({
  selector: 'app-history-page',
  imports: [RouterLink, MoneyPipe],
  template: `
    <div class="space-y-6">
      <header class="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p class="text-xs font-semibold uppercase tracking-wider text-emerald-700">Historial</p>
          <h1 class="mt-1 text-2xl font-bold tracking-tight text-stone-900">Movimientos</h1>
          <p class="mt-0.5 text-sm text-stone-600">
            Consulta tus gastos, deudas y abonos desde tu perspectiva.
          </p>
        </div>

        <a
          routerLink="/expenses/new"
          class="inline-flex min-h-11 items-center justify-center rounded-xl bg-emerald-800 px-4 text-sm font-semibold text-white transition hover:bg-emerald-900"
        >
          Registrar gasto
        </a>
      </header>

      <!-- Filtros -->
      <section class="rounded-2xl border border-stone-200 bg-white p-4 shadow-xs space-y-3">
        <div class="flex flex-wrap gap-2">
          <div class="flex gap-1 rounded-xl border border-stone-200 bg-stone-50 p-1">
            @for (tab of categoryOptions; track tab.value) {
              <button
                type="button"
                (click)="setCategory(tab.value)"
                [class.bg-emerald-800]="category() === tab.value"
                [class.text-white]="category() === tab.value"
                class="min-h-8 rounded-lg px-3 text-xs font-semibold text-stone-700 transition cursor-pointer"
              >
                {{ tab.label }}
              </button>
            }
          </div>

          <select
            aria-label="Filtrar por estado"
            [value]="statusFilter() ?? ''"
            (change)="onStatusChange($event)"
            class="min-h-10 rounded-xl border border-stone-300 bg-white px-3 text-xs font-medium text-stone-700"
          >
            <option value="">Todos los estados</option>
            <option value="open">Deudas pendientes</option>
            <option value="settled">Deudas saldadas</option>
            <option value="cancelled">Gastos cancelados</option>
            <option value="pending">Abonos por confirmar</option>
            <option value="confirmed">Abonos confirmados</option>
            <option value="rejected">Abonos rechazados</option>
          </select>
        </div>

        <div class="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <input
            type="search"
            [value]="personFilter()"
            (input)="onPersonInput($event)"
            placeholder="Filtrar por persona…"
            aria-label="Filtrar por persona"
            class="min-h-10 rounded-xl border border-stone-300 px-3 text-sm focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
          />
          <input
            type="date"
            [value]="dateFrom()"
            (change)="onDateFromChange($event)"
            aria-label="Desde fecha"
            class="min-h-10 rounded-xl border border-stone-300 px-3 text-sm focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
          />
          <input
            type="date"
            [value]="dateTo()"
            (change)="onDateToChange($event)"
            aria-label="Hasta fecha"
            class="min-h-10 rounded-xl border border-stone-300 px-3 text-sm focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
          />
        </div>

        @if (hasActiveFilters()) {
          <div>
            <button
              type="button"
              (click)="clearFilters()"
              class="text-xs font-semibold text-emerald-800 hover:underline cursor-pointer"
            >
              Limpiar filtros
            </button>
          </div>
        }
      </section>

      @if (error(); as err) {
        <div role="alert" class="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {{ err }}
        </div>
      }

      @if (category() === 'group' && outings().length > 0) {
        <section class="space-y-2.5" aria-label="Resumen de salidas grupales">
          <h2 class="text-sm font-semibold text-stone-800">Salidas grupales ({{ outings().length }})</h2>
          <div class="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            @for (out of outings(); track out.id) {
              <a
                [routerLink]="['/outings', out.id]"
                class="block rounded-2xl border border-emerald-200/80 bg-white p-4 shadow-xs transition hover:border-emerald-400"
              >
                <div class="flex items-start justify-between gap-2">
                  <div class="min-w-0">
                    <p class="truncate text-sm font-semibold text-stone-900">{{ out.title }}</p>
                    <p class="mt-0.5 text-xs text-stone-600">
                      {{ out.participant_count }} participantes · {{ out.expense_date }}
                    </p>
                  </div>
                  <p class="shrink-0 text-sm font-bold tabular-nums text-emerald-900">
                    {{ out.total_amount | money: out.currency }}
                  </p>
                </div>
                <p class="mt-2 text-xs text-stone-500">
                  Aportaste {{ out.my_paid_amount | money: out.currency }} · Tu cuota {{ out.my_share_amount | money: out.currency }}
                </p>
              </a>
            }
          </div>
        </section>
      }

      @if (loading()) {
        <div class="rounded-2xl border border-stone-200 bg-white p-6 text-center text-sm text-stone-500">
          Cargando movimientos…
        </div>
      } @else if (items().length === 0) {
        <div class="rounded-2xl border border-stone-200 bg-white p-8 text-center text-sm text-stone-500">
          No hay movimientos que coincidan con los filtros seleccionados.
        </div>
      } @else {
        <div class="space-y-2.5">
          @for (item of items(); track item.payment_id ?? item.debt_id) {
            <a
              [routerLink]="['/debts', item.debt_id]"
              class="block rounded-2xl border border-stone-200 bg-white p-4 shadow-xs transition hover:border-emerald-300 hover:bg-emerald-50/20"
            >
              <div class="flex items-start justify-between gap-3">
                <div class="min-w-0">
                  <div class="flex flex-wrap items-center gap-2">
                    <h2 class="truncate text-sm font-semibold text-stone-900">{{ item.title }}</h2>
                    <span
                      class="inline-flex rounded-full px-2 py-0.5 text-[11px] font-medium"
                      [class.bg-stone-100]="item.status === 'open'"
                      [class.text-stone-700]="item.status === 'open'"
                      [class.bg-emerald-100]="item.status === 'settled' || item.status === 'confirmed'"
                      [class.text-emerald-900]="item.status === 'settled' || item.status === 'confirmed'"
                      [class.bg-amber-100]="item.status === 'pending'"
                      [class.text-amber-900]="item.status === 'pending'"
                      [class.bg-red-100]="item.status === 'rejected'"
                      [class.text-red-900]="item.status === 'rejected'"
                      [class.bg-stone-200]="item.status === 'cancelled'"
                      [class.text-stone-600]="item.status === 'cancelled'"
                    >
                      {{ statusLabel(item.status) }}
                    </span>
                    @if (item.counterparty.is_guest_unlinked) {
                      <span class="inline-flex rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-900">
                        Invitado
                      </span>
                    }
                  </div>
                  <p class="mt-1 text-xs text-stone-600">
                    @if (item.event_type === 'payment') {
                      {{ item.direction === 'owed_to_me' ? 'Abono recibido de' : 'Abono enviado a' }}
                    } @else {
                      {{ item.direction === 'owed_to_me' ? 'Te debe' : 'Le debes a' }}
                    }
                    <strong class="font-medium text-stone-800">{{ item.counterparty.current_display_name }}</strong>
                    · {{ item.event_date }}
                  </p>
                  @if (item.rejection_note) {
                    <p class="mt-1 text-xs text-red-700">Rechazo: {{ item.rejection_note }}</p>
                  }
                </div>

                <div class="shrink-0 text-right">
                  @if (item.event_type === 'payment') {
                    <p
                      class="text-sm font-bold tabular-nums"
                      [class.text-emerald-800]="item.status === 'confirmed'"
                      [class.text-amber-800]="item.status === 'pending'"
                      [class.text-stone-400]="item.status === 'rejected'"
                      [class.line-through]="item.status === 'rejected'"
                    >
                      {{ item.original_amount | money: item.currency }}
                    </p>
                    <p class="mt-0.5 text-[11px] text-stone-500">Abono</p>
                  } @else {
                    <p
                      class="text-sm font-bold tabular-nums"
                      [class.text-stone-400]="item.status === 'cancelled'"
                      [class.line-through]="item.status === 'cancelled'"
                      [class.text-emerald-800]="item.status !== 'cancelled' && item.direction === 'owed_to_me'"
                      [class.text-rose-700]="item.status !== 'cancelled' && item.direction === 'i_owe'"
                    >
                      {{ (item.status === 'cancelled' ? item.original_amount : item.remaining_amount) | money: item.currency }}
                    </p>
                    <p class="mt-0.5 text-[11px] text-stone-500">
                      Orig. {{ item.original_amount | money: item.currency }}
                    </p>
                  }
                </div>
              </div>
            </a>
          }
        </div>
      }
    </div>
  `,
})
export class HistoryPageComponent implements OnInit {
  private readonly financeService = inject(FinanceService);

  protected readonly categoryOptions: { value: 'all' | 'individual' | 'group'; label: string }[] = [
    { value: 'all', label: 'Todos' },
    { value: 'individual', label: 'Personas' },
    { value: 'group', label: 'Salidas' },
  ];

  protected readonly loading = signal(true);
  protected readonly items = signal<HistoryItem[]>([]);
  protected readonly outings = signal<GroupOutingSummary[]>([]);
  protected readonly error = signal<string | null>(null);

  protected readonly category = signal<'all' | 'individual' | 'group'>('all');
  protected readonly statusFilter = signal<HistoryStatus | null>(null);
  protected readonly personFilter = signal('');
  protected readonly dateFrom = signal('');
  protected readonly dateTo = signal('');

  ngOnInit(): void {
    this.loadHistory();
    this.financeService.getGroupOutings().subscribe({
      next: (res) => this.outings.set(res.items),
      error: () => this.outings.set([]),
    });
  }

  protected statusLabel(status: HistoryStatus): string {
    switch (status) {
      case 'open':
        return 'Pendiente';
      case 'settled':
        return 'Saldada';
      case 'cancelled':
        return 'Cancelada';
      case 'pending':
        return 'Por confirmar';
      case 'confirmed':
        return 'Confirmado';
      case 'rejected':
        return 'Rechazado';
    }
  }

  protected hasActiveFilters(): boolean {
    return (
      this.category() !== 'all' ||
      this.statusFilter() !== null ||
      this.personFilter().trim().length > 0 ||
      this.dateFrom().length > 0 ||
      this.dateTo().length > 0
    );
  }

  protected setCategory(value: 'all' | 'individual' | 'group'): void {
    this.category.set(value);
    this.loadHistory();
  }

  protected onStatusChange(event: Event): void {
    const value = (event.target as HTMLSelectElement).value;
    this.statusFilter.set((value as HistoryStatus) || null);
    this.loadHistory();
  }

  protected onPersonInput(event: Event): void {
    this.personFilter.set((event.target as HTMLInputElement).value);
    this.loadHistory();
  }

  protected onDateFromChange(event: Event): void {
    this.dateFrom.set((event.target as HTMLInputElement).value);
    this.loadHistory();
  }

  protected onDateToChange(event: Event): void {
    this.dateTo.set((event.target as HTMLInputElement).value);
    this.loadHistory();
  }

  protected clearFilters(): void {
    this.category.set('all');
    this.statusFilter.set(null);
    this.personFilter.set('');
    this.dateFrom.set('');
    this.dateTo.set('');
    this.loadHistory();
  }

  private loadHistory(): void {
    this.loading.set(true);
    this.error.set(null);

    this.financeService
      .getHistory({
        category: this.category(),
        status: this.statusFilter(),
        person: this.personFilter(),
        date_from: this.dateFrom() || undefined,
        date_to: this.dateTo() || undefined,
      })
      .subscribe({
        next: (res) => {
          this.items.set(res.items);
          this.loading.set(false);
        },
        error: () => {
          this.error.set('No se pudo cargar el historial de movimientos.');
          this.loading.set(false);
        },
      });
  }
}
