import { HttpErrorResponse } from '@angular/common/http';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';

import { DebtDetail } from '../../core/models/finance.model';
import { FinanceService } from '../../core/services/finance.service';
import { MoneyPipe } from '../../shared/pipes/money.pipe';

@Component({
  selector: 'app-debt-detail-page',
  imports: [RouterLink, MoneyPipe],
  template: `
    <div class="space-y-6">
      <header class="flex items-center justify-between gap-3">
        <div>
          <p class="text-xs font-semibold uppercase tracking-wider text-emerald-700">Detalle de deuda</p>
          <h1 class="mt-1 text-2xl font-bold tracking-tight text-stone-900">
            {{ debt()?.expense_title || 'Cargando…' }}
          </h1>
        </div>
        <a
          routerLink="/history"
          class="inline-flex min-h-10 items-center rounded-xl border border-stone-300 bg-white px-3 text-xs font-medium text-stone-700 hover:bg-stone-50"
        >
          Movimientos
        </a>
      </header>

      @if (feedback(); as msg) {
        <div role="status" class="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
          {{ msg }}
        </div>
      }

      @if (error(); as err) {
        <div role="alert" class="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {{ err }}
        </div>
      }

      @if (loading()) {
        <div class="h-56 animate-pulse rounded-2xl border border-stone-200 bg-white"></div>
      } @else if (debt(); as item) {
        <section class="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs sm:p-6 space-y-5">
          <div class="flex flex-wrap items-center justify-between gap-3">
            <div class="flex flex-wrap items-center gap-2">
              <span
                class="inline-flex rounded-full px-3 py-1 text-xs font-semibold"
                [class.bg-emerald-100]="item.direction === 'owed_to_me'"
                [class.text-emerald-900]="item.direction === 'owed_to_me'"
                [class.bg-rose-100]="item.direction === 'i_owe'"
                [class.text-rose-900]="item.direction === 'i_owe'"
              >
                {{ item.direction === 'owed_to_me' ? 'Te deben' : 'Debes' }}
              </span>

              <span
                class="inline-flex rounded-full px-3 py-1 text-xs font-semibold"
                [class.bg-stone-100]="item.status === 'open'"
                [class.text-stone-800]="item.status === 'open'"
                [class.bg-emerald-100]="item.status === 'settled'"
                [class.text-emerald-900]="item.status === 'settled'"
                [class.bg-stone-200]="item.status === 'cancelled'"
                [class.text-stone-600]="item.status === 'cancelled'"
              >
                {{
                  item.status === 'open'
                    ? 'Pendiente'
                    : item.status === 'settled'
                      ? 'Saldada'
                      : 'Cancelada'
                }}
              </span>

              @if (item.counterparty.is_guest_unlinked) {
                <span class="inline-flex rounded-full bg-amber-100 px-3 py-1 text-xs font-semibold text-amber-900">
                  Invitado sin cuenta
                </span>
              }
            </div>

            <span class="text-xs text-stone-500">Fecha: {{ item.expense_date }}</span>
          </div>

          <!-- Contraparte -->
          <div class="rounded-xl bg-stone-50 p-4 border border-stone-200/70">
            <p class="text-xs text-stone-500">
              {{ item.direction === 'owed_to_me' ? 'Persona que te debe' : 'Persona a quien debes' }}
            </p>
            <p class="mt-1 text-base font-semibold text-stone-900">
              {{ item.counterparty.current_display_name }}
            </p>
            @if (item.counterparty.display_name !== item.counterparty.current_display_name) {
              <p class="mt-0.5 text-xs text-stone-500">
                Registrado originalmente como: {{ item.counterparty.display_name }}
              </p>
            }
            @if (item.expense_description) {
              <p class="mt-2 text-sm text-stone-600">{{ item.expense_description }}</p>
            }
          </div>

          <!-- Montos y barra de progreso -->
          <div class="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div class="rounded-xl border border-stone-200 p-3.5">
              <p class="text-xs text-stone-500">Monto original</p>
              <p class="mt-1 text-lg font-bold tabular-nums text-stone-900">
                {{ item.original_amount | money: item.currency }}
              </p>
            </div>

            <div class="rounded-xl border border-stone-200 p-3.5">
              <p class="text-xs text-stone-500">Abonado confirmado</p>
              <p class="mt-1 text-lg font-bold tabular-nums text-emerald-800">
                {{ item.confirmed_paid | money: item.currency }}
              </p>
            </div>

            <div class="rounded-xl border border-emerald-200 bg-emerald-50/40 p-3.5">
              <p class="text-xs text-stone-600">Saldo pendiente</p>
              <p class="mt-1 text-lg font-bold tabular-nums text-stone-900">
                {{ item.remaining_amount | money: item.currency }}
              </p>
            </div>
          </div>

          <div>
            <div class="flex items-center justify-between text-xs text-stone-600">
              <span>Progreso de pago</span>
              <span class="font-semibold tabular-nums">{{ progressPercent() }}%</span>
            </div>
            <div class="mt-1.5 h-2.5 w-full overflow-hidden rounded-full bg-stone-200">
              <div
                class="h-full rounded-full bg-emerald-700 transition-all"
                [style.width.%]="progressPercent()"
              ></div>
            </div>
            @if (asNumber(item.pending_amount) > 0) {
              <p class="mt-2 text-xs text-amber-800">
                Hay {{ item.pending_amount | money: item.currency }} en abonos por confirmar (aún no reducen el saldo).
              </p>
            }
          </div>

          <!-- Cancelación lógica -->
          @if (item.can_cancel_expense) {
            <div class="border-t border-stone-200 pt-4">
              @if (confirmingCancel()) {
                <div class="rounded-xl border border-red-200 bg-red-50 p-4">
                  <p class="text-sm font-medium text-red-900">
                    ¿Confirmas cancelar este gasto? Se marcará como cancelado junto con su deuda asociada y no podrá reactivarse.
                  </p>
                  <div class="mt-3 flex flex-wrap gap-2">
                    <button
                      type="button"
                      (click)="onConfirmCancel(item.expense_id)"
                      [disabled]="cancelling()"
                      class="min-h-10 rounded-xl bg-red-700 px-4 text-xs font-semibold text-white hover:bg-red-800 disabled:opacity-50 cursor-pointer"
                    >
                      {{ cancelling() ? 'Cancelando…' : 'Sí, cancelar gasto' }}
                    </button>
                    <button
                      type="button"
                      (click)="confirmingCancel.set(false)"
                      class="min-h-10 rounded-xl border border-stone-300 bg-white px-4 text-xs font-medium text-stone-700 cursor-pointer"
                    >
                      Volver
                    </button>
                  </div>
                </div>
              } @else {
                <button
                  type="button"
                  (click)="confirmingCancel.set(true)"
                  class="min-h-10 rounded-xl border border-red-200 bg-white px-4 text-xs font-semibold text-red-800 transition hover:bg-red-50 cursor-pointer"
                >
                  Cancelar gasto
                </button>
              }
            </div>
          }
        </section>

        <section class="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs sm:p-6">
          <h2 class="text-base font-semibold text-stone-900">Abonos</h2>
          @if (item.payments.length === 0) {
            <p class="mt-1 text-sm text-stone-600">
              Aún no hay abonos registrados. El flujo de registro y doble confirmación de abonos se habilitará en la Fase 3.
            </p>
          } @else {
            <ul class="mt-3 divide-y divide-stone-100">
              @for (p of item.payments; track p.id) {
                <li class="flex items-center justify-between py-2.5 text-sm">
                  <div>
                    <p class="font-medium text-stone-900">{{ p.amount | money: item.currency }}</p>
                    <p class="text-xs text-stone-500">{{ p.payment_method }} · {{ p.status }}</p>
                  </div>
                </li>
              }
            </ul>
          }
        </section>
      }
    </div>
  `,
})
export class DebtDetailPageComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly financeService = inject(FinanceService);

  protected readonly loading = signal(true);
  protected readonly debt = signal<DebtDetail | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly feedback = signal<string | null>(null);
  protected readonly confirmingCancel = signal(false);
  protected readonly cancelling = signal(false);

  protected readonly progressPercent = computed(() => {
    const item = this.debt();
    if (!item || item.status === 'cancelled') {
      return 0;
    }
    const original = Number.parseFloat(item.original_amount);
    const paid = Number.parseFloat(item.confirmed_paid);
    if (!original || original <= 0) {
      return 0;
    }
    return Math.min(100, Math.round((paid / original) * 100));
  });

  ngOnInit(): void {
    const debtId = this.route.snapshot.paramMap.get('id');
    if (debtId) {
      this.loadDetail(debtId);
    } else {
      this.error.set('Deuda no especificada.');
      this.loading.set(false);
    }
  }

  protected asNumber(value: string): number {
    return Number.parseFloat(value) || 0;
  }

  protected onConfirmCancel(expenseId: string): void {
    this.cancelling.set(true);
    this.error.set(null);
    this.feedback.set(null);

    this.financeService.cancelExpense(expenseId).subscribe({
      next: (res) => {
        this.cancelling.set(false);
        this.confirmingCancel.set(false);
        this.feedback.set(res.detail);
        const debtId = this.route.snapshot.paramMap.get('id');
        if (debtId) {
          this.loadDetail(debtId);
        }
      },
      error: (err: unknown) => {
        this.cancelling.set(false);
        this.confirmingCancel.set(false);
        if (err instanceof HttpErrorResponse && typeof err.error?.detail === 'string') {
          this.error.set(err.error.detail);
        } else {
          this.error.set('No se pudo cancelar el gasto.');
        }
      },
    });
  }

  private loadDetail(debtId: string): void {
    this.loading.set(true);
    this.financeService.getDebtDetail(debtId).subscribe({
      next: (res) => {
        this.debt.set(res);
        this.loading.set(false);
      },
      error: (err: unknown) => {
        this.loading.set(false);
        if (err instanceof HttpErrorResponse && err.status === 404) {
          this.error.set('Deuda no encontrada o sin permiso para consultarla.');
        } else {
          this.error.set('No se pudo cargar el detalle de la deuda.');
        }
      },
    });
  }
}
