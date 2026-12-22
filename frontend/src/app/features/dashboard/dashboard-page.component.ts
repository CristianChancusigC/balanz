import { HttpErrorResponse } from '@angular/common/http';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';

import {
  DashboardResponse,
  DebtItem,
  OffsetDetail,
  PaymentMethod,
  PendingConfirmationItem,
  PersonBalanceSummary,
} from '../../core/models/finance.model';
import { AuthService } from '../../core/services/auth.service';
import { FinanceService } from '../../core/services/finance.service';
import { PrivacyService } from '../../core/services/privacy.service';
import { DecimalInputDirective } from '../../shared/directives/decimal-input.directive';
import { MoneyPipe } from '../../shared/pipes/money.pipe';

interface BulkPaymentTarget {
  person: PersonBalanceSummary;
  counterpartyKind: 'user' | 'guest';
  counterpartyId: string;
  direction: 'i_owe' | 'owed_to_me';
  currency: string;
}

@Component({
  selector: 'app-dashboard-page',
  imports: [RouterLink, ReactiveFormsModule, MoneyPipe, DecimalInputDirective],
  host: {
    '(document:keydown.escape)': 'onEscapeKey()',
  },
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

        <div class="flex flex-wrap items-center gap-2">
          <button
            type="button"
            (click)="privacyService.toggle()"
            [attr.aria-pressed]="privacyService.hideBalances()"
            [attr.aria-label]="privacyService.hideBalances() ? 'Mostrar montos' : 'Ocultar montos'"
            [title]="privacyService.hideBalances() ? 'Mostrar montos' : 'Ocultar montos'"
            class="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-stone-300 bg-white px-3.5 text-xs font-semibold text-stone-700 shadow-xs transition hover:bg-stone-50 cursor-pointer"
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
            routerLink="/expenses/new"
            class="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-emerald-800 px-4 text-sm font-semibold text-white shadow-xs transition hover:bg-emerald-900"
          >
            <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
              <path stroke-linecap="round" stroke-linejoin="round" d="M12 5v14m-7-7h14" />
            </svg>
            Registrar gasto
          </a>
        </div>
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
        <div class="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div class="h-28 animate-pulse rounded-2xl border border-stone-200 bg-white"></div>
          <div class="h-28 animate-pulse rounded-2xl border border-stone-200 bg-white"></div>
          <div class="h-28 animate-pulse rounded-2xl border border-stone-200 bg-white"></div>
        </div>
      } @else if (dashboard(); as data) {
        <section class="grid grid-cols-1 gap-4 sm:grid-cols-3" aria-label="Resumen de saldos">
          <a
            routerLink="/history"
            [queryParams]="{ direction: 'owed_to_me', status: 'open' }"
            class="block rounded-2xl border border-emerald-200/80 bg-white p-5 shadow-xs transition hover:border-emerald-400"
          >
            <p class="text-xs font-medium uppercase tracking-wide text-stone-500">Te deben</p>
            <p class="mt-2 text-2xl font-bold tabular-nums text-emerald-800">
              {{ data.owed_to_me_total | money: data.currency: true }}
            </p>
            <p class="mt-1 text-xs font-medium text-emerald-700">Ver quién te debe →</p>
          </a>

          <a
            routerLink="/history"
            [queryParams]="{ direction: 'i_owe', status: 'open' }"
            class="block rounded-2xl border border-stone-200 bg-white p-5 shadow-xs transition hover:border-rose-700/40"
          >
            <p class="text-xs font-medium uppercase tracking-wide text-stone-500">Debes</p>
            <p
              class="mt-2 text-2xl font-bold tabular-nums"
              [class.text-rose-700]="asNumber(data.i_owe_total) > 0"
              [class.text-stone-900]="asNumber(data.i_owe_total) === 0"
            >
              {{ data.i_owe_total | money: data.currency: true }}
            </p>
            <p class="mt-1 text-xs text-stone-500">Ver a quién debes →</p>
          </a>

          <article
            class="rounded-2xl border bg-white p-5 shadow-xs"
            [class.border-amber-300]="totalPendingApprovals(data) > 0"
            [class.border-stone-200]="totalPendingApprovals(data) === 0"
          >
            <p class="text-xs font-medium uppercase tracking-wide text-stone-500">Por confirmar</p>
            <p
              class="mt-2 text-2xl font-bold tabular-nums"
              [class.text-amber-700]="totalPendingApprovals(data) > 0"
              [class.text-stone-900]="totalPendingApprovals(data) === 0"
            >
              {{ totalPendingApprovals(data) }}
            </p>
            <p class="mt-1 text-xs text-stone-500">
              {{ data.pending_confirmations_count }} abonos · {{ data.pending_offsets_count ?? 0 }} cuadres
            </p>
          </article>
        </section>

        <!-- Herramientas rápidas con iconos claros -->
        <section class="space-y-2.5" aria-label="Herramientas">
          <h2 class="text-xs font-semibold uppercase tracking-wider text-stone-500">Herramientas</h2>
          <div class="grid grid-cols-3 gap-2.5 sm:gap-3">
            <a
              routerLink="/offsets"
              class="flex flex-col items-start gap-2 rounded-2xl border border-stone-200 bg-white p-3 shadow-xs transition hover:border-emerald-400 sm:flex-row sm:items-center sm:p-4"
            >
              <span class="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-emerald-800">
                <svg class="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9">
                  <path stroke-linecap="round" stroke-linejoin="round" d="M7 16V4m0 0L3 8m4-4 4 4m6 0v12m0 0 4-4m-4 4-4-4" />
                </svg>
              </span>
              <span class="min-w-0">
                <span class="block text-xs font-semibold text-stone-900 sm:text-sm">Cuadrar cuentas</span>
                <span class="hidden text-xs text-stone-500 sm:block">Cruza deudas mutuas</span>
              </span>
            </a>

            <a
              routerLink="/recurring"
              class="flex flex-col items-start gap-2 rounded-2xl border border-stone-200 bg-white p-3 shadow-xs transition hover:border-emerald-400 sm:flex-row sm:items-center sm:p-4"
            >
              <span class="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-emerald-800">
                <svg class="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9">
                  <path stroke-linecap="round" stroke-linejoin="round" d="M4 12a8 8 0 0 1 13.66-5.66L20 8.5M20 4v4.5h-4.5M20 12a8 8 0 0 1-13.66 5.66L4 15.5M4 20v-4.5h4.5" />
                </svg>
              </span>
              <span class="min-w-0">
                <span class="block text-xs font-semibold text-stone-900 sm:text-sm">Recurrentes</span>
                <span class="hidden text-xs text-stone-500 sm:block">Plantillas y borradores</span>
              </span>
            </a>

            <a
              routerLink="/calculator"
              class="flex flex-col items-start gap-2 rounded-2xl border border-stone-200 bg-white p-3 shadow-xs transition hover:border-emerald-400 sm:flex-row sm:items-center sm:p-4"
            >
              <span class="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-emerald-800">
                <svg class="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9">
                  <rect x="4" y="3" width="16" height="18" rx="2" />
                  <path stroke-linecap="round" d="M8 7h8M8 12h2m4 0h2M8 16h2m4 0h2" />
                </svg>
              </span>
              <span class="min-w-0">
                <span class="block text-xs font-semibold text-stone-900 sm:text-sm">Calculadora</span>
                <span class="hidden text-xs text-stone-500 sm:block">Simulación privada</span>
              </span>
            </a>
          </div>
        </section>

        <!-- Saldos pendientes por persona -->
        @if ((data.people_balances?.length ?? 0) > 0) {
          <section class="rounded-2xl border border-stone-200 bg-white p-4 shadow-xs sm:p-5 space-y-3" aria-label="Saldos pendientes por persona">
            <div class="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 class="text-base font-semibold text-stone-900">Quién te debe y a quién debes</h2>
                <p class="text-xs text-stone-500">Saldos abiertos agrupados por persona.</p>
              </div>
              <div
                class="inline-flex rounded-xl border border-stone-200 bg-stone-50 p-1 self-start"
                role="group"
                aria-label="Filtrar saldos por dirección"
              >
                <button
                  type="button"
                  (click)="peopleFilter.set('all')"
                  [attr.aria-pressed]="peopleFilter() === 'all'"
                  [class.bg-emerald-800]="peopleFilter() === 'all'"
                  [class.text-white]="peopleFilter() === 'all'"
                  class="min-h-8 rounded-lg px-3 text-xs font-semibold text-stone-700 transition cursor-pointer"
                >
                  Todos
                </button>
                <button
                  type="button"
                  (click)="peopleFilter.set('owed_to_me')"
                  [attr.aria-pressed]="peopleFilter() === 'owed_to_me'"
                  [class.bg-emerald-800]="peopleFilter() === 'owed_to_me'"
                  [class.text-white]="peopleFilter() === 'owed_to_me'"
                  class="min-h-8 rounded-lg px-3 text-xs font-semibold text-stone-700 transition cursor-pointer"
                >
                  Me deben
                </button>
                <button
                  type="button"
                  (click)="peopleFilter.set('i_owe')"
                  [attr.aria-pressed]="peopleFilter() === 'i_owe'"
                  [class.bg-emerald-800]="peopleFilter() === 'i_owe'"
                  [class.text-white]="peopleFilter() === 'i_owe'"
                  class="min-h-8 rounded-lg px-3 text-xs font-semibold text-stone-700 transition cursor-pointer"
                >
                  Debo
                </button>
              </div>
            </div>

            @if (filteredPeopleBalances().length === 0) {
              <p class="rounded-xl border border-dashed border-stone-200 p-4 text-center text-xs text-stone-500">
                No hay saldos pendientes en esta categoría.
              </p>
            } @else {
              <div class="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                @for (person of filteredPeopleBalances(); track person.person_key) {
                  <div class="rounded-xl border border-stone-200 bg-stone-50/70 p-3.5 space-y-2.5 transition hover:border-emerald-300">
                    <a
                      routerLink="/history"
                      [queryParams]="personQueryParams(person)"
                      class="flex items-center justify-between gap-3"
                    >
                      <div class="min-w-0">
                        <div class="flex items-center gap-2">
                          <p class="truncate text-sm font-semibold text-stone-900">{{ person.display_name }}</p>
                          @if (person.is_guest_unlinked) {
                            <span class="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-900">
                              Invitado
                            </span>
                          }
                        </div>
                        <p class="mt-0.5 text-xs text-stone-500">
                          {{ person.open_debts_count }} {{ person.open_debts_count === 1 ? 'deuda abierta' : 'deudas abiertas' }}
                        </p>
                      </div>

                      <div class="shrink-0 text-right space-y-0.5">
                        @if (peopleFilter() !== 'i_owe' && asNumber(person.owed_to_me) > 0) {
                          <p class="text-sm font-bold tabular-nums text-emerald-800">
                            Te debe {{ person.owed_to_me | money: data.currency }}
                          </p>
                        }
                        @if (peopleFilter() !== 'owed_to_me' && asNumber(person.i_owe) > 0) {
                          <p class="text-sm font-bold tabular-nums text-rose-700">
                            Le debes {{ person.i_owe | money: data.currency }}
                          </p>
                        }
                      </div>
                    </a>

                    @if (hasPersonActions(person)) {
                      <div class="border-t border-stone-200/80 pt-2 flex flex-wrap items-center justify-end gap-2">
                        @if (canOffsetWith(person)) {
                          <a
                            routerLink="/offsets"
                            [queryParams]="offsetQueryParams(person)"
                            class="inline-flex min-h-8 items-center rounded-lg border border-emerald-700/30 bg-emerald-50 px-2.5 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-100"
                          >
                            Cuadrar cuentas
                          </a>
                        }
                        @if (asNumber(person.i_owe) > 0) {
                          <button
                            type="button"
                            (click)="openBulkPaymentModal(person, 'i_owe', data.currency)"
                            class="inline-flex min-h-8 items-center gap-1 rounded-lg bg-emerald-800 px-2.5 text-[11px] font-semibold text-white hover:bg-emerald-900 cursor-pointer"
                          >
                            <svg class="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                              <path stroke-linecap="round" stroke-linejoin="round" d="M5 13l4 4L19 7" />
                            </svg>
                            Pagar deudas
                          </button>
                        }
                        @if (person.is_guest_unlinked && asNumber(person.owed_to_me) > 0) {
                          <button
                            type="button"
                            (click)="openBulkPaymentModal(person, 'owed_to_me', data.currency)"
                            class="inline-flex min-h-8 items-center gap-1 rounded-lg bg-emerald-800 px-2.5 text-[11px] font-semibold text-white hover:bg-emerald-900 cursor-pointer"
                          >
                            Cobrar deudas
                          </button>
                        }
                      </div>
                    }
                  </div>
                }
              </div>
            }
          </section>
        }

        <!-- Bandeja interactiva de cuadres por confirmar -->
        @if (pendingOffsets().length > 0) {
          <section
            class="rounded-2xl border border-amber-200 bg-amber-50/50 p-4 sm:p-5 space-y-3"
            aria-label="Cuadres por confirmar"
          >
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 class="text-base font-semibold text-amber-950">Cuadres de cuentas por confirmar</h2>
                <p class="text-xs text-amber-900/80">
                  Propuestas de compensación bilateral pendientes de tu confirmación.
                </p>
              </div>
              <a
                routerLink="/offsets"
                class="text-xs font-semibold text-emerald-800 hover:underline"
              >
                Abrir módulo de cuadres →
              </a>
            </div>

            <div class="space-y-2.5">
              @for (off of pendingOffsets(); track off.id) {
                <article class="rounded-xl border border-amber-200/80 bg-white p-4 shadow-xs space-y-2.5">
                  <div class="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <p class="text-sm font-bold text-stone-900">
                        {{ off.proposer_name }} propone cuadrar cuentas
                      </p>
                      @if (off.summary_after; as after) {
                        <p class="mt-0.5 text-xs text-stone-600 tabular-nums">
                          @if (asNumber(after.owed_to_me) > 0 && asNumber(after.i_owe) <= 0) {
                            Resultado:
                            <strong class="font-semibold text-emerald-800">
                              te deberá {{ after.owed_to_me | money: off.currency: false }}
                            </strong>
                          } @else if (asNumber(after.i_owe) > 0 && asNumber(after.owed_to_me) <= 0) {
                            Resultado:
                            <strong class="font-semibold text-rose-700">
                              le deberás {{ after.i_owe | money: off.currency: false }}
                            </strong>
                          } @else if (asNumber(after.owed_to_me) <= 0 && asNumber(after.i_owe) <= 0) {
                            Resultado:
                            <strong class="font-semibold text-emerald-800">quedarán a mano</strong>
                          } @else {
                            Se cruzan
                            <strong class="font-semibold text-stone-800">
                              {{ off.total_amount | money: off.currency: false }}
                            </strong>
                            (te deberá {{ after.owed_to_me | money: off.currency: false }} · le deberás
                            {{ after.i_owe | money: off.currency: false }})
                          }
                          @if (
                            !(asNumber(after.owed_to_me) > 0 && asNumber(after.i_owe) > 0)
                          ) {
                            · Se cruzan {{ off.total_amount | money: off.currency: false }}
                          }
                        </p>
                      } @else {
                        <p class="mt-0.5 text-xs text-stone-600 tabular-nums">
                          Se cruzan {{ off.total_amount | money: off.currency: false }} entre tus deudas y las suyas.
                        </p>
                      }
                    </div>
                    <a
                      routerLink="/offsets"
                      class="inline-flex min-h-9 items-center justify-center rounded-xl bg-emerald-800 px-3.5 text-xs font-semibold text-white hover:bg-emerald-900"
                    >
                      Revisar y confirmar
                    </a>
                  </div>
                </article>
              }
            </div>
          </section>
        }

        <!-- Bandeja interactiva de abonos por confirmar -->
        @if (pendingConfirmations().length > 0) {
          <section
            class="rounded-2xl border border-amber-200 bg-amber-50/50 p-4 sm:p-5 space-y-3"
            aria-label="Abonos por confirmar"
          >
            <div class="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 class="text-base font-semibold text-amber-950">Abonos por confirmar</h2>
                <p class="text-xs text-amber-900/80">
                  Revisa y confirma los abonos que te han informado antes de descontarlos del saldo.
                </p>
              </div>

              @if (pendingConfirmations().length >= 2) {
                <div class="flex items-center gap-2">
                  @if (confirmingAllPending()) {
                    <button
                      type="button"
                      (click)="onConfirmAllPending()"
                      [disabled]="confirmingBulkPending()"
                      class="min-h-9 rounded-xl bg-emerald-800 px-3.5 text-xs font-semibold text-white hover:bg-emerald-900 disabled:opacity-50 cursor-pointer"
                    >
                      {{ confirmingBulkPending() ? 'Confirmando…' : 'Sí, confirmar todos' }}
                    </button>
                    <button
                      type="button"
                      (click)="confirmingAllPending.set(false)"
                      [disabled]="confirmingBulkPending()"
                      class="min-h-9 rounded-xl border border-stone-300 bg-white px-3 text-xs font-medium text-stone-700 cursor-pointer"
                    >
                      Cancelar
                    </button>
                  } @else {
                    <button
                      type="button"
                      (click)="confirmingAllPending.set(true)"
                      class="min-h-9 rounded-xl bg-emerald-800 px-3.5 text-xs font-semibold text-white hover:bg-emerald-900 cursor-pointer"
                    >
                      Confirmar todos ({{ pendingConfirmations().length }})
                    </button>
                  }
                </div>
              }
            </div>

            <div class="space-y-2.5">
              @for (item of pendingConfirmations(); track item.payment_id) {
                <article class="rounded-xl border border-amber-200/80 bg-white p-4 shadow-xs">
                  <div class="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div class="min-w-0">
                      <div class="flex flex-wrap items-center gap-2">
                        <p class="text-base font-bold tabular-nums text-stone-900">
                          {{ item.amount | money: item.currency }}
                        </p>
                        <span class="rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-semibold text-amber-900">
                          {{ methodLabel(item.payment_method) }}
                        </span>
                      </div>
                      <p class="mt-1 text-xs text-stone-600">
                        <strong class="font-medium text-stone-900">{{ item.debtor_name }}</strong>
                        ·
                        <a [routerLink]="['/debts', item.debt_id]" class="text-emerald-800 hover:underline">
                          {{ item.expense_title }}
                        </a>
                      </p>
                      @if (item.note) {
                        <p class="mt-1 text-xs text-stone-500">“{{ item.note }}”</p>
                      }
                    </div>

                    <div class="flex flex-wrap gap-2">
                      @if (confirmingId() === item.payment_id) {
                        <button
                          type="button"
                          (click)="onConfirmPending(item.payment_id)"
                          [disabled]="processingId() === item.payment_id"
                          class="min-h-10 rounded-xl bg-emerald-800 px-3.5 text-xs font-semibold text-white hover:bg-emerald-900 disabled:opacity-50 cursor-pointer"
                        >
                          {{ processingId() === item.payment_id ? 'Confirmando…' : 'Confirmar recepción' }}
                        </button>
                        <button
                          type="button"
                          (click)="confirmingId.set(null)"
                          class="min-h-10 rounded-xl border border-stone-300 px-3 text-xs font-medium text-stone-700 cursor-pointer"
                        >
                          Cancelar
                        </button>
                      } @else {
                        <button
                          type="button"
                          (click)="startConfirm(item.payment_id)"
                          class="min-h-10 rounded-xl bg-emerald-800 px-3.5 text-xs font-semibold text-white hover:bg-emerald-900 cursor-pointer"
                        >
                          Confirmar
                        </button>
                        <button
                          type="button"
                          (click)="startReject(item.payment_id)"
                          class="min-h-10 rounded-xl border border-red-200 px-3.5 text-xs font-semibold text-red-800 hover:bg-red-50 cursor-pointer"
                        >
                          Rechazar
                        </button>
                      }
                    </div>
                  </div>

                  @if (rejectingId() === item.payment_id) {
                    <div class="mt-3 flex flex-col gap-2 border-t border-stone-100 pt-3 sm:flex-row">
                      <input
                        type="text"
                        [value]="rejectionNote()"
                        (input)="onRejectionNoteInput($event)"
                        placeholder="Motivo del rechazo (opcional)"
                        class="min-h-10 flex-1 rounded-xl border border-stone-300 px-3 text-sm"
                      />
                      <div class="flex gap-2">
                        <button
                          type="button"
                          (click)="onRejectPending(item.payment_id)"
                          [disabled]="processingId() === item.payment_id"
                          class="min-h-10 rounded-xl bg-red-700 px-4 text-xs font-semibold text-white hover:bg-red-800 disabled:opacity-50 cursor-pointer"
                        >
                          {{ processingId() === item.payment_id ? 'Rechazando…' : 'Confirmar rechazo' }}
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
                        @if (item.status === 'settled') {
                          {{ item.direction === 'owed_to_me' ? 'Te pagó' : 'Le pagaste a' }}
                        } @else if (item.status === 'cancelled') {
                          Con
                        } @else {
                          {{ item.direction === 'owed_to_me' ? 'Te debe' : 'Le debes a' }}
                        }
                        <strong class="font-medium text-stone-800">{{ item.counterparty.current_display_name }}</strong>
                        · {{ item.expense_date }}
                      </p>
                    </div>

                    <div class="shrink-0 text-right">
                      @if (item.status === 'settled') {
                        <p class="text-sm font-bold tabular-nums text-stone-700">
                          {{ item.original_amount | money: item.currency }}
                        </p>
                        <p class="mt-0.5 text-[11px] font-medium text-emerald-700">Pagado</p>
                      } @else if (item.status === 'cancelled') {
                        <p class="text-sm font-bold tabular-nums text-stone-400 line-through">
                          {{ item.original_amount | money: item.currency }}
                        </p>
                      } @else {
                        <p
                          class="text-sm font-bold tabular-nums"
                          [class.text-emerald-800]="item.direction === 'owed_to_me'"
                          [class.text-rose-700]="item.direction === 'i_owe'"
                        >
                          {{ item.remaining_amount | money: item.currency }}
                        </p>
                        @if (asNumber(item.confirmed_paid) > 0) {
                          <p class="mt-0.5 text-[11px] text-stone-500">
                            de {{ item.original_amount | money: item.currency }}
                          </p>
                        }
                        @if (asNumber(item.pending_amount) > 0) {
                          <p class="mt-0.5 text-[11px] text-amber-700">
                            {{ item.pending_amount | money: item.currency }} por confirmar
                          </p>
                        }
                      }
                    </div>
                  </div>
                </a>
              }
            </div>
          }
        </section>
      }

      <!-- Modal de pago masivo -->
      @if (bulkModal(); as target) {
        <div
          class="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          (click)="closeBulkPaymentModal()"
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="bulk-payment-modal-title"
            (click)="$event.stopPropagation()"
            class="w-full max-w-md max-h-[90dvh] overflow-y-auto rounded-2xl border border-stone-200 bg-white p-5 shadow-2xl"
          >
            <div class="flex items-start justify-between gap-3">
              <div>
                <h2 id="bulk-payment-modal-title" class="text-base font-bold text-stone-900">
                  {{ target.direction === 'i_owe' ? 'Pago masivo' : 'Cobro masivo a invitado' }}
                </h2>
                <p class="mt-0.5 text-xs text-stone-500">
                  {{ target.direction === 'i_owe' ? 'Pagar deudas abiertas con' : 'Registrar pago recibido de' }}
                  <strong class="text-stone-800">{{ target.person.display_name }}</strong>
                </p>
              </div>
              <button
                type="button"
                (click)="closeBulkPaymentModal()"
                [disabled]="submittingBulk()"
                aria-label="Cerrar ventana"
                class="inline-flex h-8 w-8 items-center justify-center rounded-lg text-stone-500 transition hover:bg-stone-100 hover:text-stone-900 disabled:opacity-50 cursor-pointer"
              >
                <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <path stroke-linecap="round" d="M6 6l12 12M18 6 6 18" />
                </svg>
              </button>
            </div>

            @if (loadingBulkDebts()) {
              <div class="mt-4 h-24 animate-pulse rounded-xl border border-stone-200 bg-stone-50"></div>
            } @else if (bulkEligibleDebts().length === 0) {
              <div class="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900">
                No hay saldo disponible para pagar con {{ target.person.display_name }}. Es posible que ya existan abonos por confirmar cubriendo todas las deudas.
              </div>
              <div class="mt-4 flex justify-end">
                <button
                  type="button"
                  (click)="closeBulkPaymentModal()"
                  class="min-h-10 rounded-xl border border-stone-300 px-4 text-xs font-semibold text-stone-700 cursor-pointer"
                >
                  Cerrar
                </button>
              </div>
            } @else {
              <div class="mt-4 rounded-xl border border-stone-200 bg-stone-50 p-3 space-y-2.5">
                <div class="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span class="font-semibold text-stone-700">
                    {{ selectedBulkDebts().length }} de {{ sortedBulkEligibleDebts().length }} seleccionadas
                  </span>
                  <div class="flex items-center gap-2">
                    <button
                      type="button"
                      (click)="toggleSelectAllBulkDebts()"
                      class="text-[11px] font-semibold text-emerald-700 hover:underline cursor-pointer"
                    >
                      {{
                        selectedBulkDebts().length === sortedBulkEligibleDebts().length
                          ? 'Deseleccionar todas'
                          : 'Seleccionar todas'
                      }}
                    </button>
                  </div>
                </div>

                <div class="flex items-center justify-between gap-2">
                  <label for="bulk_sort" class="text-[11px] font-medium text-stone-500">
                    Ordenar por:
                  </label>
                  <select
                    id="bulk_sort"
                    [value]="bulkSortMode()"
                    (change)="onBulkSortChange($event)"
                    aria-label="Ordenar deudas a pagar"
                    class="min-h-8 rounded-lg border border-stone-300 bg-white px-2.5 text-xs font-medium text-stone-700 focus:border-emerald-700 focus:outline-none"
                  >
                    <option value="amount_desc">Mayor valor</option>
                    <option value="amount_asc">Menor valor</option>
                    <option value="date_asc">Más antiguas</option>
                    <option value="date_desc">Más recientes</option>
                  </select>
                </div>

                <ul class="max-h-44 space-y-1.5 overflow-y-auto pr-1 text-xs">
                  @for (d of sortedBulkEligibleDebts(); track d.id) {
                    <li>
                      <label
                        class="flex items-center justify-between gap-2.5 rounded-lg border px-2.5 py-2 transition cursor-pointer"
                        [class.border-emerald-400]="isBulkDebtSelected(d.id)"
                        [class.bg-emerald-50/50]="isBulkDebtSelected(d.id)"
                        [class.border-stone-200]="!isBulkDebtSelected(d.id)"
                        [class.bg-white]="!isBulkDebtSelected(d.id)"
                        [class.opacity-65]="!isBulkDebtSelected(d.id)"
                      >
                        <span class="flex items-center gap-2.5 min-w-0">
                          <input
                            type="checkbox"
                            [checked]="isBulkDebtSelected(d.id)"
                            (change)="toggleBulkDebtSelection(d.id)"
                            class="h-4 w-4 shrink-0 rounded accent-emerald-700 cursor-pointer"
                          />
                          <span class="min-w-0">
                            <span class="block truncate font-medium text-stone-800">{{ d.expense_title }}</span>
                            <span class="block text-[11px] text-stone-500">{{ d.expense_date }}</span>
                          </span>
                        </span>
                        <span class="shrink-0 font-bold tabular-nums text-stone-900">
                          {{ availableForDebt(d).toFixed(2) | money: d.currency }}
                        </span>
                      </label>
                    </li>
                  }
                </ul>

                <div class="flex items-center justify-between border-t border-stone-200/80 pt-2 text-xs">
                  <span class="text-stone-500">Total seleccionado</span>
                  <span class="font-bold tabular-nums text-emerald-800">
                    {{ bulkSelectedTotal().toFixed(2) | money: target.currency }}
                  </span>
                </div>
              </div>

              @if (bulkModalError(); as modalErr) {
                <div role="alert" class="mt-3 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800">
                  {{ modalErr }}
                </div>
              }

              <form [formGroup]="bulkForm" (ngSubmit)="onSubmitBulkPayment(target)" class="mt-4 space-y-3" novalidate>
                <div>
                  <div class="flex items-center justify-between">
                    <label for="bulk_amount" class="block text-xs font-medium text-stone-700">
                      Monto a pagar ({{ target.currency }})
                    </label>
                    <button
                      type="button"
                      (click)="fillBulkTotal()"
                      [disabled]="bulkSelectedTotal() <= 0"
                      class="text-[11px] font-semibold text-emerald-700 hover:underline disabled:opacity-40 cursor-pointer"
                    >
                      Usar seleccionado ({{ bulkSelectedTotal().toFixed(2) }})
                    </button>
                  </div>
                  <input
                    id="bulk_amount"
                    type="text"
                    inputmode="decimal"
                    appDecimalInput
                    formControlName="amount"
                    placeholder="0.00"
                    class="mt-1 block min-h-10 w-full rounded-xl border border-stone-300 bg-white px-3 text-sm tabular-nums text-stone-900 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
                  />
                  <p class="mt-1 text-[11px] text-stone-500">
                    Se aplicará únicamente a las deudas seleccionadas siguiendo el orden mostrado arriba.
                  </p>
                </div>

                <div>
                  <label for="bulk_method" class="block text-xs font-medium text-stone-700">
                    Método de pago
                  </label>
                  <select
                    id="bulk_method"
                    formControlName="payment_method"
                    class="mt-1 block min-h-10 w-full rounded-xl border border-stone-300 bg-white px-3 text-sm text-stone-900 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
                  >
                    <option value="transfer">Transferencia</option>
                    <option value="cash">Efectivo</option>
                    <option value="other">Otro</option>
                  </select>
                </div>

                <div>
                  <label for="bulk_note" class="block text-xs font-medium text-stone-700">
                    Nota (opcional)
                  </label>
                  <input
                    id="bulk_note"
                    type="text"
                    formControlName="note"
                    maxlength="300"
                    placeholder="Ej. Pago de deudas seleccionadas"
                    class="mt-1 block min-h-10 w-full rounded-xl border border-stone-300 bg-white px-3 text-sm text-stone-900 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
                  />
                </div>

                <div class="pt-1 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                  <button
                    type="button"
                    (click)="closeBulkPaymentModal()"
                    [disabled]="submittingBulk()"
                    class="inline-flex min-h-10 items-center justify-center rounded-xl border border-stone-300 px-4 text-xs font-semibold text-stone-700 hover:bg-stone-50 disabled:opacity-50 cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    [disabled]="submittingBulk() || selectedBulkDebts().length === 0"
                    class="inline-flex min-h-10 items-center justify-center rounded-xl bg-emerald-800 px-4 text-xs font-semibold text-white hover:bg-emerald-900 disabled:opacity-50 cursor-pointer"
                  >
                    {{
                      submittingBulk()
                        ? 'Registrando…'
                        : target.direction === 'i_owe'
                          ? 'Enviar pago (' + selectedBulkDebts().length + ')'
                          : 'Registrar cobro (' + selectedBulkDebts().length + ')'
                    }}
                  </button>
                </div>
              </form>
            }
          </div>
        </div>
      }
    </div>
  `,
})
export class DashboardPageComponent implements OnInit {
  protected readonly authService = inject(AuthService);
  protected readonly privacyService = inject(PrivacyService);
  private readonly financeService = inject(FinanceService);
  private readonly fb = inject(FormBuilder);

  protected readonly loading = signal(true);
  protected readonly dashboard = signal<DashboardResponse | null>(null);
  protected readonly pendingConfirmations = signal<PendingConfirmationItem[]>([]);
  protected readonly pendingOffsets = signal<OffsetDetail[]>([]);
  protected readonly error = signal<string | null>(null);
  protected readonly feedback = signal<string | null>(null);
  protected readonly confirmingId = signal<string | null>(null);
  protected readonly rejectingId = signal<string | null>(null);
  protected readonly processingId = signal<string | null>(null);
  protected readonly confirmingAllPending = signal(false);
  protected readonly confirmingBulkPending = signal(false);
  protected readonly rejectionNote = signal('');
  protected readonly peopleFilter = signal<'all' | 'owed_to_me' | 'i_owe'>('all');

  protected readonly bulkModal = signal<BulkPaymentTarget | null>(null);
  protected readonly loadingBulkDebts = signal(false);
  protected readonly bulkDebts = signal<DebtItem[]>([]);
  protected readonly bulkSortMode = signal<'amount_desc' | 'amount_asc' | 'date_asc' | 'date_desc'>('amount_desc');
  protected readonly bulkSelectedIds = signal<string[]>([]);
  protected readonly submittingBulk = signal(false);
  protected readonly bulkModalError = signal<string | null>(null);

  protected readonly bulkForm = this.fb.nonNullable.group({
    amount: ['', [Validators.required, Validators.pattern(/^\d+(\.\d{1,2})?$/)]],
    payment_method: ['transfer' as 'cash' | 'transfer' | 'other', [Validators.required]],
    note: ['', [Validators.maxLength(300)]],
  });

  protected readonly bulkEligibleDebts = computed(() =>
    this.bulkDebts().filter((d) => this.availableForDebt(d) > 0),
  );

  protected readonly sortedBulkEligibleDebts = computed(() => {
    const mode = this.bulkSortMode();
    const list = [...this.bulkEligibleDebts()];
    list.sort((a, b) => {
      if (mode === 'amount_desc') {
        const diff = this.availableForDebt(b) - this.availableForDebt(a);
        return diff !== 0 ? diff : a.expense_date.localeCompare(b.expense_date);
      }
      if (mode === 'amount_asc') {
        const diff = this.availableForDebt(a) - this.availableForDebt(b);
        return diff !== 0 ? diff : a.expense_date.localeCompare(b.expense_date);
      }
      if (mode === 'date_desc') {
        return b.expense_date.localeCompare(a.expense_date) || b.created_at.localeCompare(a.created_at);
      }
      return a.expense_date.localeCompare(b.expense_date) || a.created_at.localeCompare(b.created_at);
    });
    return list;
  });

  protected readonly selectedBulkDebts = computed(() => {
    const selected = new Set(this.bulkSelectedIds());
    return this.sortedBulkEligibleDebts().filter((d) => selected.has(d.id));
  });

  protected readonly bulkSelectedTotal = computed(() => {
    const sum = this.selectedBulkDebts().reduce((acc, d) => acc + this.availableForDebt(d), 0);
    return Math.round(sum * 100) / 100;
  });

  protected readonly filteredPeopleBalances = computed(() => {
    const list = this.dashboard()?.people_balances ?? [];
    const filter = this.peopleFilter();
    if (filter === 'owed_to_me') {
      return list.filter((p) => this.asNumber(p.owed_to_me) > 0);
    }
    if (filter === 'i_owe') {
      return list.filter((p) => this.asNumber(p.i_owe) > 0);
    }
    return list;
  });

  protected personQueryParams(person: PersonBalanceSummary): Record<string, string> {
    const params: Record<string, string> = {
      status: 'open',
      person: person.display_name,
    };
    const filter = this.peopleFilter();
    if (filter !== 'all') {
      params['direction'] = filter;
    }
    return params;
  }

  ngOnInit(): void {
    this.loadAll();
  }

  protected asNumber(value: string): number {
    return Number.parseFloat(value) || 0;
  }

  protected totalPendingApprovals(data: DashboardResponse): number {
    return data.pending_confirmations_count + (data.pending_offsets_count ?? 0);
  }

  protected canOffsetWith(person: PersonBalanceSummary): boolean {
    return this.asNumber(person.owed_to_me) > 0 && this.asNumber(person.i_owe) > 0;
  }

  protected hasPersonActions(person: PersonBalanceSummary): boolean {
    return (
      this.canOffsetWith(person) ||
      this.asNumber(person.i_owe) > 0 ||
      (person.is_guest_unlinked && this.asNumber(person.owed_to_me) > 0)
    );
  }

  protected availableForDebt(debt: DebtItem): number {
    const remaining = this.asNumber(debt.remaining_amount);
    const pending = this.asNumber(debt.pending_amount);
    return Math.max(0, Math.round((remaining - pending) * 100) / 100);
  }

  protected onEscapeKey(): void {
    if (this.bulkModal() && !this.submittingBulk()) {
      this.closeBulkPaymentModal();
    }
  }

  protected openBulkPaymentModal(
    person: PersonBalanceSummary,
    direction: 'i_owe' | 'owed_to_me',
    currency: string,
  ): void {
    const [kind, id] = person.person_key.split(':');
    if ((kind !== 'user' && kind !== 'guest') || !id) {
      return;
    }

    this.bulkModalError.set(null);
    this.bulkDebts.set([]);
    this.bulkModal.set({
      person,
      counterpartyKind: kind,
      counterpartyId: id,
      direction,
      currency,
    });
    this.loadingBulkDebts.set(true);

    this.financeService.getDebts({ direction, status: 'open' }).subscribe({
      next: (res) => {
        const matched = res.items.filter((d) => {
          if (kind === 'user') {
            return d.counterparty.user_id === id;
          }
          return d.counterparty.is_guest_unlinked && d.counterparty.guest_id === id;
        });
        this.bulkDebts.set(matched);
        this.bulkSortMode.set('amount_desc');
        const eligibleIds = matched
          .filter((d) => this.availableForDebt(d) > 0)
          .map((d) => d.id);
        this.bulkSelectedIds.set(eligibleIds);
        this.loadingBulkDebts.set(false);
        const total = this.bulkSelectedTotal();
        this.bulkForm.reset({
          amount: total > 0 ? total.toFixed(2) : '',
          payment_method: 'transfer',
          note: '',
        });
      },
      error: (err: unknown) => {
        this.loadingBulkDebts.set(false);
        this.bulkModalError.set(
          this.extractError(err, 'No se pudieron cargar las deudas abiertas con esta persona.'),
        );
      },
    });
  }

  protected closeBulkPaymentModal(): void {
    if (this.submittingBulk()) {
      return;
    }
    this.bulkModal.set(null);
    this.bulkModalError.set(null);
    this.bulkDebts.set([]);
    this.bulkSelectedIds.set([]);
  }

  protected isBulkDebtSelected(debtId: string): boolean {
    return this.bulkSelectedIds().includes(debtId);
  }

  protected onBulkSortChange(event: Event): void {
    const value = (event.target as HTMLSelectElement).value as
      | 'amount_desc'
      | 'amount_asc'
      | 'date_asc'
      | 'date_desc';
    this.bulkSortMode.set(value);
  }

  protected toggleBulkDebtSelection(debtId: string): void {
    this.bulkModalError.set(null);
    const current = this.bulkSelectedIds();
    const next = current.includes(debtId)
      ? current.filter((id) => id !== debtId)
      : [...current, debtId];
    this.bulkSelectedIds.set(next);
    const total = this.bulkSelectedTotal();
    this.bulkForm.controls.amount.setValue(total > 0 ? total.toFixed(2) : '');
  }

  protected toggleSelectAllBulkDebts(): void {
    this.bulkModalError.set(null);
    const allIds = this.sortedBulkEligibleDebts().map((d) => d.id);
    if (this.selectedBulkDebts().length === allIds.length) {
      this.bulkSelectedIds.set([]);
      this.bulkForm.controls.amount.setValue('');
    } else {
      this.bulkSelectedIds.set(allIds);
      const total = this.bulkSelectedTotal();
      this.bulkForm.controls.amount.setValue(total > 0 ? total.toFixed(2) : '');
    }
  }

  protected fillBulkTotal(): void {
    const total = this.bulkSelectedTotal();
    if (total > 0) {
      this.bulkForm.controls.amount.setValue(total.toFixed(2));
    }
  }

  protected onSubmitBulkPayment(target: BulkPaymentTarget): void {
    this.bulkModalError.set(null);
    this.error.set(null);
    this.feedback.set(null);

    const selected = this.selectedBulkDebts();
    if (selected.length === 0) {
      this.bulkModalError.set('Selecciona al menos una deuda para pagar.');
      return;
    }

    if (this.bulkForm.invalid) {
      this.bulkForm.markAllAsTouched();
      this.bulkModalError.set('Ingresa un monto positivo válido (máx. 2 decimales).');
      return;
    }

    const raw = this.bulkForm.getRawValue();
    const numAmount = Number.parseFloat(raw.amount);
    if (Number.isNaN(numAmount) || numAmount <= 0) {
      this.bulkModalError.set('El monto debe ser mayor que cero.');
      return;
    }

    this.submittingBulk.set(true);
    this.financeService
      .submitBulkPayment({
        counterparty_kind: target.counterpartyKind,
        counterparty_id: target.counterpartyId,
        direction: target.direction,
        payment_method: raw.payment_method,
        amount: numAmount.toFixed(2),
        note: raw.note.trim() || null,
        debt_ids: selected.map((d) => d.id),
      })
      .subscribe({
        next: (res) => {
          this.submittingBulk.set(false);
          this.bulkModal.set(null);
          this.bulkDebts.set([]);
          this.feedback.set(
            res.status === 'confirmed'
              ? `Cobro masivo de ${res.currency} ${res.total_amount} registrado (${res.payments_count} ${res.payments_count === 1 ? 'deuda' : 'deudas'}).`
              : `Pago masivo de ${res.currency} ${res.total_amount} enviado por confirmar en ${res.payments_count} ${res.payments_count === 1 ? 'deuda' : 'deudas'}.`,
          );
          this.loadAll();
        },
        error: (err: unknown) => {
          this.submittingBulk.set(false);
          this.bulkModalError.set(this.extractError(err, 'No se pudo registrar el pago masivo.'));
        },
      });
  }

  protected onConfirmAllPending(): void {
    const ids = this.pendingConfirmations().map((p) => p.payment_id);
    if (ids.length === 0) {
      return;
    }

    this.confirmingBulkPending.set(true);
    this.error.set(null);
    this.feedback.set(null);

    this.financeService.confirmBulkPayments(ids).subscribe({
      next: (res) => {
        this.confirmingBulkPending.set(false);
        this.confirmingAllPending.set(false);
        this.feedback.set(
          `Se confirmaron ${res.confirmed_count} abonos por ${res.currency} ${res.total_amount} (${res.settled_debts_count} ${res.settled_debts_count === 1 ? 'deuda saldada' : 'deudas saldadas'}).`,
        );
        this.loadAll();
      },
      error: (err: unknown) => {
        this.confirmingBulkPending.set(false);
        this.confirmingAllPending.set(false);
        this.error.set(this.extractError(err, 'No se pudieron confirmar los abonos pendientes.'));
      },
    });
  }

  protected offsetQueryParams(person: PersonBalanceSummary): Record<string, string> {
    const [kind, id] = person.person_key.split(':');
    if ((kind === 'user' || kind === 'guest') && id) {
      return { kind, id };
    }
    return {};
  }

  protected methodLabel(method: PaymentMethod): string {
    if (method === 'cash') return 'Efectivo';
    if (method === 'transfer') return 'Transferencia';
    if (method === 'offset') return 'Cuadre de cuentas';
    return 'Otro';
  }

  protected startConfirm(paymentId: string): void {
    this.rejectingId.set(null);
    this.confirmingId.set(paymentId);
  }

  protected startReject(paymentId: string): void {
    this.confirmingId.set(null);
    this.rejectionNote.set('');
    this.rejectingId.set(paymentId);
  }

  protected onRejectionNoteInput(event: Event): void {
    this.rejectionNote.set((event.target as HTMLInputElement).value);
  }

  protected onConfirmPending(paymentId: string): void {
    this.processingId.set(paymentId);
    this.error.set(null);
    this.feedback.set(null);

    this.financeService.confirmPayment(paymentId).subscribe({
      next: (res) => {
        this.processingId.set(null);
        this.confirmingId.set(null);
        this.feedback.set(
          res.debt.status === 'settled'
            ? 'Abono confirmado. ¡Deuda saldada!'
            : 'Abono confirmado y descontado del saldo.',
        );
        this.loadAll();
      },
      error: (err: unknown) => {
        this.processingId.set(null);
        this.confirmingId.set(null);
        this.error.set(this.extractError(err, 'No se pudo confirmar el abono.'));
      },
    });
  }

  protected onRejectPending(paymentId: string): void {
    this.processingId.set(paymentId);
    this.error.set(null);
    this.feedback.set(null);

    this.financeService
      .rejectPayment(paymentId, { rejection_note: this.rejectionNote().trim() || null })
      .subscribe({
        next: () => {
          this.processingId.set(null);
          this.rejectingId.set(null);
          this.rejectionNote.set('');
          this.feedback.set('Abono rechazado. El saldo no fue modificado.');
          this.loadAll();
        },
        error: (err: unknown) => {
          this.processingId.set(null);
          this.rejectingId.set(null);
          this.error.set(this.extractError(err, 'No se pudo rechazar el abono.'));
        },
      });
  }

  private loadAll(): void {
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

    this.financeService.getPendingConfirmations().subscribe({
      next: (res) => this.pendingConfirmations.set(res.items),
      error: () => this.pendingConfirmations.set([]),
    });

    this.financeService.getPendingOffsets().subscribe({
      next: (res) => this.pendingOffsets.set(res.items),
      error: () => this.pendingOffsets.set([]),
    });
  }

  private extractError(err: unknown, fallback: string): string {
    if (err instanceof HttpErrorResponse && typeof err.error?.detail === 'string') {
      return err.error.detail;
    }
    return fallback;
  }
}
