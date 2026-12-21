import { HttpErrorResponse } from '@angular/common/http';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';

import { DebtDetail, PaymentMethod } from '../../core/models/finance.model';
import { FinanceService } from '../../core/services/finance.service';
import { DecimalInputDirective } from '../../shared/directives/decimal-input.directive';
import { MoneyPipe } from '../../shared/pipes/money.pipe';

@Component({
  selector: 'app-debt-detail-page',
  imports: [RouterLink, ReactiveFormsModule, MoneyPipe, DecimalInputDirective],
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

          <!-- Contraparte y descripción -->
          <div class="rounded-xl bg-stone-50 p-4 border border-stone-200/70">
            <div class="flex items-start justify-between gap-3">
              <div class="min-w-0 flex-1">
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
              </div>

              @if (item.can_edit_expense) {
                <button
                  type="button"
                  (click)="toggleEditExpense(item)"
                  class="inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-xl border border-stone-300 bg-white px-3 text-xs font-semibold text-stone-700 transition hover:bg-stone-100 cursor-pointer"
                >
                  <svg class="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <path stroke-linecap="round" stroke-linejoin="round" d="M16.862 3.487a2.25 2.25 0 0 1 3.182 3.182L7.5 19.213l-4.25 1.063 1.063-4.25L16.862 3.487Z" />
                  </svg>
                  {{ editingExpense() ? 'Cerrar' : 'Editar' }}
                </button>
              }
            </div>

            @if (!editingExpense()) {
              @if (item.expense_description) {
                <p class="mt-2.5 text-sm text-stone-600">{{ item.expense_description }}</p>
              } @else if (item.can_edit_expense) {
                <p class="mt-2 text-xs italic text-stone-500">Sin descripción. Puedes agregar una con “Editar”.</p>
              }
            } @else {
              <form
                [formGroup]="editExpenseForm"
                (ngSubmit)="onSaveExpenseEdit(item)"
                class="mt-3 space-y-3 border-t border-stone-200 pt-3"
                novalidate
              >
                <div>
                  <label for="edit_expense_title" class="block text-xs font-medium text-stone-700">
                    Concepto / título
                  </label>
                  <input
                    id="edit_expense_title"
                    type="text"
                    formControlName="title"
                    maxlength="160"
                    class="mt-1 block min-h-10 w-full rounded-xl border border-stone-300 bg-white px-3 text-sm text-stone-900 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
                  />
                </div>

                <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label for="edit_expense_amount" class="block text-xs font-medium text-stone-700">
                      Monto ({{ item.currency }})
                    </label>
                    <input
                      id="edit_expense_amount"
                      type="text"
                      inputmode="decimal"
                      appDecimalInput
                      formControlName="amount"
                      placeholder="0.00"
                      class="mt-1 block min-h-10 w-full rounded-xl border border-stone-300 bg-white px-3 text-sm tabular-nums text-stone-900 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20 disabled:cursor-not-allowed disabled:bg-stone-100 disabled:text-stone-500"
                    />
                    @if (!item.can_edit_amount) {
                      <p class="mt-1 text-[11px] text-stone-500">
                        {{
                          item.expense_type === 'group'
                            ? 'El monto de una salida grupal no se edita aquí.'
                            : 'No se puede cambiar el monto porque ya tiene abonos.'
                        }}
                      </p>
                    }
                  </div>

                  <div>
                    <label for="edit_expense_date" class="block text-xs font-medium text-stone-700">
                      Fecha del gasto
                    </label>
                    <input
                      id="edit_expense_date"
                      type="date"
                      formControlName="expense_date"
                      class="mt-1 block min-h-10 w-full rounded-xl border border-stone-300 bg-white px-3 text-sm text-stone-900 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
                    />
                  </div>
                </div>

                @if (item.can_edit_amount) {
                  <div>
                    <label for="edit_expense_direction" class="block text-xs font-medium text-stone-700">
                      ¿Quién pagó?
                    </label>
                    <select
                      id="edit_expense_direction"
                      formControlName="direction"
                      class="mt-1 block min-h-10 w-full rounded-xl border border-stone-300 bg-white px-3 text-sm text-stone-900 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
                    >
                      <option value="owed_to_me">Pagué yo ({{ item.counterparty.current_display_name }} me debe)</option>
                      <option value="i_owe">Pagó {{ item.counterparty.current_display_name }} (yo le debo)</option>
                    </select>
                  </div>
                }

                <div>
                  <label for="edit_expense_description" class="block text-xs font-medium text-stone-700">
                    Descripción (opcional)
                  </label>
                  <textarea
                    id="edit_expense_description"
                    formControlName="description"
                    rows="3"
                    maxlength="500"
                    placeholder="Detalle del gasto…"
                    class="mt-1 block w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
                  ></textarea>
                </div>

                <div class="flex flex-wrap justify-end gap-2">
                  <button
                    type="button"
                    (click)="editingExpense.set(false)"
                    [disabled]="savingExpense()"
                    class="min-h-9 rounded-xl border border-stone-300 bg-white px-3 text-xs font-medium text-stone-700 cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    [disabled]="savingExpense()"
                    class="min-h-9 rounded-xl bg-emerald-800 px-4 text-xs font-semibold text-white hover:bg-emerald-900 disabled:opacity-50 cursor-pointer"
                  >
                    {{ savingExpense() ? 'Guardando…' : 'Guardar cambios' }}
                  </button>
                </div>
              </form>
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
                Hay {{ item.pending_amount | money: item.currency }} en abonos por confirmar (no reducen el saldo hasta ser confirmados).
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

        <!-- Registrar abono -->
        @if (item.can_submit_payment) {
          <section class="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs sm:p-6">
            <div class="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h2 class="text-base font-semibold text-stone-900">
                  {{
                    item.is_guest_external_payment_mode
                      ? 'Registrar abono recibido de invitado'
                      : 'Registrar abono'
                  }}
                </h2>
                <p class="mt-0.5 text-xs text-stone-600">
                  @if (item.is_guest_external_payment_mode) {
                    Como este participante es invitado sin cuenta, el abono se registra como confirmado con tu trazabilidad.
                  } @else {
                    El abono quedará “Por confirmar” hasta que {{ item.counterparty.current_display_name }} lo apruebe.
                  }
                </p>
              </div>
              <button
                type="button"
                (click)="fillFullAvailable(item.available_to_propose)"
                class="min-h-9 rounded-lg border border-emerald-200 bg-emerald-50 px-3 text-xs font-semibold text-emerald-900 hover:bg-emerald-100 cursor-pointer"
              >
                Completar {{ item.available_to_propose | money: item.currency }}
              </button>
            </div>

            <form
              [formGroup]="paymentForm"
              (ngSubmit)="onSubmitPayment(item)"
              class="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2"
              novalidate
            >
              <div>
                <label for="pay_amount" class="block text-sm font-medium text-stone-700">
                  Monto ({{ item.currency }})
                </label>
                <input
                  id="pay_amount"
                  type="text"
                  inputmode="decimal"
                  appDecimalInput
                  formControlName="amount"
                  [placeholder]="item.available_to_propose"
                  class="mt-1.5 block min-h-11 w-full rounded-xl border border-stone-300 bg-white px-3.5 text-sm font-medium tabular-nums focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
                />
                <p class="mt-1 text-xs text-stone-500">
                  Cupo disponible: {{ item.available_to_propose | money: item.currency }}
                </p>
              </div>

              <div>
                <label for="payment_method" class="block text-sm font-medium text-stone-700">Método</label>
                <select
                  id="payment_method"
                  formControlName="payment_method"
                  class="mt-1.5 block min-h-11 w-full rounded-xl border border-stone-300 bg-white px-3.5 text-sm focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
                >
                  <option value="transfer">Transferencia</option>
                  <option value="cash">Efectivo</option>
                  <option value="other">Otro</option>
                </select>
              </div>

              <div class="sm:col-span-2">
                <label for="pay_note" class="block text-sm font-medium text-stone-700">Nota opcional</label>
                <input
                  id="pay_note"
                  type="text"
                  formControlName="note"
                  placeholder="Ej. Transferencia Banco Pichincha, pago en efectivo"
                  class="mt-1.5 block min-h-11 w-full rounded-xl border border-stone-300 bg-white px-3.5 text-sm focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
                />
              </div>

              <div class="sm:col-span-2 flex justify-end">
                <button
                  type="submit"
                  [disabled]="submittingPayment()"
                  class="inline-flex min-h-11 items-center justify-center rounded-xl bg-emerald-800 px-5 text-sm font-semibold text-white transition hover:bg-emerald-900 disabled:opacity-50 cursor-pointer"
                >
                  {{
                    submittingPayment()
                      ? 'Registrando…'
                      : item.is_guest_external_payment_mode
                        ? 'Registrar pago recibido'
                        : 'Informar abono'
                  }}
                </button>
              </div>
            </form>
          </section>
        }

        <!-- Historial de abonos de esta deuda -->
        <section class="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs sm:p-6">
          <h2 class="text-base font-semibold text-stone-900">Abonos registrados</h2>

          @if (item.payments.length === 0) {
            <p class="mt-2 text-sm text-stone-600">Aún no hay abonos registrados en esta deuda.</p>
          } @else {
            <div class="mt-4 space-y-3">
              @for (p of item.payments; track p.id) {
                <article class="rounded-xl border border-stone-200 bg-stone-50/70 p-4">
                  <div class="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div class="space-y-1">
                      <div class="flex flex-wrap items-center gap-2">
                        <p class="text-base font-bold tabular-nums text-stone-900">
                          {{ p.amount | money: item.currency }}
                        </p>
                        <span
                          class="inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold"
                          [class.bg-amber-100]="p.status === 'pending'"
                          [class.text-amber-900]="p.status === 'pending'"
                          [class.bg-emerald-100]="p.status === 'confirmed'"
                          [class.text-emerald-900]="p.status === 'confirmed'"
                          [class.bg-red-100]="p.status === 'rejected'"
                          [class.text-red-900]="p.status === 'rejected'"
                        >
                          {{ statusLabel(p.status) }}
                        </span>
                        <span class="text-xs text-stone-500">{{ methodLabel(p.payment_method) }}</span>
                      </div>

                      @if (p.submitted_by_name) {
                        <p class="text-xs text-stone-600">Registrado por {{ p.submitted_by_name }}</p>
                      }
                      @if (p.note) {
                        <p class="text-sm text-stone-700">{{ p.note }}</p>
                      }
                      @if (p.status === 'rejected' && p.rejection_note) {
                        <p class="text-xs font-medium text-red-800">
                          Motivo de rechazo: {{ p.rejection_note }}
                        </p>
                      }
                    </div>

                    <!-- Acciones del acreedor sobre abonos pendientes -->
                    @if (p.offset_id && p.status === 'pending') {
                      <a
                        routerLink="/offsets"
                        class="inline-flex min-h-9 items-center rounded-xl border border-amber-300 bg-amber-50 px-3 text-xs font-semibold text-amber-900 hover:bg-amber-100"
                      >
                        Gestionar desde Cuadres
                      </a>
                    } @else if (item.direction === 'owed_to_me' && p.status === 'pending' && item.status === 'open') {
                      <div class="flex flex-wrap gap-2">
                        @if (confirmingPaymentId() === p.id) {
                          <button
                            type="button"
                            (click)="onConfirmPayment(p.id)"
                            [disabled]="processingPaymentId() === p.id"
                            class="min-h-10 rounded-xl bg-emerald-800 px-3.5 text-xs font-semibold text-white hover:bg-emerald-900 disabled:opacity-50 cursor-pointer"
                          >
                            {{ processingPaymentId() === p.id ? 'Confirmando…' : 'Confirmar recepción' }}
                          </button>
                          <button
                            type="button"
                            (click)="confirmingPaymentId.set(null)"
                            class="min-h-10 rounded-xl border border-stone-300 bg-white px-3 text-xs font-medium text-stone-700 cursor-pointer"
                          >
                            Cancelar
                          </button>
                        } @else {
                          <button
                            type="button"
                            (click)="startConfirmPayment(p.id)"
                            class="min-h-10 rounded-xl bg-emerald-800 px-3.5 text-xs font-semibold text-white hover:bg-emerald-900 cursor-pointer"
                          >
                            Confirmar
                          </button>
                          <button
                            type="button"
                            (click)="startRejectPayment(p.id)"
                            class="min-h-10 rounded-xl border border-red-200 bg-white px-3.5 text-xs font-semibold text-red-800 hover:bg-red-50 cursor-pointer"
                          >
                            Rechazar
                          </button>
                        }
                      </div>
                    }
                  </div>

                  @if (rejectingPaymentId() === p.id) {
                    <div class="mt-3 flex flex-col gap-2 border-t border-stone-200 pt-3 sm:flex-row">
                      <input
                        type="text"
                        [value]="rejectionNote()"
                        (input)="onRejectionNoteInput($event)"
                        placeholder="Motivo del rechazo (opcional)"
                        class="min-h-10 flex-1 rounded-xl border border-stone-300 bg-white px-3 text-sm"
                      />
                      <div class="flex gap-2">
                        <button
                          type="button"
                          (click)="onRejectPayment(p.id)"
                          [disabled]="processingPaymentId() === p.id"
                          class="min-h-10 rounded-xl bg-red-700 px-4 text-xs font-semibold text-white hover:bg-red-800 disabled:opacity-50 cursor-pointer"
                        >
                          {{ processingPaymentId() === p.id ? 'Rechazando…' : 'Confirmar rechazo' }}
                        </button>
                        <button
                          type="button"
                          (click)="rejectingPaymentId.set(null)"
                          class="min-h-10 rounded-xl border border-stone-300 bg-white px-3 text-xs font-medium text-stone-700 cursor-pointer"
                        >
                          Cancelar
                        </button>
                      </div>
                    </div>
                  }
                </article>
              }
            </div>
          }
        </section>
      }
    </div>
  `,
})
export class DebtDetailPageComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly financeService = inject(FinanceService);
  private readonly fb = inject(FormBuilder);

  protected readonly loading = signal(true);
  protected readonly debt = signal<DebtDetail | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly feedback = signal<string | null>(null);
  protected readonly confirmingCancel = signal(false);
  protected readonly cancelling = signal(false);
  protected readonly editingExpense = signal(false);
  protected readonly savingExpense = signal(false);
  protected readonly submittingPayment = signal(false);
  protected readonly confirmingPaymentId = signal<string | null>(null);
  protected readonly rejectingPaymentId = signal<string | null>(null);
  protected readonly processingPaymentId = signal<string | null>(null);
  protected readonly rejectionNote = signal('');

  protected readonly editExpenseForm = this.fb.nonNullable.group({
    title: ['', [Validators.required, Validators.maxLength(160)]],
    amount: ['', [Validators.required, Validators.pattern(/^\d+(\.\d{1,2})?$/)]],
    expense_date: ['', [Validators.required]],
    direction: ['owed_to_me' as 'owed_to_me' | 'i_owe', [Validators.required]],
    description: ['', [Validators.maxLength(500)]],
  });

  protected readonly paymentForm = this.fb.nonNullable.group({
    amount: ['', [Validators.required, Validators.pattern(/^\d+(\.\d{1,2})?$/)]],
    payment_method: ['transfer' as PaymentMethod, [Validators.required]],
    note: ['', [Validators.maxLength(300)]],
  });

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

  protected methodLabel(method: PaymentMethod): string {
    if (method === 'cash') return 'Efectivo';
    if (method === 'transfer') return 'Transferencia';
    if (method === 'offset') return 'Cuadre de cuentas';
    return 'Otro';
  }

  protected statusLabel(status: string): string {
    if (status === 'pending') return 'Por confirmar';
    if (status === 'confirmed') return 'Confirmado';
    if (status === 'rejected') return 'Rechazado';
    return status;
  }

  protected fillFullAvailable(available: string): void {
    this.paymentForm.controls.amount.setValue(available);
  }

  protected onSubmitPayment(item: DebtDetail): void {
    this.error.set(null);
    this.feedback.set(null);

    if (this.paymentForm.invalid) {
      this.paymentForm.markAllAsTouched();
      this.error.set('Ingresa un monto positivo válido (máx. 2 decimales).');
      return;
    }

    const raw = this.paymentForm.getRawValue();
    const numAmount = Number.parseFloat(raw.amount);
    if (Number.isNaN(numAmount) || numAmount <= 0) {
      this.error.set('El monto del abono debe ser mayor que cero.');
      return;
    }

    this.submittingPayment.set(true);
    this.financeService
      .submitPayment(item.id, {
        amount: numAmount.toFixed(2),
        payment_method: raw.payment_method,
        note: raw.note.trim() || null,
      })
      .subscribe({
        next: (res) => {
          this.submittingPayment.set(false);
          this.debt.set(res.debt);
          this.paymentForm.reset({ amount: '', payment_method: 'transfer', note: '' });
          this.feedback.set(
            res.payment.status === 'confirmed'
              ? 'Pago recibido registrado y descontado del saldo.'
              : 'Abono registrado como “Por confirmar”.',
          );
        },
        error: (err: unknown) => {
          this.submittingPayment.set(false);
          this.error.set(this.extractError(err, 'No se pudo registrar el abono.'));
        },
      });
  }

  protected startConfirmPayment(paymentId: string): void {
    this.rejectingPaymentId.set(null);
    this.confirmingPaymentId.set(paymentId);
  }

  protected startRejectPayment(paymentId: string): void {
    this.confirmingPaymentId.set(null);
    this.rejectionNote.set('');
    this.rejectingPaymentId.set(paymentId);
  }

  protected onRejectionNoteInput(event: Event): void {
    this.rejectionNote.set((event.target as HTMLInputElement).value);
  }

  protected onConfirmPayment(paymentId: string): void {
    this.processingPaymentId.set(paymentId);
    this.error.set(null);
    this.feedback.set(null);

    this.financeService.confirmPayment(paymentId).subscribe({
      next: (res) => {
        this.processingPaymentId.set(null);
        this.confirmingPaymentId.set(null);
        this.debt.set(res.debt);
        this.feedback.set(
          res.debt.status === 'settled'
            ? 'Abono confirmado. ¡La deuda quedó saldada!'
            : 'Abono confirmado y descontado del saldo pendiente.',
        );
      },
      error: (err: unknown) => {
        this.processingPaymentId.set(null);
        this.confirmingPaymentId.set(null);
        this.error.set(this.extractError(err, 'No se pudo confirmar el abono.'));
      },
    });
  }

  protected onRejectPayment(paymentId: string): void {
    this.processingPaymentId.set(paymentId);
    this.error.set(null);
    this.feedback.set(null);

    this.financeService
      .rejectPayment(paymentId, { rejection_note: this.rejectionNote().trim() || null })
      .subscribe({
        next: (res) => {
          this.processingPaymentId.set(null);
          this.rejectingPaymentId.set(null);
          this.rejectionNote.set('');
          this.debt.set(res.debt);
          this.feedback.set('Abono rechazado. El saldo pendiente no fue modificado.');
        },
        error: (err: unknown) => {
          this.processingPaymentId.set(null);
          this.rejectingPaymentId.set(null);
          this.error.set(this.extractError(err, 'No se pudo rechazar el abono.'));
        },
      });
  }

  protected toggleEditExpense(item: DebtDetail): void {
    if (this.editingExpense()) {
      this.editingExpense.set(false);
      return;
    }
    this.error.set(null);
    this.feedback.set(null);
    this.editExpenseForm.reset({
      title: item.expense_title,
      amount: item.original_amount,
      expense_date: item.expense_date,
      direction: item.direction,
      description: item.expense_description ?? '',
    });
    if (item.can_edit_amount) {
      this.editExpenseForm.controls.amount.enable({ emitEvent: false });
      this.editExpenseForm.controls.direction.enable({ emitEvent: false });
    } else {
      this.editExpenseForm.controls.amount.disable({ emitEvent: false });
      this.editExpenseForm.controls.direction.disable({ emitEvent: false });
    }
    this.editingExpense.set(true);
  }

  protected onSaveExpenseEdit(item: DebtDetail): void {
    this.error.set(null);
    this.feedback.set(null);

    const raw = this.editExpenseForm.getRawValue();
    const cleanedTitle = raw.title.trim();
    const cleanedDescription = raw.description.trim();

    this.editExpenseForm.patchValue({ title: cleanedTitle }, { emitEvent: false });
    if (!cleanedTitle || this.editExpenseForm.invalid) {
      this.editExpenseForm.markAllAsTouched();
      this.error.set('Revisa los campos del gasto (concepto, monto positivo y fecha válida).');
      return;
    }

    const payload: {
      title: string;
      description: string | null;
      expense_date: string;
      amount?: string;
      swap_payer?: boolean;
    } = {
      title: cleanedTitle,
      description: cleanedDescription || null,
      expense_date: raw.expense_date,
    };

    if (item.can_edit_amount) {
      const parsedAmount = Number.parseFloat(raw.amount);
      if (Number.isNaN(parsedAmount) || parsedAmount <= 0) {
        this.error.set('El monto debe ser mayor que cero.');
        return;
      }
      payload.amount = parsedAmount.toFixed(2);
      if (raw.direction !== item.direction) {
        payload.swap_payer = true;
      }
    }

    this.savingExpense.set(true);
    this.financeService.updateExpense(item.expense_id, payload).subscribe({
      next: () => {
        this.savingExpense.set(false);
        this.editingExpense.set(false);
        this.feedback.set('Gasto actualizado correctamente.');
        this.loadDetail(item.id);
      },
      error: (err: unknown) => {
        this.savingExpense.set(false);
        this.error.set(this.extractError(err, 'No se pudo actualizar el gasto.'));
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
        const debtId = this.route.snapshot.paramMap.get('id');
        if (debtId) {
          this.loadDetail(debtId);
        }
      },
      error: (err: unknown) => {
        this.cancelling.set(false);
        this.confirmingCancel.set(false);
        this.error.set(this.extractError(err, 'No se pudo cancelar el gasto.'));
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

  private extractError(err: unknown, fallback: string): string {
    if (err instanceof HttpErrorResponse && typeof err.error?.detail === 'string') {
      return err.error.detail;
    }
    return fallback;
  }
}
