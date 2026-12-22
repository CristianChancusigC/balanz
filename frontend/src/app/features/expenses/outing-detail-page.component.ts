import { HttpErrorResponse } from '@angular/common/http';
import { Component, OnInit, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';

import { GroupOutingDetail } from '../../core/models/finance.model';
import { FinanceService } from '../../core/services/finance.service';
import { MoneyPipe } from '../../shared/pipes/money.pipe';

@Component({
  selector: 'app-outing-detail-page',
  imports: [RouterLink, ReactiveFormsModule, MoneyPipe],
  template: `
    <div class="space-y-6">
      <header class="flex items-center justify-between gap-3">
        <div>
          <p class="text-xs font-semibold uppercase tracking-wider text-emerald-700">Salida grupal</p>
          <h1 class="mt-1 text-2xl font-bold tracking-tight text-stone-900">
            {{ outing()?.title || 'Cargando…' }}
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
      } @else if (outing(); as data) {
        <section class="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs sm:p-6 space-y-4">
          <div class="flex flex-wrap items-center justify-between gap-3">
            <div class="flex flex-wrap items-center gap-2">
              <span
                class="inline-flex rounded-full px-3 py-1 text-xs font-semibold"
                [class.bg-emerald-100]="data.status === 'posted'"
                [class.text-emerald-900]="data.status === 'posted'"
                [class.bg-stone-200]="data.status === 'cancelled'"
                [class.text-stone-700]="data.status === 'cancelled'"
              >
                {{ data.status === 'posted' ? 'Publicada' : 'Cancelada' }}
              </span>
              <span class="text-xs text-stone-500">Fecha: {{ data.expense_date }}</span>
            </div>

            <div class="flex items-center gap-3">
              <p class="text-xl font-bold tabular-nums text-emerald-900">
                {{ data.total_amount | money: data.currency }}
              </p>
              @if (data.can_edit_expense) {
                <button
                  type="button"
                  (click)="toggleEditOuting(data)"
                  class="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-stone-300 bg-white px-3 text-xs font-semibold text-stone-700 transition hover:bg-stone-100 cursor-pointer"
                >
                  <svg class="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <path stroke-linecap="round" stroke-linejoin="round" d="M16.862 3.487a2.25 2.25 0 0 1 3.182 3.182L7.5 19.213l-4.25 1.063 1.063-4.25L16.862 3.487Z" />
                  </svg>
                  {{ editingOuting() ? 'Cerrar' : 'Editar' }}
                </button>
              }
            </div>
          </div>

          @if (!editingOuting()) {
            @if (data.description) {
              <p class="text-sm text-stone-600">{{ data.description }}</p>
            } @else if (data.can_edit_expense) {
              <p class="text-xs italic text-stone-500">Sin descripción. Puedes agregar una con “Editar”.</p>
            }
          } @else {
            <form
              [formGroup]="editForm"
              (ngSubmit)="onSaveOutingEdit(data)"
              class="space-y-3 rounded-xl border border-stone-200 bg-stone-50 p-4"
              novalidate
            >
              <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label for="edit_outing_title" class="block text-xs font-medium text-stone-700">
                    Nombre de la salida
                  </label>
                  <input
                    id="edit_outing_title"
                    type="text"
                    formControlName="title"
                    maxlength="160"
                    class="mt-1 block min-h-10 w-full rounded-xl border border-stone-300 bg-white px-3 text-sm text-stone-900 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
                  />
                </div>

                <div>
                  <label for="edit_outing_date" class="block text-xs font-medium text-stone-700">
                    Fecha de la salida
                  </label>
                  <input
                    id="edit_outing_date"
                    type="date"
                    formControlName="expense_date"
                    class="mt-1 block min-h-10 w-full rounded-xl border border-stone-300 bg-white px-3 text-sm text-stone-900 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
                  />
                </div>
              </div>

              <div>
                <label for="edit_outing_description" class="block text-xs font-medium text-stone-700">
                  Descripción (opcional)
                </label>
                <textarea
                  id="edit_outing_description"
                  formControlName="description"
                  rows="3"
                  maxlength="500"
                  placeholder="Detalle de la salida…"
                  class="mt-1 block w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
                ></textarea>
              </div>

              <div class="flex flex-wrap justify-end gap-2">
                <button
                  type="button"
                  (click)="editingOuting.set(false)"
                  [disabled]="savingOuting()"
                  class="min-h-9 rounded-xl border border-stone-300 bg-white px-3 text-xs font-medium text-stone-700 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  [disabled]="savingOuting()"
                  class="min-h-9 rounded-xl bg-emerald-800 px-4 text-xs font-semibold text-white hover:bg-emerald-900 disabled:opacity-50 cursor-pointer"
                >
                  {{ savingOuting() ? 'Guardando…' : 'Guardar cambios' }}
                </button>
              </div>
            </form>
          }

          @if (data.can_cancel_expense) {
            <div class="border-t border-stone-200 pt-4">
              @if (confirmingCancel()) {
                <div class="rounded-xl border border-red-200 bg-red-50 p-4">
                  <p class="text-sm font-medium text-red-900">
                    ¿Confirmas cancelar esta salida grupal? Se cancelarán también todas las deudas generadas.
                  </p>
                  <div class="mt-3 flex flex-wrap gap-2">
                    <button
                      type="button"
                      (click)="onConfirmCancel(data.id)"
                      [disabled]="cancelling()"
                      class="min-h-10 rounded-xl bg-red-700 px-4 text-xs font-semibold text-white hover:bg-red-800 disabled:opacity-50 cursor-pointer"
                    >
                      {{ cancelling() ? 'Cancelando…' : 'Sí, cancelar salida' }}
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
                  class="min-h-10 rounded-xl border border-red-200 bg-white px-4 text-xs font-semibold text-red-800 hover:bg-red-50 cursor-pointer"
                >
                  Cancelar salida
                </button>
              }
            </div>
          }
        </section>

        <!-- Participantes -->
        <section class="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs sm:p-6 space-y-3">
          <h2 class="text-base font-semibold text-stone-900">
            Participantes ({{ data.participants.length }})
          </h2>

          <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
            @for (p of data.participants; track p.participant_id ?? $index) {
              <article class="rounded-xl border border-stone-200 bg-stone-50/70 p-3.5">
                <div class="flex items-center justify-between gap-2">
                  <div class="flex items-center gap-2 min-w-0">
                    <span class="truncate text-sm font-semibold text-stone-900">
                      {{ p.current_display_name }}
                    </span>
                    @if (p.is_guest_unlinked) {
                      <span class="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-900">
                        Invitado
                      </span>
                    }
                  </div>
                  <span
                    class="text-sm font-bold tabular-nums"
                    [class.text-emerald-800]="asNumber(p.balance) > 0"
                    [class.text-rose-700]="asNumber(p.balance) < 0"
                    [class.text-stone-600]="asNumber(p.balance) === 0"
                  >
                    {{ asNumber(p.balance) > 0 ? '+' : '' }}{{ p.balance | money: data.currency }}
                  </span>
                </div>
                <p class="mt-1 text-xs text-stone-600">
                  Aportó {{ p.paid_amount | money: data.currency }} · Cuota {{ p.share_amount | money: data.currency }}
                </p>
              </article>
            }
          </div>
        </section>

        <!-- Deudas generadas -->
        <section class="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs sm:p-6 space-y-3">
          <h2 class="text-base font-semibold text-stone-900">
            Liquidación y deudas generadas ({{ data.debts.length }})
          </h2>

          @if (data.debts.length === 0) {
            <p class="text-sm text-stone-600">Esta salida no generó deudas pendientes.</p>
          } @else {
            <div class="space-y-2.5">
              @for (d of data.debts; track d.id) {
                <article class="rounded-xl border border-stone-200 bg-stone-50/70 p-4">
                  <div class="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <div class="flex flex-wrap items-center gap-2">
                        <p class="text-sm text-stone-800">
                          <strong class="font-semibold text-stone-900">{{ d.debtor_display_name }}</strong>
                          debe a
                          <strong class="font-semibold text-stone-900">{{ d.creditor_display_name }}</strong>
                        </p>
                        <span
                          class="inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold"
                          [class.bg-stone-200]="d.status === 'cancelled'"
                          [class.text-stone-700]="d.status === 'cancelled'"
                          [class.bg-emerald-100]="d.status === 'settled'"
                          [class.text-emerald-900]="d.status === 'settled'"
                          [class.bg-stone-100]="d.status === 'open'"
                          [class.text-stone-700]="d.status === 'open'"
                        >
                          {{
                            d.status === 'open'
                              ? 'Pendiente'
                              : d.status === 'settled'
                                ? 'Saldada'
                                : 'Cancelada'
                          }}
                        </span>
                      </div>
                      <p class="mt-1 text-xs text-stone-600">
                        @if (d.status === 'settled') {
                          Monto: {{ d.original_amount | money: data.currency }} · Pagada
                        } @else if (d.status === 'cancelled') {
                          Monto: {{ d.original_amount | money: data.currency }} · Cancelada
                        } @else {
                          Original: {{ d.original_amount | money: data.currency }} ·
                          Restante: {{ d.remaining_amount | money: data.currency }}
                        }
                      </p>
                    </div>

                    @if (d.is_involving_me) {
                      <a
                        [routerLink]="['/debts', d.id]"
                        class="inline-flex min-h-10 items-center justify-center rounded-xl bg-emerald-800 px-3.5 text-xs font-semibold text-white hover:bg-emerald-900"
                      >
                        Ver deuda / abonos
                      </a>
                    }
                  </div>
                </article>
              }
            </div>
          }
        </section>
      }
    </div>
  `,
})
export class OutingDetailPageComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly financeService = inject(FinanceService);
  private readonly fb = inject(FormBuilder);

  protected readonly loading = signal(true);
  protected readonly outing = signal<GroupOutingDetail | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly feedback = signal<string | null>(null);
  protected readonly editingOuting = signal(false);
  protected readonly savingOuting = signal(false);
  protected readonly confirmingCancel = signal(false);
  protected readonly cancelling = signal(false);

  protected readonly editForm = this.fb.nonNullable.group({
    title: ['', [Validators.required, Validators.maxLength(160)]],
    expense_date: ['', [Validators.required]],
    description: ['', [Validators.maxLength(500)]],
  });

  ngOnInit(): void {
    const id = this.route.snapshot.paramMap.get('id');
    if (id) {
      this.loadOuting(id);
    } else {
      this.error.set('Salida no especificada.');
      this.loading.set(false);
    }
  }

  protected asNumber(value: string): number {
    return Number.parseFloat(value) || 0;
  }

  protected toggleEditOuting(data: GroupOutingDetail): void {
    if (this.editingOuting()) {
      this.editingOuting.set(false);
      return;
    }
    this.error.set(null);
    this.feedback.set(null);
    this.editForm.reset({
      title: data.title,
      expense_date: data.expense_date,
      description: data.description ?? '',
    });
    this.editingOuting.set(true);
  }

  protected onSaveOutingEdit(data: GroupOutingDetail): void {
    this.error.set(null);
    this.feedback.set(null);

    const raw = this.editForm.getRawValue();
    const cleanedTitle = raw.title.trim();
    const cleanedDescription = raw.description.trim();

    this.editForm.patchValue({ title: cleanedTitle }, { emitEvent: false });
    if (!cleanedTitle || this.editForm.invalid) {
      this.editForm.markAllAsTouched();
      this.error.set('Ingresa un nombre válido, fecha y descripción de hasta 500 caracteres.');
      return;
    }

    this.savingOuting.set(true);
    this.financeService
      .updateExpense(data.id, {
        title: cleanedTitle,
        expense_date: raw.expense_date,
        description: cleanedDescription || null,
      })
      .subscribe({
        next: (updated) => {
          this.savingOuting.set(false);
          this.editingOuting.set(false);
          this.outing.update((current) =>
            current
              ? {
                  ...current,
                  title: updated.title,
                  expense_date: updated.expense_date,
                  description: updated.description,
                }
              : current,
          );
          this.feedback.set('Salida grupal actualizada correctamente.');
        },
        error: (err: unknown) => {
          this.savingOuting.set(false);
          if (err instanceof HttpErrorResponse && typeof err.error?.detail === 'string') {
            this.error.set(err.error.detail);
          } else {
            this.error.set('No se pudo actualizar la salida grupal.');
          }
        },
      });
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
        this.loadOuting(expenseId);
      },
      error: (err: unknown) => {
        this.cancelling.set(false);
        this.confirmingCancel.set(false);
        if (err instanceof HttpErrorResponse && typeof err.error?.detail === 'string') {
          this.error.set(err.error.detail);
        } else {
          this.error.set('No se pudo cancelar la salida grupal.');
        }
      },
    });
  }

  private loadOuting(expenseId: string): void {
    this.loading.set(true);
    this.financeService.getGroupOutingDetail(expenseId).subscribe({
      next: (res) => {
        this.outing.set(res);
        this.loading.set(false);
      },
      error: (err: unknown) => {
        this.loading.set(false);
        if (err instanceof HttpErrorResponse && err.status === 404) {
          this.error.set('Salida grupal no encontrada o sin permiso para consultarla.');
        } else {
          this.error.set('No se pudo cargar el detalle de la salida.');
        }
      },
    });
  }
}
