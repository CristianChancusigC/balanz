import { HttpErrorResponse } from '@angular/common/http';
import { Component, OnInit, inject, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';

import {
  OffsetBalancePair,
  OffsetCandidateSummary,
  OffsetDetail,
  OffsetPaymentItem,
  OffsetPreviewResponse,
  OffsetStatus,
} from '../../core/models/finance.model';
import { FinanceService } from '../../core/services/finance.service';
import { MoneyPipe } from '../../shared/pipes/money.pipe';

@Component({
  selector: 'app-offsets-page',
  imports: [RouterLink, MoneyPipe],
  template: `
    <div class="space-y-6">
      <header class="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p class="text-xs font-semibold uppercase tracking-wider text-emerald-700">
            Compensación bilateral
          </p>
          <h1 class="mt-1 text-2xl font-bold tracking-tight text-stone-900">Cuadre de cuentas</h1>
          <p class="mt-0.5 text-sm text-stone-600">
            Cruza lo que te deben con lo que debes a la misma persona sin hacer transferencias dobles.
          </p>
        </div>

        <a
          routerLink="/dashboard"
          class="inline-flex min-h-10 items-center justify-center rounded-xl border border-stone-300 bg-white px-4 text-xs font-semibold text-stone-700 hover:bg-stone-50"
        >
          Volver al inicio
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

      <!-- Cuadres pendientes por confirmar (enviados por otra persona) -->
      @if (pendingForMe().length > 0) {
        <section class="rounded-2xl border border-amber-200 bg-amber-50/50 p-4 sm:p-5 space-y-3" aria-label="Cuadres por confirmar">
          <div>
            <h2 class="text-base font-semibold text-amber-950">
              Cuadres por confirmar ({{ pendingForMe().length }})
            </h2>
            <p class="text-xs text-amber-900/80">
              Revisa las deudas que se cruzarán en ambos sentidos antes de confirmar.
            </p>
          </div>

          <div class="space-y-3">
            @for (off of pendingForMe(); track off.id) {
              <article class="rounded-xl border border-amber-200/80 bg-white p-4 shadow-xs space-y-3.5">
                <div class="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div class="space-y-1">
                    <span class="inline-flex rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-semibold text-amber-900">
                      Propuesto por {{ off.proposer_name }}
                    </span>
                    @if (off.note) {
                      <p class="text-xs text-stone-600">Nota: “{{ off.note }}”</p>
                    }
                  </div>

                  <div class="flex flex-wrap gap-2">
                    @if (confirmingId() === off.id) {
                      <button
                        type="button"
                        (click)="onConfirmOffset(off.id)"
                        [disabled]="processingId() === off.id"
                        class="min-h-10 rounded-xl bg-emerald-800 px-3.5 text-xs font-semibold text-white hover:bg-emerald-900 disabled:opacity-50 cursor-pointer"
                      >
                        {{ processingId() === off.id ? 'Confirmando…' : 'Sí, aplicar cuadre' }}
                      </button>
                      <button
                        type="button"
                        (click)="confirmingId.set(null)"
                        class="min-h-10 rounded-xl border border-stone-300 px-3 text-xs font-medium text-stone-700 cursor-pointer"
                      >
                        Volver
                      </button>
                    } @else {
                      <button
                        type="button"
                        (click)="startConfirm(off.id)"
                        class="min-h-10 rounded-xl bg-emerald-800 px-3.5 text-xs font-semibold text-white hover:bg-emerald-900 cursor-pointer"
                      >
                        Confirmar cuadre
                      </button>
                      <button
                        type="button"
                        (click)="startReject(off.id)"
                        class="min-h-10 rounded-xl border border-red-200 px-3.5 text-xs font-semibold text-red-800 hover:bg-red-50 cursor-pointer"
                      >
                        Rechazar
                      </button>
                    }
                  </div>
                </div>

                <!-- Resultado si confirma el cuadre -->
                <div class="rounded-xl border border-stone-200 bg-stone-50 p-3.5 space-y-1">
                  <p class="text-[11px] font-semibold uppercase tracking-wider text-stone-500">
                    Si confirmas este cuadre
                  </p>

                  @if (off.summary_after; as after) {
                    @if (balanceOutcome(after) === 'owed_to_me') {
                      <p class="text-base font-bold tabular-nums text-emerald-800">
                        {{ off.proposer_name }} te deberá {{ after.owed_to_me | money: off.currency: false }}
                      </p>
                      <p class="text-xs text-stone-600">
                        Tú quedarás al día · Se cruzan
                        <strong class="font-semibold text-stone-800">
                          {{ off.total_amount | money: off.currency: false }}
                        </strong>
                        de ambos lados.
                      </p>
                    } @else if (balanceOutcome(after) === 'i_owe') {
                      <p class="text-base font-bold tabular-nums text-rose-700">
                        Le deberás {{ after.i_owe | money: off.currency: false }} a {{ off.proposer_name }}
                      </p>
                      <p class="text-xs text-stone-600">
                        {{ off.proposer_name }} quedará al día contigo · Se cruzan
                        <strong class="font-semibold text-stone-800">
                          {{ off.total_amount | money: off.currency: false }}
                        </strong>
                        de ambos lados.
                      </p>
                    } @else if (balanceOutcome(after) === 'even') {
                      <p class="text-base font-bold text-emerald-800">Quedarán a mano</p>
                      <p class="text-xs text-stone-600">
                        Ninguno deberá nada · Se cruzan
                        <strong class="font-semibold text-stone-800">
                          {{ off.total_amount | money: off.currency: false }}
                        </strong>
                        de ambos lados.
                      </p>
                    } @else {
                      <p class="text-base font-bold tabular-nums text-emerald-800">
                        Se cruzarán {{ off.total_amount | money: off.currency: false }}
                      </p>
                      <p class="text-xs text-stone-600">
                        {{ off.proposer_name }} te deberá
                        <strong class="font-semibold text-emerald-800">
                          {{ after.owed_to_me | money: off.currency: false }}
                        </strong>
                        y tú le deberás
                        <strong class="font-semibold text-rose-700">
                          {{ after.i_owe | money: off.currency: false }}
                        </strong>.
                      </p>
                    }
                  } @else {
                    <p class="text-base font-bold tabular-nums text-stone-900">
                      Se cruzarán {{ off.total_amount | money: off.currency: false }} de ambos lados
                    </p>
                  }
                </div>

                <!-- Deudas que se ajustan -->
                <div class="grid grid-cols-1 gap-3 sm:grid-cols-2 text-xs">
                  <div class="rounded-xl border border-stone-200 bg-stone-50/70 p-3 space-y-2">
                    <p class="font-semibold text-emerald-800">
                      De lo que te debe ({{ off.owed_to_me_items.length }})
                    </p>
                    @for (it of off.owed_to_me_items; track it.payment_id) {
                      <div class="flex items-start justify-between gap-2 border-t border-stone-200/70 pt-2 first:border-t-0 first:pt-0">
                        <div class="min-w-0">
                          <p class="truncate font-medium text-stone-900">{{ it.expense_title }}</p>
                          <p class="mt-0.5 text-[11px] tabular-nums text-stone-500">
                            @if (willItemSettle(it)) {
                              {{ it.debt_remaining_amount | money: off.currency: false }} →
                              <strong class="font-semibold text-emerald-800">Saldada</strong>
                            } @else {
                              {{ it.debt_remaining_amount | money: off.currency: false }} →
                              Queda
                              <strong class="font-semibold text-stone-700">
                                {{ itemRemainingAfter(it) | money: off.currency: false }}
                              </strong>
                            }
                          </p>
                        </div>
                        @if (willItemSettle(it)) {
                          <span class="shrink-0 rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-900">
                            Saldada
                          </span>
                        } @else {
                          <span class="shrink-0 rounded-full bg-stone-100 px-2 py-0.5 text-[11px] font-semibold tabular-nums text-stone-700">
                            Baja {{ it.amount | money: off.currency: false }}
                          </span>
                        }
                      </div>
                    }
                  </div>

                  <div class="rounded-xl border border-stone-200 bg-stone-50/70 p-3 space-y-2">
                    <p class="font-semibold text-rose-700">
                      De lo que le debes ({{ off.i_owe_items.length }})
                    </p>
                    @for (it of off.i_owe_items; track it.payment_id) {
                      <div class="flex items-start justify-between gap-2 border-t border-stone-200/70 pt-2 first:border-t-0 first:pt-0">
                        <div class="min-w-0">
                          <p class="truncate font-medium text-stone-900">{{ it.expense_title }}</p>
                          <p class="mt-0.5 text-[11px] tabular-nums text-stone-500">
                            @if (willItemSettle(it)) {
                              {{ it.debt_remaining_amount | money: off.currency: false }} →
                              <strong class="font-semibold text-emerald-800">Saldada</strong>
                            } @else {
                              {{ it.debt_remaining_amount | money: off.currency: false }} →
                              Queda
                              <strong class="font-semibold text-stone-700">
                                {{ itemRemainingAfter(it) | money: off.currency: false }}
                              </strong>
                            }
                          </p>
                        </div>
                        @if (willItemSettle(it)) {
                          <span class="shrink-0 rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-900">
                            Saldada
                          </span>
                        } @else {
                          <span class="shrink-0 rounded-full bg-stone-100 px-2 py-0.5 text-[11px] font-semibold tabular-nums text-stone-700">
                            Baja {{ it.amount | money: off.currency: false }}
                          </span>
                        }
                      </div>
                    }
                  </div>
                </div>

                @if (rejectingId() === off.id) {
                  <div class="flex flex-col gap-2 border-t border-stone-200 pt-3 sm:flex-row">
                    <input
                      type="text"
                      [value]="rejectionNote()"
                      (input)="rejectionNote.set($any($event.target).value)"
                      placeholder="Motivo del rechazo (opcional)"
                      class="min-h-10 flex-1 rounded-xl border border-stone-300 px-3 text-sm"
                    />
                    <div class="flex gap-2">
                      <button
                        type="button"
                        (click)="onRejectOffset(off.id)"
                        [disabled]="processingId() === off.id"
                        class="min-h-10 rounded-xl bg-red-700 px-4 text-xs font-semibold text-white hover:bg-red-800 disabled:opacity-50 cursor-pointer"
                      >
                        {{ processingId() === off.id ? 'Rechazando…' : 'Confirmar rechazo' }}
                      </button>
                      <button
                        type="button"
                        (click)="rejectingId.set(null)"
                        class="min-h-10 rounded-xl border border-stone-300 px-3 text-xs font-medium text-stone-700 cursor-pointer"
                      >
                        Cancelar
                      </button>
                    </div>
                  </div>
                }
              </article>
            }
          </div>
        </section>
      }

      <!-- Nuevo cuadre -->
      <section class="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs space-y-4">
        <div>
          <h2 class="text-base font-semibold text-stone-900">Iniciar un nuevo cuadre</h2>
          <p class="text-xs text-stone-600">
            Solo aparecen personas con las que tienes deudas abiertas en ambos sentidos (te deben y les debes).
          </p>
        </div>

        @if (loadingCandidates()) {
          <div class="h-24 animate-pulse rounded-xl bg-stone-100"></div>
        } @else if (candidates().length === 0) {
          <p class="rounded-xl border border-dashed border-stone-200 p-6 text-center text-sm text-stone-500">
            No tienes cuentas cruzadas pendientes para cuadrar en este momento.
          </p>
        } @else {
          <!-- Selector de persona -->
          <div class="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            @for (cand of candidates(); track cand.counterparty_kind + ':' + cand.counterparty_id) {
              <button
                type="button"
                (click)="selectCandidate(cand)"
                [class.border-emerald-700]="isSelectedCandidate(cand)"
                [class.bg-emerald-50]="isSelectedCandidate(cand)"
                class="flex items-center justify-between gap-3 rounded-xl border border-stone-200 bg-stone-50/70 p-3.5 text-left transition hover:border-emerald-400 cursor-pointer"
              >
                <div class="min-w-0">
                  <div class="flex items-center gap-2">
                    <span class="truncate text-sm font-semibold text-stone-900">{{ cand.display_name }}</span>
                    @if (cand.is_guest_unlinked) {
                      <span class="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-900">
                        Invitado
                      </span>
                    }
                  </div>
                  <p class="mt-0.5 text-xs text-stone-600">
                    Te debe {{ cand.owed_to_me_available | money: cand.currency: false }} ·
                    Debes {{ cand.i_owe_available | money: cand.currency: false }}
                  </p>
                </div>
                <div class="shrink-0 text-right">
                  <p class="text-[11px] text-stone-500">Se cruzan</p>
                  <p class="text-sm font-bold tabular-nums text-emerald-800">
                    {{ cand.max_offset_amount | money: cand.currency: false }}
                  </p>
                </div>
              </button>
            }
          </div>

          <!-- Selección de deudas con checkboxes (Opción A: FIFO + checkboxes) -->
          @if (selectedCandidate(); as cand) {
            <div class="border-t border-stone-200 pt-4 space-y-4">
              <div class="flex flex-wrap items-center justify-between gap-2">
                <h3 class="text-sm font-semibold text-stone-900">
                  Deudas con {{ cand.display_name }} (selecciona cuáles cruzar)
                </h3>
                <span class="text-xs text-stone-500">Se aplican desde las más antiguas (FIFO)</span>
              </div>

              <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <!-- Columna Me deben -->
                <div class="rounded-xl border border-stone-200 bg-stone-50/50 p-3.5 space-y-2">
                  <p class="text-xs font-semibold uppercase tracking-wide text-emerald-800">
                    {{ cand.display_name }} te debe ({{ cand.owed_to_me_debts.length }})
                  </p>
                  @for (d of cand.owed_to_me_debts; track d.debt_id) {
                    <label class="flex cursor-pointer items-start gap-2.5 rounded-lg border border-stone-200 bg-white p-2.5 text-xs">
                      <input
                        type="checkbox"
                        [checked]="selectedOwedIds().has(d.debt_id)"
                        (change)="toggleDebtSelection('owed_to_me', d.debt_id)"
                        class="mt-0.5 h-4 w-4 accent-emerald-800"
                      />
                      <span class="min-w-0 flex-1">
                        <span class="block truncate font-semibold text-stone-900">{{ d.expense_title }}</span>
                        <span class="text-stone-500">{{ d.expense_date }}</span>
                      </span>
                      <span class="shrink-0 font-bold tabular-nums text-emerald-800">
                        {{ d.available_amount | money: cand.currency: false }}
                      </span>
                    </label>
                  }
                </div>

                <!-- Columna Le debo -->
                <div class="rounded-xl border border-stone-200 bg-stone-50/50 p-3.5 space-y-2">
                  <p class="text-xs font-semibold uppercase tracking-wide text-rose-700">
                    Tú le debes a {{ cand.display_name }} ({{ cand.i_owe_debts.length }})
                  </p>
                  @for (d of cand.i_owe_debts; track d.debt_id) {
                    <label class="flex cursor-pointer items-start gap-2.5 rounded-lg border border-stone-200 bg-white p-2.5 text-xs">
                      <input
                        type="checkbox"
                        [checked]="selectedIOweIds().has(d.debt_id)"
                        (change)="toggleDebtSelection('i_owe', d.debt_id)"
                        class="mt-0.5 h-4 w-4 accent-emerald-800"
                      />
                      <span class="min-w-0 flex-1">
                        <span class="block truncate font-semibold text-stone-900">{{ d.expense_title }}</span>
                        <span class="text-stone-500">{{ d.expense_date }}</span>
                      </span>
                      <span class="shrink-0 font-bold tabular-nums text-rose-700">
                        {{ d.available_amount | money: cand.currency: false }}
                      </span>
                    </label>
                  }
                </div>
              </div>

              <!-- Vista previa del resultado -->
              @if (previewing()) {
                <div class="rounded-xl border border-stone-200 p-4 text-center text-xs text-stone-500">
                  Calculando vista previa del cuadre…
                </div>
              } @else if (preview(); as prev) {
                <div class="rounded-2xl border border-emerald-300 bg-emerald-50/40 p-4 sm:p-5 space-y-4">
                  <div>
                    <h3 class="text-sm font-semibold text-emerald-950">Vista previa del cuadre</h3>
                    <p class="text-xs text-emerald-900/80">
                      Así quedarán tus cuentas con {{ prev.counterparty_display_name }} después del cruce.
                    </p>
                  </div>

                  <!-- Resultado final principal -->
                  <div class="rounded-xl border border-emerald-200 bg-white p-4 space-y-1">
                    <p class="text-[11px] font-semibold uppercase tracking-wider text-stone-500">
                      {{ previewOutcome(prev) === 'mixed' ? 'Resultado parcial' : 'Resultado final' }}
                    </p>

                    @if (previewOutcome(prev) === 'owed_to_me') {
                      <p class="text-lg font-bold tabular-nums text-emerald-800">
                        {{ prev.counterparty_display_name }} te deberá
                        {{ prev.summary_after.owed_to_me | money: prev.currency: false }}
                      </p>
                      <p class="text-xs text-stone-600">
                        Tú quedarás al día · Se cruzan
                        <strong class="font-semibold text-stone-800">
                          {{ prev.offset_amount | money: prev.currency: false }}
                        </strong>
                        de ambos lados.
                      </p>
                    } @else if (previewOutcome(prev) === 'i_owe') {
                      <p class="text-lg font-bold tabular-nums text-rose-700">
                        Le deberás {{ prev.summary_after.i_owe | money: prev.currency: false }} a
                        {{ prev.counterparty_display_name }}
                      </p>
                      <p class="text-xs text-stone-600">
                        {{ prev.counterparty_display_name }} quedará al día contigo · Se cruzan
                        <strong class="font-semibold text-stone-800">
                          {{ prev.offset_amount | money: prev.currency: false }}
                        </strong>
                        de ambos lados.
                      </p>
                    } @else if (previewOutcome(prev) === 'even') {
                      <p class="text-lg font-bold text-emerald-800">Quedarán a mano</p>
                      <p class="text-xs text-stone-600">
                        Ninguno deberá nada · Se cruzan
                        <strong class="font-semibold text-stone-800">
                          {{ prev.offset_amount | money: prev.currency: false }}
                        </strong>
                        de ambos lados.
                      </p>
                    } @else {
                      <p class="text-lg font-bold tabular-nums text-emerald-800">
                        Se cruzarán {{ prev.offset_amount | money: prev.currency: false }}
                      </p>
                      <p class="text-xs text-stone-600">
                        {{ prev.counterparty_display_name }} te deberá
                        <strong class="font-semibold text-emerald-800">
                          {{ prev.summary_after.owed_to_me | money: prev.currency: false }}
                        </strong>
                        y tú le deberás
                        <strong class="font-semibold text-rose-700">
                          {{ prev.summary_after.i_owe | money: prev.currency: false }}
                        </strong>
                        (según las deudas seleccionadas).
                      </p>
                    }
                  </div>

                  <!-- Resumen Antes -> Ahora -->
                  <div class="grid grid-cols-1 gap-2 sm:grid-cols-2 text-xs">
                    <div class="rounded-xl border border-stone-200 bg-white p-3">
                      <p class="text-stone-500">Lo que {{ prev.counterparty_display_name }} te debe</p>
                      <p class="mt-1 flex flex-wrap items-center gap-1.5 font-semibold tabular-nums text-stone-700">
                        <span>{{ prev.summary_before.owed_to_me | money: prev.currency: false }}</span>
                        <span class="text-stone-400">→</span>
                        @if (asNumber(prev.summary_after.owed_to_me) <= 0) {
                          <strong class="text-emerald-800">Al día</strong>
                        } @else {
                          <strong class="text-emerald-800">
                            {{ prev.summary_after.owed_to_me | money: prev.currency: false }}
                          </strong>
                        }
                      </p>
                    </div>

                    <div class="rounded-xl border border-stone-200 bg-white p-3">
                      <p class="text-stone-500">Lo que le debes a {{ prev.counterparty_display_name }}</p>
                      <p class="mt-1 flex flex-wrap items-center gap-1.5 font-semibold tabular-nums text-stone-700">
                        <span>{{ prev.summary_before.i_owe | money: prev.currency: false }}</span>
                        <span class="text-stone-400">→</span>
                        @if (asNumber(prev.summary_after.i_owe) <= 0) {
                          <strong class="text-emerald-800">Al día</strong>
                        } @else {
                          <strong class="text-rose-700">
                            {{ prev.summary_after.i_owe | money: prev.currency: false }}
                          </strong>
                        }
                      </p>
                    </div>
                  </div>

                  <!-- Detalle de deudas afectadas -->
                  <div class="space-y-2">
                    <p class="text-xs font-semibold text-stone-700">Cómo se ajusta cada deuda</p>
                    <div class="grid grid-cols-1 gap-3 sm:grid-cols-2 text-xs">
                      <div class="rounded-xl border border-stone-200 bg-white p-3 space-y-2">
                        <p class="font-semibold text-emerald-800">
                          De lo que te debe ({{ prev.owed_to_me_allocations.length }})
                        </p>
                        @for (a of prev.owed_to_me_allocations; track a.debt_id) {
                          <div class="flex items-start justify-between gap-2 border-t border-stone-100 pt-2 first:border-t-0 first:pt-0">
                            <div class="min-w-0">
                              <p class="truncate font-medium text-stone-900">{{ a.expense_title }}</p>
                              <p class="mt-0.5 text-[11px] tabular-nums text-stone-500">
                                @if (a.will_settle) {
                                  {{ a.remaining_before | money: prev.currency: false }} →
                                  <strong class="font-semibold text-emerald-800">Saldada</strong>
                                } @else {
                                  {{ a.remaining_before | money: prev.currency: false }} →
                                  Queda
                                  <strong class="font-semibold text-stone-700">
                                    {{ a.remaining_after | money: prev.currency: false }}
                                  </strong>
                                }
                              </p>
                            </div>
                            @if (a.will_settle) {
                              <span class="shrink-0 rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-900">
                                Saldada
                              </span>
                            } @else {
                              <span class="shrink-0 rounded-full bg-stone-100 px-2 py-0.5 text-[11px] font-semibold tabular-nums text-stone-700">
                                Baja {{ a.offset_amount | money: prev.currency: false }}
                              </span>
                            }
                          </div>
                        }
                      </div>

                      <div class="rounded-xl border border-stone-200 bg-white p-3 space-y-2">
                        <p class="font-semibold text-rose-700">
                          De lo que le debes ({{ prev.i_owe_allocations.length }})
                        </p>
                        @for (a of prev.i_owe_allocations; track a.debt_id) {
                          <div class="flex items-start justify-between gap-2 border-t border-stone-100 pt-2 first:border-t-0 first:pt-0">
                            <div class="min-w-0">
                              <p class="truncate font-medium text-stone-900">{{ a.expense_title }}</p>
                              <p class="mt-0.5 text-[11px] tabular-nums text-stone-500">
                                @if (a.will_settle) {
                                  {{ a.remaining_before | money: prev.currency: false }} →
                                  <strong class="font-semibold text-emerald-800">Saldada</strong>
                                } @else {
                                  {{ a.remaining_before | money: prev.currency: false }} →
                                  Queda
                                  <strong class="font-semibold text-stone-700">
                                    {{ a.remaining_after | money: prev.currency: false }}
                                  </strong>
                                }
                              </p>
                            </div>
                            @if (a.will_settle) {
                              <span class="shrink-0 rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-900">
                                Saldada
                              </span>
                            } @else {
                              <span class="shrink-0 rounded-full bg-stone-100 px-2 py-0.5 text-[11px] font-semibold tabular-nums text-stone-700">
                                Baja {{ a.offset_amount | money: prev.currency: false }}
                              </span>
                            }
                          </div>
                        }
                      </div>
                    </div>
                  </div>

                  <p class="text-xs text-stone-600">
                    @if (prev.requires_confirmation) {
                      Se enviará una propuesta para que {{ prev.counterparty_display_name }} la confirme antes de aplicar el cuadre.
                    } @else {
                      Como es un invitado sin cuenta, el cuadre se aplicará de inmediato con trazabilidad.
                    }
                  </p>

                  <div class="flex flex-col gap-3 sm:flex-row sm:items-center">
                    <input
                      type="text"
                      [value]="offsetNote()"
                      (input)="offsetNote.set($any($event.target).value)"
                      placeholder="Nota opcional para el cuadre (ej. Cuadre del mes)"
                      class="min-h-11 flex-1 rounded-xl border border-stone-300 bg-white px-3 text-sm"
                    />
                    <button
                      type="button"
                      (click)="onSubmitOffset()"
                      [disabled]="submitting()"
                      class="min-h-11 rounded-xl bg-emerald-800 px-5 text-sm font-semibold text-white hover:bg-emerald-900 disabled:opacity-50 cursor-pointer"
                    >
                      {{
                        submitting()
                          ? 'Enviando…'
                          : prev.requires_confirmation
                            ? 'Proponer cuadre'
                            : 'Aplicar cuadre'
                      }}
                    </button>
                  </div>
                </div>
              }
            </div>
          }
        }
      </section>

      <!-- Historial de cuadres -->
      <section class="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs space-y-3">
        <h2 class="text-base font-semibold text-stone-900">Historial de cuadres</h2>

        @if (historyOffsets().length === 0) {
          <p class="text-sm text-stone-500">Todavía no has registrado cuadres de cuentas.</p>
        } @else {
          <div class="space-y-3">
            @for (off of historyOffsets(); track off.id) {
              <article class="rounded-xl border border-stone-200 bg-stone-50/70 p-4 space-y-2.5">
                <div class="flex flex-wrap items-center justify-between gap-2">
                  <div class="flex flex-wrap items-center gap-2">
                    <p class="text-sm font-bold tabular-nums text-stone-900">
                      {{ off.total_amount | money: off.currency }}
                    </p>
                    <span class="text-xs text-stone-600">con {{ off.counterparty_display_name }}</span>
                    <span
                      class="inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-semibold"
                      [class.bg-amber-100]="off.status === 'pending'"
                      [class.text-amber-900]="off.status === 'pending'"
                      [class.bg-emerald-100]="off.status === 'confirmed'"
                      [class.text-emerald-900]="off.status === 'confirmed'"
                      [class.bg-red-100]="off.status === 'rejected'"
                      [class.text-red-900]="off.status === 'rejected'"
                      [class.bg-stone-200]="off.status === 'cancelled'"
                      [class.text-stone-700]="off.status === 'cancelled'"
                    >
                      {{ statusLabel(off.status) }}
                    </span>
                  </div>

                  @if (off.can_cancel) {
                    <button
                      type="button"
                      (click)="onCancelOffset(off.id)"
                      [disabled]="processingId() === off.id"
                      class="min-h-9 rounded-lg border border-red-200 bg-white px-3 text-xs font-semibold text-red-800 hover:bg-red-50 disabled:opacity-50 cursor-pointer"
                    >
                      {{ processingId() === off.id ? 'Cancelando…' : 'Retirar propuesta' }}
                    </button>
                  }
                </div>

                @if (off.note) {
                  <p class="text-xs text-stone-600">Nota: {{ off.note }}</p>
                }
                @if (off.rejection_note) {
                  <p class="text-xs text-red-800">Motivo de rechazo: {{ off.rejection_note }}</p>
                }

                <div class="grid grid-cols-1 gap-2 sm:grid-cols-2 text-xs text-stone-600">
                  <div>
                    <p class="font-semibold text-emerald-800">A tu favor:</p>
                    @for (it of off.owed_to_me_items; track it.payment_id) {
                      <p>
                        <a [routerLink]="['/debts', it.debt_id]" class="hover:underline">
                          {{ it.expense_title }}
                        </a>
                        ({{ it.amount | money: off.currency }})
                      </p>
                    }
                  </div>
                  <div>
                    <p class="font-semibold text-rose-700">A su favor:</p>
                    @for (it of off.i_owe_items; track it.payment_id) {
                      <p>
                        <a [routerLink]="['/debts', it.debt_id]" class="hover:underline">
                          {{ it.expense_title }}
                        </a>
                        ({{ it.amount | money: off.currency }})
                      </p>
                    }
                  </div>
                </div>
              </article>
            }
          </div>
        }
      </section>
    </div>
  `,
})
export class OffsetsPageComponent implements OnInit {
  private readonly financeService = inject(FinanceService);
  private readonly route = inject(ActivatedRoute);

  protected readonly loadingCandidates = signal(true);
  protected readonly candidates = signal<OffsetCandidateSummary[]>([]);
  protected readonly selectedCandidate = signal<OffsetCandidateSummary | null>(null);
  protected readonly selectedOwedIds = signal<Set<string>>(new Set());
  protected readonly selectedIOweIds = signal<Set<string>>(new Set());
  protected readonly previewing = signal(false);
  protected readonly preview = signal<OffsetPreviewResponse | null>(null);
  protected readonly offsetNote = signal('');
  protected readonly submitting = signal(false);

  protected readonly pendingForMe = signal<OffsetDetail[]>([]);
  protected readonly historyOffsets = signal<OffsetDetail[]>([]);
  protected readonly confirmingId = signal<string | null>(null);
  protected readonly rejectingId = signal<string | null>(null);
  protected readonly rejectionNote = signal('');
  protected readonly processingId = signal<string | null>(null);

  protected readonly feedback = signal<string | null>(null);
  protected readonly error = signal<string | null>(null);

  ngOnInit(): void {
    this.loadAll();
  }

  protected asNumber(value: string): number {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : 0;
  }

  protected previewOutcome(prev: OffsetPreviewResponse): 'owed_to_me' | 'i_owe' | 'even' | 'mixed' {
    return this.balanceOutcome(prev.summary_after);
  }

  protected balanceOutcome(pair: OffsetBalancePair): 'owed_to_me' | 'i_owe' | 'even' | 'mixed' {
    const afterOwed = this.asNumber(pair.owed_to_me);
    const afterIOwe = this.asNumber(pair.i_owe);
    if (afterOwed > 0 && afterIOwe <= 0) {
      return 'owed_to_me';
    }
    if (afterIOwe > 0 && afterOwed <= 0) {
      return 'i_owe';
    }
    if (afterOwed <= 0 && afterIOwe <= 0) {
      return 'even';
    }
    return 'mixed';
  }

  protected itemRemainingAfter(item: OffsetPaymentItem): string {
    const remaining = Math.max(0, this.asNumber(item.debt_remaining_amount) - this.asNumber(item.amount));
    return remaining.toFixed(2);
  }

  protected willItemSettle(item: OffsetPaymentItem): boolean {
    return this.asNumber(this.itemRemainingAfter(item)) <= 0;
  }

  protected statusLabel(status: OffsetStatus): string {
    switch (status) {
      case 'pending':
        return 'Por confirmar';
      case 'confirmed':
        return 'Confirmado';
      case 'rejected':
        return 'Rechazado';
      case 'cancelled':
        return 'Cancelado';
    }
  }

  protected isSelectedCandidate(cand: OffsetCandidateSummary): boolean {
    const sel = this.selectedCandidate();
    return (
      sel !== null &&
      sel.counterparty_kind === cand.counterparty_kind &&
      sel.counterparty_id === cand.counterparty_id
    );
  }

  protected selectCandidate(cand: OffsetCandidateSummary): void {
    this.error.set(null);
    this.selectedCandidate.set(cand);
    this.selectedOwedIds.set(new Set(cand.owed_to_me_debts.map((d) => d.debt_id)));
    this.selectedIOweIds.set(new Set(cand.i_owe_debts.map((d) => d.debt_id)));
    this.offsetNote.set('');
    this.refreshPreview();
  }

  protected toggleDebtSelection(side: 'owed_to_me' | 'i_owe', debtId: string): void {
    const target = side === 'owed_to_me' ? this.selectedOwedIds : this.selectedIOweIds;
    const next = new Set(target());
    if (next.has(debtId)) {
      next.delete(debtId);
    } else {
      next.add(debtId);
    }
    target.set(next);
    this.refreshPreview();
  }

  protected onSubmitOffset(): void {
    const cand = this.selectedCandidate();
    if (!cand) {
      return;
    }
    this.submitting.set(true);
    this.error.set(null);
    this.feedback.set(null);

    this.financeService
      .createOffset({
        counterparty_kind: cand.counterparty_kind,
        counterparty_id: cand.counterparty_id,
        owed_to_me_debt_ids: Array.from(this.selectedOwedIds()),
        i_owe_debt_ids: Array.from(this.selectedIOweIds()),
        note: this.offsetNote().trim() || null,
      })
      .subscribe({
        next: (created) => {
          this.submitting.set(false);
          this.preview.set(null);
          this.selectedCandidate.set(null);
          this.offsetNote.set('');
          this.feedback.set(
            created.status === 'confirmed'
              ? `Cuadre de ${created.currency} ${created.total_amount} aplicado correctamente.`
              : `Propuesta de cuadre enviada a ${created.counterparty_display_name}. Queda pendiente de confirmación.`,
          );
          this.loadAll();
        },
        error: (err: unknown) => {
          this.submitting.set(false);
          this.error.set(this.extractError(err, 'No se pudo registrar el cuadre de cuentas.'));
        },
      });
  }

  protected startConfirm(id: string): void {
    this.rejectingId.set(null);
    this.confirmingId.set(id);
  }

  protected startReject(id: string): void {
    this.confirmingId.set(null);
    this.rejectionNote.set('');
    this.rejectingId.set(id);
  }

  protected onConfirmOffset(id: string): void {
    this.processingId.set(id);
    this.error.set(null);
    this.feedback.set(null);
    this.financeService.confirmOffset(id).subscribe({
      next: (res) => {
        this.processingId.set(null);
        this.confirmingId.set(null);
        this.feedback.set(
          `Cuadre de ${res.currency} ${res.total_amount} confirmado y aplicado a todas las deudas involucradas.`,
        );
        this.loadAll();
      },
      error: (err: unknown) => {
        this.processingId.set(null);
        this.confirmingId.set(null);
        this.error.set(this.extractError(err, 'No se pudo confirmar el cuadre.'));
      },
    });
  }

  protected onRejectOffset(id: string): void {
    this.processingId.set(id);
    this.error.set(null);
    this.feedback.set(null);
    this.financeService.rejectOffset(id, this.rejectionNote().trim() || null).subscribe({
      next: () => {
        this.processingId.set(null);
        this.rejectingId.set(null);
        this.rejectionNote.set('');
        this.feedback.set('Cuadre rechazado. Los saldos no fueron modificados.');
        this.loadAll();
      },
      error: (err: unknown) => {
        this.processingId.set(null);
        this.rejectingId.set(null);
        this.error.set(this.extractError(err, 'No se pudo rechazar el cuadre.'));
      },
    });
  }

  protected onCancelOffset(id: string): void {
    this.processingId.set(id);
    this.error.set(null);
    this.feedback.set(null);
    this.financeService.cancelOffset(id).subscribe({
      next: () => {
        this.processingId.set(null);
        this.feedback.set('Propuesta de cuadre cancelada.');
        this.loadAll();
      },
      error: (err: unknown) => {
        this.processingId.set(null);
        this.error.set(this.extractError(err, 'No se pudo cancelar el cuadre.'));
      },
    });
  }

  private refreshPreview(): void {
    const cand = this.selectedCandidate();
    if (!cand) {
      this.preview.set(null);
      return;
    }
    const owedIds = Array.from(this.selectedOwedIds());
    const iOweIds = Array.from(this.selectedIOweIds());
    if (owedIds.length === 0 || iOweIds.length === 0) {
      this.preview.set(null);
      this.error.set('Selecciona al menos una deuda de cada lado para calcular el cuadre.');
      return;
    }

    this.error.set(null);
    this.previewing.set(true);
    this.financeService
      .previewOffset({
        counterparty_kind: cand.counterparty_kind,
        counterparty_id: cand.counterparty_id,
        owed_to_me_debt_ids: owedIds,
        i_owe_debt_ids: iOweIds,
      })
      .subscribe({
        next: (prev) => {
          this.previewing.set(false);
          this.preview.set(prev);
        },
        error: (err: unknown) => {
          this.previewing.set(false);
          this.preview.set(null);
          this.error.set(this.extractError(err, 'No se pudo calcular la vista previa del cuadre.'));
        },
      });
  }

  private loadAll(): void {
    this.loadingCandidates.set(true);
    const preKind = this.route.snapshot.queryParamMap.get('kind');
    const preId = this.route.snapshot.queryParamMap.get('id');

    this.financeService.getOffsetCandidates().subscribe({
      next: (res) => {
        this.candidates.set(res.items);
        this.loadingCandidates.set(false);
        if (preKind && preId && !this.selectedCandidate()) {
          const match = res.items.find(
            (c) => c.counterparty_kind === preKind && c.counterparty_id === preId,
          );
          if (match) {
            this.selectCandidate(match);
          }
        }
      },
      error: () => {
        this.loadingCandidates.set(false);
      },
    });

    this.financeService.getPendingOffsets().subscribe({
      next: (res) => this.pendingForMe.set(res.items),
      error: () => this.pendingForMe.set([]),
    });

    this.financeService.getOffsets().subscribe({
      next: (res) => this.historyOffsets.set(res.items),
      error: () => this.historyOffsets.set([]),
    });
  }

  private extractError(err: unknown, fallback: string): string {
    if (err instanceof HttpErrorResponse && typeof err.error?.detail === 'string') {
      return err.error.detail;
    }
    return fallback;
  }
}
