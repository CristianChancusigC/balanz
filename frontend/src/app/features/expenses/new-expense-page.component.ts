import { HttpErrorResponse } from '@angular/common/http';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';

import {
  CreateGroupExpensePayload,
  GroupExpensePreviewResponse,
  GuestItem,
  RecurringTemplateItem,
  SplitMode,
  UserDirectoryItem,
} from '../../core/models/finance.model';
import { AuthService } from '../../core/services/auth.service';
import { FinanceService } from '../../core/services/finance.service';
import {
  DecimalInputDirective,
  sanitizeDecimalInput,
} from '../../shared/directives/decimal-input.directive';
import { MoneyPipe } from '../../shared/pipes/money.pipe';

interface GroupParticipantRow {
  kind: 'user' | 'guest';
  id: string;
  display_name: string;
  isSelf: boolean;
  paid_amount: string;
  share_amount: string;
  share_percentage: string;
}

@Component({
  selector: 'app-new-expense-page',
  imports: [ReactiveFormsModule, RouterLink, DecimalInputDirective, MoneyPipe],
  template: `
    <div class="space-y-6">
      <header class="flex items-center justify-between gap-3">
        <div>
          <p class="text-xs font-semibold uppercase tracking-wider text-emerald-700">
            {{ mode() === 'individual' ? 'Entre personas' : 'Salida grupal' }}
          </p>
          <h1 class="mt-1 text-2xl font-bold tracking-tight text-stone-900">Registrar gasto</h1>
          <p class="mt-0.5 text-sm text-stone-600">
            {{
              mode() === 'individual'
                ? 'Registra una deuda individual con un usuario de Balanz o un invitado.'
                : 'Reparte una salida entre varios participantes y genera las deudas reales automáticamente.'
            }}
          </p>
        </div>
        <a
          routerLink="/dashboard"
          class="inline-flex min-h-10 items-center rounded-xl border border-stone-300 bg-white px-3 text-xs font-medium text-stone-700 hover:bg-stone-50"
        >
          Volver
        </a>
      </header>

      <!-- Selector de modalidad -->
      <div class="grid grid-cols-2 gap-2 rounded-2xl border border-stone-200 bg-white p-1.5 shadow-xs">
        <button
          type="button"
          (click)="setMode('individual')"
          [class.bg-emerald-800]="mode() === 'individual'"
          [class.text-white]="mode() === 'individual'"
          class="min-h-11 rounded-xl text-sm font-semibold text-stone-700 transition cursor-pointer"
        >
          Entre personas
        </button>
        <button
          type="button"
          (click)="setMode('group')"
          [class.bg-emerald-800]="mode() === 'group'"
          [class.text-white]="mode() === 'group'"
          class="min-h-11 rounded-xl text-sm font-semibold text-stone-700 transition cursor-pointer"
        >
          Salida grupal
        </button>
      </div>

      @if (loadedTemplateTitle(); as tplTitle) {
        <div role="status" class="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-950">
          <strong class="font-semibold">Borrador desde plantilla recurrente:</strong> {{ tplTitle }}.
          Revisa los montos y participantes antes de publicar.
        </div>
      }

      @if (error(); as err) {
        <div role="alert" class="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {{ err }}
        </div>
      }

      @if (mode() === 'individual') {
        <!-- MODALIDAD A: ENTRE PERSONAS -->
        <form
          [formGroup]="form"
          (ngSubmit)="onSubmit()"
          class="space-y-5 rounded-2xl border border-stone-200 bg-white p-5 shadow-xs sm:p-6"
          novalidate
        >
          <div>
            <span class="block text-sm font-medium text-stone-700">¿Con quién es el gasto?</span>
            <div class="mt-2 grid grid-cols-2 gap-2 rounded-xl bg-stone-100 p-1">
              <button
                type="button"
                (click)="setCounterpartyType('user')"
                [class.bg-white]="counterpartyType() === 'user'"
                [class.text-emerald-900]="counterpartyType() === 'user'"
                [class.shadow-xs]="counterpartyType() === 'user'"
                class="min-h-10 rounded-lg text-sm font-semibold text-stone-600 transition cursor-pointer"
              >
                Usuario registrado
              </button>
              <button
                type="button"
                (click)="setCounterpartyType('guest')"
                [class.bg-white]="counterpartyType() === 'guest'"
                [class.text-emerald-900]="counterpartyType() === 'guest'"
                [class.shadow-xs]="counterpartyType() === 'guest'"
                class="min-h-10 rounded-lg text-sm font-semibold text-stone-600 transition cursor-pointer"
              >
                Invitado sin cuenta
              </button>
            </div>
          </div>

          @if (counterpartyType() === 'user') {
            <div>
              <label for="counterparty_user" class="block text-sm font-medium text-stone-700">
                Selecciona la persona
              </label>
              <select
                id="counterparty_user"
                formControlName="counterparty_id"
                class="mt-1.5 block min-h-11 w-full rounded-xl border border-stone-300 bg-white px-3.5 text-sm text-stone-900 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
              >
                <option value="">Selecciona un usuario…</option>
                @for (u of users(); track u.id) {
                  <option [value]="u.id">{{ u.display_name }} (&#64;{{ u.username }})</option>
                }
              </select>
              @if (!loadingPeople() && users().length === 0) {
                <p class="mt-1.5 text-xs text-stone-500">
                  No hay otros usuarios registrados aún. Puedes agregar un participante invitado.
                </p>
              }
            </div>
          } @else {
            <div class="space-y-3">
              <div>
                <label for="counterparty_guest" class="block text-sm font-medium text-stone-700">
                  Selecciona un invitado
                </label>
                <select
                  id="counterparty_guest"
                  formControlName="counterparty_id"
                  class="mt-1.5 block min-h-11 w-full rounded-xl border border-stone-300 bg-white px-3.5 text-sm text-stone-900 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
                >
                  <option value="">Selecciona un invitado…</option>
                  @for (g of guests(); track g.id) {
                    <option [value]="g.id">
                      {{ g.display_name }}{{ g.linked_user_id ? ' (vinculado)' : '' }}
                    </option>
                  }
                </select>
              </div>

              <div class="rounded-xl border border-stone-200 bg-stone-50 p-3.5">
                <p class="text-xs font-medium text-stone-700">¿No está en la lista? Crea un invitado rápido:</p>
                <div class="mt-2 flex flex-col gap-2 sm:flex-row">
                  <input
                    type="text"
                    [value]="newGuestName()"
                    (input)="onGuestNameInput($event)"
                    placeholder="Nombre del invitado (ej. Mateo)"
                    class="min-h-10 flex-1 rounded-xl border border-stone-300 bg-white px-3 text-sm focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
                  />
                  <button
                    type="button"
                    (click)="onQuickCreateGuest(false)"
                    [disabled]="creatingGuest() || !newGuestName().trim()"
                    class="min-h-10 rounded-xl border border-emerald-700 bg-white px-4 text-xs font-semibold text-emerald-800 transition hover:bg-emerald-50 disabled:opacity-50 cursor-pointer"
                  >
                    {{ creatingGuest() ? 'Creando…' : 'Agregar invitado' }}
                  </button>
                </div>
              </div>
            </div>
          }

          <div>
            <span class="block text-sm font-medium text-stone-700">¿Quién pagó?</span>
            <div class="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
              <button
                type="button"
                (click)="setPayer('me')"
                [class.border-emerald-700]="payer() === 'me'"
                [class.bg-emerald-50]="payer() === 'me'"
                [class.text-emerald-950]="payer() === 'me'"
                class="min-h-12 rounded-xl border border-stone-300 px-4 py-2.5 text-left transition cursor-pointer"
              >
                <p class="text-sm font-semibold">Pagué yo</p>
                <p class="text-xs text-stone-600">La otra persona me debe</p>
              </button>

              <button
                type="button"
                (click)="setPayer('counterparty')"
                [class.border-emerald-700]="payer() === 'counterparty'"
                [class.bg-emerald-50]="payer() === 'counterparty'"
                [class.text-emerald-950]="payer() === 'counterparty'"
                class="min-h-12 rounded-xl border border-stone-300 px-4 py-2.5 text-left transition cursor-pointer"
              >
                <p class="text-sm font-semibold">Pagó la otra persona</p>
                <p class="text-xs text-stone-600">Yo le debo</p>
              </button>
            </div>
          </div>

          <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label for="amount" class="block text-sm font-medium text-stone-700">Monto (USD)</label>
              <input
                id="amount"
                type="text"
                inputmode="decimal"
                appDecimalInput
                formControlName="amount"
                placeholder="12.50"
                class="mt-1.5 block min-h-11 w-full rounded-xl border border-stone-300 bg-white px-3.5 text-sm font-medium tabular-nums text-stone-900 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
              />
              @if (form.controls.amount.touched && form.controls.amount.invalid) {
                <p class="mt-1 text-xs text-red-700">Ingresa un monto positivo (ej. 12.50).</p>
              }
            </div>

            <div>
              <label for="expense_date" class="block text-sm font-medium text-stone-700">Fecha</label>
              <input
                id="expense_date"
                type="date"
                formControlName="expense_date"
                class="mt-1.5 block min-h-11 w-full rounded-xl border border-stone-300 bg-white px-3.5 text-sm text-stone-900 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
              />
            </div>
          </div>

          <div>
            <label for="title" class="block text-sm font-medium text-stone-700">Concepto</label>
            <input
              id="title"
              type="text"
              formControlName="title"
              placeholder="Ej. Almuerzo, Uber, entradas de cine"
              class="mt-1.5 block min-h-11 w-full rounded-xl border border-stone-300 bg-white px-3.5 text-sm text-stone-900 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
            />
            @if (form.controls.title.touched && form.controls.title.invalid) {
              <p class="mt-1 text-xs text-red-700">Ingresa el concepto del gasto.</p>
            }
          </div>

          <div>
            <label for="description" class="block text-sm font-medium text-stone-700">Nota opcional</label>
            <textarea
              id="description"
              rows="2"
              formControlName="description"
              placeholder="Detalle adicional (opcional)"
              class="mt-1.5 block w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-sm text-stone-900 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
            ></textarea>
          </div>

          @if (previewSummary(); as summary) {
            <div class="rounded-xl border border-emerald-200 bg-emerald-50/70 px-4 py-3 text-sm text-emerald-950">
              {{ summary }}
            </div>
          }

          <div class="flex flex-col-reverse gap-3 pt-1 sm:flex-row sm:justify-end">
            <a
              routerLink="/dashboard"
              class="inline-flex min-h-11 items-center justify-center rounded-xl border border-stone-300 px-5 text-sm font-medium text-stone-700 hover:bg-stone-50"
            >
              Cancelar
            </a>
            <button
              type="submit"
              [disabled]="submitting()"
              class="inline-flex min-h-11 items-center justify-center rounded-xl bg-emerald-800 px-6 text-sm font-semibold text-white transition hover:bg-emerald-900 disabled:opacity-50 cursor-pointer"
            >
              {{ submitting() ? 'Guardando…' : 'Guardar gasto' }}
            </button>
          </div>
        </form>
      } @else {
        <!-- MODALIDAD B: SALIDA GRUPAL -->
        <div class="space-y-5">
          <section class="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs sm:p-6 space-y-4">
            <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label for="group_title" class="block text-sm font-medium text-stone-700">
                  Nombre de la salida
                </label>
                <input
                  id="group_title"
                  type="text"
                  [value]="groupTitle()"
                  (input)="onGroupTitleInput($event)"
                  placeholder="Ej. Cena del viernes, Cancha, Viaje"
                  class="mt-1.5 block min-h-11 w-full rounded-xl border border-stone-300 bg-white px-3.5 text-sm focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
                />
              </div>

              <div>
                <label for="group_date" class="block text-sm font-medium text-stone-700">Fecha</label>
                <input
                  id="group_date"
                  type="date"
                  [value]="groupDate()"
                  (change)="onGroupDateChange($event)"
                  class="mt-1.5 block min-h-11 w-full rounded-xl border border-stone-300 bg-white px-3.5 text-sm focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
                />
              </div>
            </div>

            <!-- Total de la factura y modalidad de pago -->
            <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label for="group_total_bill" class="block text-sm font-medium text-stone-700">
                  Valor total de la factura (USD)
                </label>
                <input
                  id="group_total_bill"
                  type="text"
                  inputmode="decimal"
                  appDecimalInput
                  [value]="groupTotalBill()"
                  (input)="onGroupTotalBillInput($event)"
                  placeholder="55.00"
                  class="mt-1.5 block min-h-11 w-full rounded-xl border border-stone-300 bg-white px-3.5 text-base font-semibold tabular-nums focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
                />
              </div>

              <div>
                <span class="block text-sm font-medium text-stone-700">¿Cómo se pagó la cuenta?</span>
                <div
                  class="mt-1.5 grid grid-cols-2 gap-1.5 rounded-xl bg-stone-100 p-1"
                  role="group"
                  aria-label="Modalidad de pago de la factura"
                >
                  <button
                    type="button"
                    (click)="setGroupPaymentMode('single')"
                    [attr.aria-pressed]="groupPaymentMode() === 'single'"
                    [class.bg-white]="groupPaymentMode() === 'single'"
                    [class.text-emerald-900]="groupPaymentMode() === 'single'"
                    [class.shadow-xs]="groupPaymentMode() === 'single'"
                    class="min-h-9 rounded-lg px-2 text-xs font-semibold text-stone-600 transition cursor-pointer"
                  >
                    Pagó una persona
                  </button>
                  <button
                    type="button"
                    (click)="setGroupPaymentMode('multiple')"
                    [attr.aria-pressed]="groupPaymentMode() === 'multiple'"
                    [class.bg-white]="groupPaymentMode() === 'multiple'"
                    [class.text-emerald-900]="groupPaymentMode() === 'multiple'"
                    [class.shadow-xs]="groupPaymentMode() === 'multiple'"
                    class="min-h-9 rounded-lg px-2 text-xs font-semibold text-stone-600 transition cursor-pointer"
                  >
                    Pagaron por partes
                  </button>
                </div>
              </div>
            </div>

            @if (groupPaymentMode() === 'single') {
              <div>
                <label for="group_single_payer" class="block text-sm font-medium text-stone-700">
                  ¿Quién pagó toda la factura?
                </label>
                <select
                  id="group_single_payer"
                  [value]="singlePayerKey()"
                  (change)="onSinglePayerChange($event)"
                  class="mt-1.5 block min-h-11 w-full rounded-xl border border-stone-300 bg-white px-3.5 text-sm focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
                >
                  @for (p of groupParticipants(); track participantKey(p)) {
                    <option [value]="participantKey(p)">
                      {{ p.display_name }}{{ p.isSelf ? ' (Tú)' : p.kind === 'guest' ? ' (Invitado)' : '' }}
                    </option>
                  }
                </select>
                <p class="mt-1 text-xs text-stone-500">
                  Se asigna todo el total a esta persona automáticamente. Si pagó otra persona, agrégala en Participantes para elegirla aquí.
                </p>
              </div>
            }

            <div>
              <label for="group_description" class="block text-sm font-medium text-stone-700">
                Nota opcional
              </label>
              <input
                id="group_description"
                type="text"
                [value]="groupDescription()"
                (input)="onGroupDescriptionInput($event)"
                placeholder="Detalle de la salida (opcional)"
                class="mt-1.5 block min-h-11 w-full rounded-xl border border-stone-300 bg-white px-3.5 text-sm focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
              />
            </div>

            <!-- Selector de reparto -->
            <div>
              <span class="block text-sm font-medium text-stone-700">¿Cómo se divide la cuenta?</span>
              <div class="mt-2 grid grid-cols-3 gap-1.5 rounded-xl bg-stone-100 p-1">
                <button
                  type="button"
                  (click)="setSplitMode('equal')"
                  [class.bg-white]="splitMode() === 'equal'"
                  [class.text-emerald-900]="splitMode() === 'equal'"
                  [class.shadow-xs]="splitMode() === 'equal'"
                  class="min-h-10 rounded-lg px-2 text-xs font-semibold text-stone-600 transition sm:text-sm cursor-pointer"
                >
                  Partes iguales
                </button>
                <button
                  type="button"
                  (click)="setSplitMode('custom')"
                  [class.bg-white]="splitMode() === 'custom'"
                  [class.text-emerald-900]="splitMode() === 'custom'"
                  [class.shadow-xs]="splitMode() === 'custom'"
                  class="min-h-10 rounded-lg px-2 text-xs font-semibold text-stone-600 transition sm:text-sm cursor-pointer"
                >
                  Monto por persona
                </button>
                <button
                  type="button"
                  (click)="setSplitMode('percentage')"
                  [class.bg-white]="splitMode() === 'percentage'"
                  [class.text-emerald-900]="splitMode() === 'percentage'"
                  [class.shadow-xs]="splitMode() === 'percentage'"
                  class="min-h-10 rounded-lg px-2 text-xs font-semibold text-stone-600 transition sm:text-sm cursor-pointer"
                >
                  Por porcentaje
                </button>
              </div>
              <p class="mt-1.5 text-xs text-stone-500">
                @if (splitMode() === 'equal') {
                  El total se divide equitativamente entre todos los participantes.
                } @else if (splitMode() === 'custom') {
                  Indica cuánto consumió o con cuánto colabora cada persona (ej. alguien pone USD 10 y el resto se reparte entre los demás).
                } @else {
                  Define qué porcentaje del total le corresponde a cada persona (debe sumar 100%).
                }
              </p>
            </div>
          </section>

          <!-- Participantes de la salida -->
          <section class="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs sm:p-6 space-y-4">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 class="text-base font-semibold text-stone-900">
                  Participantes ({{ groupParticipants().length }})
                </h2>
                <p class="text-xs text-stone-600">
                  @if (groupPaymentMode() === 'single') {
                    Añade a quienes compartieron la salida; el valor de la factura se asigna a quien pagó.
                  } @else {
                    Indica cuánto aportó cada persona hasta completar el valor de la factura.
                  }
                </p>
              </div>
              <div class="text-right">
                <p class="text-xs text-stone-500">
                  {{ groupBillNumber() > 0 && groupPaymentMode() === 'single' ? 'Total factura' : 'Total pagado' }}
                </p>
                <p class="text-base font-bold tabular-nums text-emerald-800">
                  {{ (groupPaymentMode() === 'single' ? groupBillNumber() : groupTotalPaid()) | money: 'USD': false }}
                </p>
              </div>
            </div>

            @if (groupPaymentMode() === 'multiple' && groupBillNumber() > 0) {
              <div
                class="rounded-xl border px-3.5 py-2.5 text-xs font-medium"
                [class.border-emerald-200]="groupBillDelta() === 0"
                [class.bg-emerald-50]="groupBillDelta() === 0"
                [class.text-emerald-900]="groupBillDelta() === 0"
                [class.border-amber-200]="groupBillDelta() > 0"
                [class.bg-amber-50]="groupBillDelta() > 0"
                [class.text-amber-900]="groupBillDelta() > 0"
                [class.border-red-200]="groupBillDelta() < 0"
                [class.bg-red-50]="groupBillDelta() < 0"
                [class.text-red-800]="groupBillDelta() < 0"
              >
                @if (groupBillDelta() === 0) {
                  ✓ Los aportes coinciden exactamente con el total de la factura ({{ groupBillNumber() | money: 'USD': false }}).
                } @else if (groupBillDelta() > 0) {
                  Asignado: {{ groupTotalPaid() | money: 'USD': false }} de {{ groupBillNumber() | money: 'USD': false }} ·
                  <strong>Faltan {{ groupBillDelta() | money: 'USD': false }}</strong> por asignar.
                } @else {
                  Asignado: {{ groupTotalPaid() | money: 'USD': false }} de {{ groupBillNumber() | money: 'USD': false }} ·
                  <strong>Supera la factura por {{ (-groupBillDelta()) | money: 'USD': false }}</strong>.
                }
              </div>
            }

            <!-- Agregar usuario o invitado -->
            <div class="grid grid-cols-1 gap-3 rounded-xl border border-stone-200 bg-stone-50 p-3.5 sm:grid-cols-2">
              <div class="flex gap-2">
                <select
                  aria-label="Agregar usuario registrado"
                  [value]="selectedGroupUserId()"
                  (change)="selectedGroupUserId.set($any($event.target).value)"
                  class="min-h-10 flex-1 rounded-xl border border-stone-300 bg-white px-3 text-sm"
                >
                  <option value="">Agregar usuario…</option>
                  @for (u of availableGroupUsers(); track u.id) {
                    <option [value]="u.id">{{ u.display_name }} (&#64;{{ u.username }})</option>
                  }
                </select>
                <button
                  type="button"
                  (click)="addSelectedGroupUser()"
                  [disabled]="!selectedGroupUserId()"
                  class="min-h-10 rounded-xl bg-emerald-800 px-3.5 text-xs font-semibold text-white hover:bg-emerald-900 disabled:opacity-50 cursor-pointer"
                >
                  Añadir
                </button>
              </div>

              <div class="flex gap-2">
                <select
                  aria-label="Agregar invitado existente"
                  [value]="selectedGroupGuestId()"
                  (change)="selectedGroupGuestId.set($any($event.target).value)"
                  class="min-h-10 flex-1 rounded-xl border border-stone-300 bg-white px-3 text-sm"
                >
                  <option value="">Agregar invitado…</option>
                  @for (g of availableGroupGuests(); track g.id) {
                    <option [value]="g.id">{{ g.display_name }}</option>
                  }
                </select>
                <button
                  type="button"
                  (click)="addSelectedGroupGuest()"
                  [disabled]="!selectedGroupGuestId()"
                  class="min-h-10 rounded-xl border border-emerald-700 bg-white px-3.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-50 disabled:opacity-50 cursor-pointer"
                >
                  Añadir
                </button>
              </div>

              <div class="flex gap-2 sm:col-span-2">
                <input
                  type="text"
                  [value]="newGuestName()"
                  (input)="onGuestNameInput($event)"
                  placeholder="O crea y añade un invitado nuevo (ej. Mateo)"
                  class="min-h-10 flex-1 rounded-xl border border-stone-300 bg-white px-3 text-sm"
                />
                <button
                  type="button"
                  (click)="onQuickCreateGuest(true)"
                  [disabled]="creatingGuest() || !newGuestName().trim()"
                  class="min-h-10 rounded-xl border border-stone-300 bg-white px-3.5 text-xs font-semibold text-stone-800 hover:bg-stone-100 disabled:opacity-50 cursor-pointer"
                >
                  {{ creatingGuest() ? 'Creando…' : 'Crear y añadir' }}
                </button>
              </div>
            </div>

            <!-- Filas de participantes -->
            <div class="space-y-3">
              @for (p of groupParticipants(); track p.kind + ':' + p.id; let idx = $index) {
                <article class="rounded-xl border border-stone-200 bg-white p-3.5">
                  <div class="flex items-center justify-between gap-2">
                    <div class="flex items-center gap-2 min-w-0">
                      <span class="truncate text-sm font-semibold text-stone-900">{{ p.display_name }}</span>
                      @if (p.isSelf) {
                        <span class="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-900">
                          Tú
                        </span>
                      } @else if (p.kind === 'guest') {
                        <span class="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-900">
                          Invitado
                        </span>
                      }
                    </div>

                    @if (!p.isSelf) {
                      <button
                        type="button"
                        (click)="removeGroupParticipant(idx)"
                        class="text-xs font-medium text-red-700 hover:underline cursor-pointer"
                      >
                        Quitar
                      </button>
                    }
                  </div>

                  @if (groupPaymentMode() === 'single') {
                    <div class="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                      @if (participantKey(p) === singlePayerKey()) {
                        <span class="inline-flex items-center rounded-full bg-emerald-100 px-2.5 py-0.5 font-semibold text-emerald-900">
                          Pagó toda la factura ({{ groupBillNumber() | money: 'USD': false }})
                        </span>
                      } @else {
                        <span class="text-stone-500">Aportó USD 0.00</span>
                      }
                      @if (splitMode() === 'equal' && groupBillNumber() > 0 && groupParticipants().length > 0) {
                        <span class="text-stone-600 tabular-nums">
                          Cuota aprox. {{ (groupBillNumber() / groupParticipants().length) | money: 'USD': false }}
                        </span>
                      }
                    </div>
                  }

                  @if (groupPaymentMode() === 'multiple' || splitMode() !== 'equal') {
                    <div
                      class="mt-3 grid grid-cols-1 gap-3"
                      [class.sm:grid-cols-2]="groupPaymentMode() === 'multiple' && splitMode() !== 'equal'"
                    >
                      @if (groupPaymentMode() === 'multiple') {
                        <div>
                          <div class="flex items-center justify-between gap-2">
                            <label [attr.for]="'paid_' + idx" class="block text-xs font-medium text-stone-600">
                              Pagó (USD)
                            </label>
                            @if (groupBillDelta() > 0) {
                              <button
                                type="button"
                                (click)="assignRemainingToParticipant(idx)"
                                class="text-[11px] font-semibold text-emerald-800 hover:underline cursor-pointer"
                              >
                                + Asignar restante ({{ groupBillDelta() | money: 'USD': false }})
                              </button>
                            }
                          </div>
                          <input
                            [id]="'paid_' + idx"
                            type="text"
                            inputmode="decimal"
                            appDecimalInput
                            [value]="p.paid_amount"
                            (input)="updateParticipantField(idx, 'paid_amount', $any($event.target).value)"
                            placeholder="0.00"
                            class="mt-1 block min-h-10 w-full rounded-xl border border-stone-300 px-3 text-sm tabular-nums"
                          />
                        </div>
                      }

                      @if (splitMode() === 'custom') {
                        <div>
                          <div class="flex items-center justify-between gap-2">
                            <label [attr.for]="'share_' + idx" class="block text-xs font-medium text-stone-600">
                              Le corresponde pagar (USD)
                            </label>
                            @if (groupShareDelta() > 0) {
                              <button
                                type="button"
                                (click)="assignRemainingShareToParticipant(idx)"
                                class="text-[11px] font-semibold text-emerald-800 hover:underline cursor-pointer"
                              >
                                + Completar ({{ groupShareDelta() | money: 'USD': false }})
                              </button>
                            }
                          </div>
                          <input
                            [id]="'share_' + idx"
                            type="text"
                            inputmode="decimal"
                            appDecimalInput
                            [value]="p.share_amount"
                            (input)="updateParticipantField(idx, 'share_amount', $any($event.target).value)"
                            placeholder="Consumo o aporte acordado"
                            class="mt-1 block min-h-10 w-full rounded-xl border border-stone-300 px-3 text-sm tabular-nums"
                          />
                        </div>
                      } @else if (splitMode() === 'percentage') {
                        <div>
                          <label [attr.for]="'pct_' + idx" class="block text-xs font-medium text-stone-600">
                            Porcentaje que le corresponde (%)
                          </label>
                          <input
                            [id]="'pct_' + idx"
                            type="text"
                            inputmode="decimal"
                            appDecimalInput
                            [value]="p.share_percentage"
                            (input)="updateParticipantField(idx, 'share_percentage', $any($event.target).value)"
                            placeholder="25.00"
                            class="mt-1 block min-h-10 w-full rounded-xl border border-stone-300 px-3 text-sm tabular-nums"
                          />
                        </div>
                      }
                    </div>
                  }
                </article>
              }
            </div>

            @if (splitMode() === 'custom') {
              <div class="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-stone-200 bg-stone-50 px-3.5 py-2.5 text-xs text-stone-700">
                <p>
                  Repartido: <strong>{{ groupTotalCustomShares() | money: 'USD': false }}</strong> de
                  <strong>{{ groupEffectiveTotal() | money: 'USD': false }}</strong>
                  @if (groupShareDelta() > 0) {
                    · <strong class="text-amber-800">Faltan {{ groupShareDelta() | money: 'USD': false }}</strong>
                  } @else if (groupShareDelta() < 0) {
                    · <strong class="text-red-800">Excede por {{ (-groupShareDelta()) | money: 'USD': false }}</strong>
                  } @else if (groupEffectiveTotal() > 0) {
                    · <strong class="text-emerald-800">✓ Completo</strong>
                  }
                </p>
                @if (groupShareDelta() > 0) {
                  <button
                    type="button"
                    (click)="distributeRemainingSharesEqually()"
                    class="min-h-8 rounded-lg border border-emerald-700 bg-white px-3 text-xs font-semibold text-emerald-800 hover:bg-emerald-50 cursor-pointer"
                  >
                    Repartir restante en partes iguales
                  </button>
                }
              </div>
            } @else if (splitMode() === 'percentage') {
              <div class="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-stone-200 bg-stone-50 px-3.5 py-2.5 text-xs text-stone-700">
                <p>
                  Suma de porcentajes: <strong>{{ groupTotalPercentage().toFixed(2) }}%</strong> / 100.00%
                </p>
                @if (groupPercentageDelta() > 0) {
                  <button
                    type="button"
                    (click)="distributeRemainingPercentagesEqually()"
                    class="min-h-8 rounded-lg border border-emerald-700 bg-white px-3 text-xs font-semibold text-emerald-800 hover:bg-emerald-50 cursor-pointer"
                  >
                    Repartir {{ groupPercentageDelta().toFixed(2) }}% restante
                  </button>
                }
              </div>
            }

            <div class="flex justify-end pt-1">
              <button
                type="button"
                (click)="onPreviewGroup()"
                [disabled]="previewingGroup()"
                class="inline-flex min-h-11 items-center justify-center rounded-xl border border-emerald-800 bg-white px-5 text-sm font-semibold text-emerald-900 transition hover:bg-emerald-50 disabled:opacity-50 cursor-pointer"
              >
                {{ previewingGroup() ? 'Calculando…' : 'Calcular vista previa' }}
              </button>
            </div>
          </section>

          <!-- Vista previa de liquidación -->
          @if (groupPreview(); as prev) {
            <section class="rounded-2xl border border-emerald-300 bg-emerald-50/40 p-5 shadow-xs sm:p-6 space-y-4">
              <div class="flex items-center justify-between gap-2">
                <div>
                  <h2 class="text-base font-semibold text-emerald-950">Vista previa de liquidación</h2>
                  <p class="text-xs text-emerald-900/80">
                    Revisa cuotas, balances y las deudas que se generarán al confirmar.
                  </p>
                </div>
                <span class="text-base font-bold tabular-nums text-emerald-900">
                  {{ prev.total_amount | money: prev.currency: false }}
                </span>
              </div>

              <div class="grid grid-cols-1 gap-2 sm:grid-cols-2">
                @for (item of prev.participants; track item.display_name + $index) {
                  <div class="rounded-xl border border-emerald-200/80 bg-white p-3 text-xs">
                    <div class="flex items-center justify-between">
                      <span class="font-semibold text-stone-900">{{ item.display_name }}</span>
                      <span
                        class="font-bold tabular-nums"
                        [class.text-emerald-800]="asNumber(item.balance) > 0"
                        [class.text-rose-700]="asNumber(item.balance) < 0"
                        [class.text-stone-600]="asNumber(item.balance) === 0"
                      >
                        {{ asNumber(item.balance) > 0 ? '+' : '' }}{{ item.balance | money: prev.currency: false }}
                      </span>
                    </div>
                    <p class="mt-1 text-stone-600">
                      Pagó {{ item.paid_amount | money: prev.currency: false }} · Cuota {{ item.share_amount | money: prev.currency: false }}
                    </p>
                  </div>
                }
              </div>

              <div class="rounded-xl border border-stone-200 bg-white p-4">
                <h3 class="text-xs font-semibold uppercase tracking-wide text-stone-500">
                  Deudas que se crearán ({{ prev.transfers.length }})
                </h3>
                @if (prev.transfers.length === 0) {
                  <p class="mt-2 text-sm text-stone-600">
                    Todos están equilibrados; esta salida no genera deudas pendientes.
                  </p>
                } @else {
                  <ul class="mt-2 divide-y divide-stone-100">
                    @for (t of prev.transfers; track $index) {
                      <li class="flex items-center justify-between py-2 text-sm">
                        <span>
                          <strong class="font-semibold text-stone-900">{{ t.debtor_display_name }}</strong>
                          debe a
                          <strong class="font-semibold text-stone-900">{{ t.creditor_display_name }}</strong>
                        </span>
                        <span class="font-bold tabular-nums text-emerald-900">
                          {{ t.amount | money: prev.currency: false }}
                        </span>
                      </li>
                    }
                  </ul>
                }
              </div>

              <div class="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  (click)="groupPreview.set(null)"
                  class="min-h-11 rounded-xl border border-stone-300 bg-white px-5 text-sm font-medium text-stone-700 cursor-pointer"
                >
                  Editar datos
                </button>
                <button
                  type="button"
                  (click)="onConfirmGroupExpense()"
                  [disabled]="submitting()"
                  class="min-h-11 rounded-xl bg-emerald-800 px-6 text-sm font-semibold text-white hover:bg-emerald-900 disabled:opacity-50 cursor-pointer"
                >
                  {{ submitting() ? 'Confirmando…' : 'Confirmar salida y generar deudas' }}
                </button>
              </div>
            </section>
          }
        </div>
      }
    </div>
  `,
})
export class NewExpensePageComponent implements OnInit {
  private readonly fb = inject(FormBuilder);
  private readonly authService = inject(AuthService);
  private readonly financeService = inject(FinanceService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  protected readonly loadedTemplateId = signal<string | null>(null);
  protected readonly loadedTemplateTitle = signal<string | null>(null);
  private pendingTemplate: RecurringTemplateItem | null = null;

  protected readonly mode = signal<'individual' | 'group'>('individual');
  protected readonly users = signal<UserDirectoryItem[]>([]);
  protected readonly guests = signal<GuestItem[]>([]);
  protected readonly loadingPeople = signal(true);
  protected readonly counterpartyType = signal<'user' | 'guest'>('user');
  protected readonly payer = signal<'me' | 'counterparty'>('me');
  protected readonly newGuestName = signal('');
  protected readonly creatingGuest = signal(false);
  protected readonly submitting = signal(false);
  protected readonly error = signal<string | null>(null);

  // Group outing state
  protected readonly groupTitle = signal('');
  protected readonly groupDescription = signal('');
  protected readonly groupDate = signal(this.todayIso());
  protected readonly groupTotalBill = signal('');
  protected readonly groupPaymentMode = signal<'single' | 'multiple'>('single');
  protected readonly singlePayerKey = signal('');
  protected readonly splitMode = signal<SplitMode>('equal');
  protected readonly groupParticipants = signal<GroupParticipantRow[]>([]);
  protected readonly selectedGroupUserId = signal('');
  protected readonly selectedGroupGuestId = signal('');
  protected readonly previewingGroup = signal(false);
  protected readonly groupPreview = signal<GroupExpensePreviewResponse | null>(null);

  protected readonly form = this.fb.nonNullable.group({
    counterparty_id: ['', [Validators.required]],
    amount: ['', [Validators.required, Validators.pattern(/^\d+(\.\d{1,2})?$/)]],
    title: ['', [Validators.required, Validators.maxLength(160)]],
    description: ['', [Validators.maxLength(500)]],
    expense_date: [this.todayIso(), [Validators.required]],
  });

  protected readonly previewSummary = computed(() => {
    const cpId = this.form.controls.counterparty_id.value;
    const rawAmount = this.form.controls.amount.value;
    const numAmount = Number.parseFloat(rawAmount);
    if (!cpId || Number.isNaN(numAmount) || numAmount <= 0) {
      return null;
    }

    const name =
      this.counterpartyType() === 'user'
        ? this.users().find((u) => u.id === cpId)?.display_name
        : this.guests().find((g) => g.id === cpId)?.display_name;
    if (!name) {
      return null;
    }

    const formatted = `USD ${numAmount.toFixed(2)}`;
    return this.payer() === 'me'
      ? `${name} te deberá ${formatted}.`
      : `Le deberás ${formatted} a ${name}.`;
  });

  protected readonly availableGroupUsers = computed(() => {
    const existing = new Set(
      this.groupParticipants()
        .filter((p) => p.kind === 'user')
        .map((p) => p.id),
    );
    return this.users().filter((u) => !existing.has(u.id));
  });

  protected readonly availableGroupGuests = computed(() => {
    const existing = new Set(
      this.groupParticipants()
        .filter((p) => p.kind === 'guest')
        .map((p) => p.id),
    );
    return this.guests().filter((g) => !g.linked_user_id && !existing.has(g.id));
  });

  protected readonly groupBillNumber = computed(() => {
    const val = Number.parseFloat(this.groupTotalBill());
    return Number.isNaN(val) || val < 0 ? 0 : Math.round(val * 100) / 100;
  });

  protected readonly groupTotalPaid = computed(() => {
    const sum = this.groupParticipants().reduce(
      (acc, p) => acc + (Number.parseFloat(p.paid_amount) || 0),
      0,
    );
    return Math.round(sum * 100) / 100;
  });

  protected readonly groupBillDelta = computed(() => {
    const bill = this.groupBillNumber();
    if (bill <= 0) {
      return 0;
    }
    return Math.round((bill - this.groupTotalPaid()) * 100) / 100;
  });

  protected readonly groupTotalCustomShares = computed(() => {
    const sum = this.groupParticipants().reduce(
      (acc, p) => acc + (Number.parseFloat(p.share_amount) || 0),
      0,
    );
    return Math.round(sum * 100) / 100;
  });

  protected readonly groupEffectiveTotal = computed(() =>
    this.groupPaymentMode() === 'single' ? this.groupBillNumber() : this.groupTotalPaid(),
  );

  protected readonly groupShareDelta = computed(() => {
    const total = this.groupEffectiveTotal();
    if (total <= 0) {
      return 0;
    }
    return Math.round((total - this.groupTotalCustomShares()) * 100) / 100;
  });

  protected readonly groupTotalPercentage = computed(() => {
    const sum = this.groupParticipants().reduce(
      (acc, p) => acc + (Number.parseFloat(p.share_percentage) || 0),
      0,
    );
    return Math.round(sum * 100) / 100;
  });

  protected readonly groupPercentageDelta = computed(
    () => Math.round((100 - this.groupTotalPercentage()) * 100) / 100,
  );

  ngOnInit(): void {
    this.initSelfParticipant();
    this.loadPeople();
    const templateId = this.route.snapshot.queryParamMap.get('template');
    if (templateId) {
      this.financeService.getRecurringTemplate(templateId).subscribe({
        next: (tpl) => {
          this.pendingTemplate = tpl;
          this.applyPendingTemplate();
        },
        error: () => {
          this.error.set('No se pudo cargar la plantilla recurrente seleccionada.');
        },
      });
    }
  }

  protected asNumber(value: string): number {
    return Number.parseFloat(value) || 0;
  }

  protected setMode(next: 'individual' | 'group'): void {
    this.mode.set(next);
    this.error.set(null);
    this.groupPreview.set(null);
    if (next === 'group' && this.groupParticipants().length === 0) {
      this.initSelfParticipant();
    }
  }

  protected setCounterpartyType(type: 'user' | 'guest'): void {
    this.counterpartyType.set(type);
    this.form.controls.counterparty_id.setValue('');
    this.error.set(null);
  }

  protected setPayer(value: 'me' | 'counterparty'): void {
    this.payer.set(value);
  }

  protected onGuestNameInput(event: Event): void {
    this.newGuestName.set((event.target as HTMLInputElement).value);
  }

  protected onGroupTitleInput(event: Event): void {
    this.groupTitle.set((event.target as HTMLInputElement).value);
    this.groupPreview.set(null);
  }

  protected onGroupDateChange(event: Event): void {
    this.groupDate.set((event.target as HTMLInputElement).value);
    this.groupPreview.set(null);
  }

  protected onGroupDescriptionInput(event: Event): void {
    this.groupDescription.set((event.target as HTMLInputElement).value);
    this.groupPreview.set(null);
  }

  protected setSplitMode(next: SplitMode): void {
    this.splitMode.set(next);
    this.groupPreview.set(null);
    this.error.set(null);
  }

  protected addSelectedGroupUser(): void {
    const userId = this.selectedGroupUserId();
    const found = this.users().find((u) => u.id === userId);
    if (!found) {
      return;
    }
    this.groupParticipants.update((rows) => [
      ...rows,
      {
        kind: 'user',
        id: found.id,
        display_name: found.display_name,
        isSelf: false,
        paid_amount: '0',
        share_amount: '',
        share_percentage: '',
      },
    ]);
    this.selectedGroupUserId.set('');
    this.groupPreview.set(null);
  }

  protected addSelectedGroupGuest(): void {
    const guestId = this.selectedGroupGuestId();
    const found = this.guests().find((g) => g.id === guestId);
    if (!found) {
      return;
    }
    this.groupParticipants.update((rows) => [
      ...rows,
      {
        kind: 'guest',
        id: found.id,
        display_name: found.display_name,
        isSelf: false,
        paid_amount: '0',
        share_amount: '',
        share_percentage: '',
      },
    ]);
    this.selectedGroupGuestId.set('');
    this.groupPreview.set(null);
  }

  protected participantKey(p: Pick<GroupParticipantRow, 'kind' | 'id'>): string {
    return `${p.kind}:${p.id}`;
  }

  protected onGroupTotalBillInput(event: Event): void {
    const clean = sanitizeDecimalInput((event.target as HTMLInputElement).value, 2);
    this.groupTotalBill.set(clean);
    if (this.groupPaymentMode() === 'single') {
      this.syncSinglePayerAmounts();
    }
    this.groupPreview.set(null);
  }

  protected setGroupPaymentMode(next: 'single' | 'multiple'): void {
    this.groupPaymentMode.set(next);
    this.error.set(null);
    this.groupPreview.set(null);
    if (next === 'single') {
      if (this.groupBillNumber() <= 0 && this.groupTotalPaid() > 0) {
        this.groupTotalBill.set(this.groupTotalPaid().toFixed(2));
      }
      this.syncSinglePayerAmounts();
    }
  }

  protected onSinglePayerChange(event: Event): void {
    this.singlePayerKey.set((event.target as HTMLSelectElement).value);
    this.syncSinglePayerAmounts();
    this.groupPreview.set(null);
  }

  protected assignRemainingToParticipant(index: number): void {
    const delta = this.groupBillDelta();
    if (delta <= 0) {
      return;
    }
    this.groupParticipants.update((rows) =>
      rows.map((row, i) => {
        if (i !== index) {
          return row;
        }
        const current = Number.parseFloat(row.paid_amount) || 0;
        return { ...row, paid_amount: (current + delta).toFixed(2) };
      }),
    );
    this.groupPreview.set(null);
  }

  protected assignRemainingShareToParticipant(index: number): void {
    const delta = this.groupShareDelta();
    if (delta <= 0) {
      return;
    }
    this.groupParticipants.update((rows) =>
      rows.map((row, i) => {
        if (i !== index) {
          return row;
        }
        const current = Number.parseFloat(row.share_amount) || 0;
        return { ...row, share_amount: (current + delta).toFixed(2) };
      }),
    );
    this.groupPreview.set(null);
  }

  protected distributeRemainingSharesEqually(): void {
    const deltaCents = Math.round(this.groupShareDelta() * 100);
    const rows = this.groupParticipants();
    if (deltaCents <= 0 || rows.length === 0) {
      return;
    }
    const emptyIndices = rows
      .map((r, idx) => ({ idx, val: Number.parseFloat(r.share_amount) || 0 }))
      .filter((item) => item.val <= 0)
      .map((item) => item.idx);
    const targets = emptyIndices.length > 0 ? emptyIndices : rows.map((_, idx) => idx);
    const base = Math.floor(deltaCents / targets.length);
    const rem = deltaCents % targets.length;

    const addMap = new Map<number, number>();
    targets.forEach((rowIdx, pos) => {
      addMap.set(rowIdx, base + (pos < rem ? 1 : 0));
    });

    this.groupParticipants.set(
      rows.map((row, idx) => {
        const addCents = addMap.get(idx);
        if (!addCents) {
          return row;
        }
        const currentCents = Math.round((Number.parseFloat(row.share_amount) || 0) * 100);
        return { ...row, share_amount: ((currentCents + addCents) / 100).toFixed(2) };
      }),
    );
    this.groupPreview.set(null);
  }

  protected distributeRemainingPercentagesEqually(): void {
    const deltaBps = Math.round(this.groupPercentageDelta() * 100);
    const rows = this.groupParticipants();
    if (deltaBps <= 0 || rows.length === 0) {
      return;
    }
    const emptyIndices = rows
      .map((r, idx) => ({ idx, val: Number.parseFloat(r.share_percentage) || 0 }))
      .filter((item) => item.val <= 0)
      .map((item) => item.idx);
    const targets = emptyIndices.length > 0 ? emptyIndices : rows.map((_, idx) => idx);
    const base = Math.floor(deltaBps / targets.length);
    const rem = deltaBps % targets.length;

    const addMap = new Map<number, number>();
    targets.forEach((rowIdx, pos) => {
      addMap.set(rowIdx, base + (pos < rem ? 1 : 0));
    });

    this.groupParticipants.set(
      rows.map((row, idx) => {
        const addBps = addMap.get(idx);
        if (!addBps) {
          return row;
        }
        const currentBps = Math.round((Number.parseFloat(row.share_percentage) || 0) * 100);
        return { ...row, share_percentage: ((currentBps + addBps) / 100).toFixed(2) };
      }),
    );
    this.groupPreview.set(null);
  }

  protected removeGroupParticipant(index: number): void {
    const removed = this.groupParticipants()[index];
    this.groupParticipants.update((rows) => rows.filter((_, i) => i !== index));
    if (removed && this.participantKey(removed) === this.singlePayerKey()) {
      const first = this.groupParticipants()[0];
      this.singlePayerKey.set(first ? this.participantKey(first) : '');
      if (this.groupPaymentMode() === 'single') {
        this.syncSinglePayerAmounts();
      }
    }
    this.groupPreview.set(null);
  }

  protected updateParticipantField(
    index: number,
    field: 'paid_amount' | 'share_amount' | 'share_percentage',
    value: string,
  ): void {
    const clean = sanitizeDecimalInput(value, 2);
    this.groupParticipants.update((rows) =>
      rows.map((row, i) => (i === index ? { ...row, [field]: clean } : row)),
    );
    this.groupPreview.set(null);
  }

  protected onQuickCreateGuest(addToGroup = false): void {
    const name = this.newGuestName().trim();
    if (!name) {
      return;
    }

    this.creatingGuest.set(true);
    this.error.set(null);
    this.financeService.createGuest(name).subscribe({
      next: (created) => {
        this.guests.update((list) => [created, ...list]);
        if (addToGroup) {
          this.groupParticipants.update((rows) => [
            ...rows,
            {
              kind: 'guest',
              id: created.id,
              display_name: created.display_name,
              isSelf: false,
              paid_amount: '0',
              share_amount: '',
              share_percentage: '',
            },
          ]);
          this.groupPreview.set(null);
        } else {
          this.form.controls.counterparty_id.setValue(created.id);
        }
        this.newGuestName.set('');
        this.creatingGuest.set(false);
      },
      error: (err: unknown) => {
        this.creatingGuest.set(false);
        this.error.set(this.extractError(err, 'No se pudo crear el invitado.'));
      },
    });
  }

  protected onPreviewGroup(): void {
    this.error.set(null);
    const payload = this.buildGroupPayload();
    if (!payload) {
      return;
    }

    this.previewingGroup.set(true);
    this.financeService.previewGroupExpense(payload).subscribe({
      next: (preview) => {
        this.previewingGroup.set(false);
        this.groupPreview.set(preview);
      },
      error: (err: unknown) => {
        this.previewingGroup.set(false);
        this.groupPreview.set(null);
        this.error.set(this.extractError(err, 'No se pudo calcular la liquidación.'));
      },
    });
  }

  protected onConfirmGroupExpense(): void {
    this.error.set(null);
    const payload = this.buildGroupPayload();
    if (!payload) {
      return;
    }

    this.submitting.set(true);
    this.financeService.createGroupExpense(payload).subscribe({
      next: (created) => {
        this.submitting.set(false);
        this.markLoadedTemplateUsedIfAny();
        void this.router.navigate(['/outings', created.id]);
      },
      error: (err: unknown) => {
        this.submitting.set(false);
        this.error.set(this.extractError(err, 'No se pudo confirmar la salida grupal.'));
      },
    });
  }

  protected onSubmit(): void {
    this.error.set(null);

    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.error.set('Completa todos los campos obligatorios con un monto válido.');
      return;
    }

    const raw = this.form.getRawValue();
    const numericAmount = Number.parseFloat(raw.amount);
    if (Number.isNaN(numericAmount) || numericAmount <= 0) {
      this.error.set('El monto debe ser mayor que cero.');
      return;
    }

    this.submitting.set(true);
    this.financeService
      .createIndividualExpense({
        title: raw.title.trim(),
        description: raw.description.trim() || null,
        amount: numericAmount.toFixed(2),
        currency: 'USD',
        expense_date: raw.expense_date,
        counterparty_type: this.counterpartyType(),
        counterparty_id: raw.counterparty_id,
        payer: this.payer(),
      })
      .subscribe({
        next: (res) => {
          this.submitting.set(false);
          this.markLoadedTemplateUsedIfAny();
          void this.router.navigate(['/debts', res.debt.id]);
        },
        error: (err: unknown) => {
          this.submitting.set(false);
          this.error.set(this.extractError(err, 'No se pudo guardar el gasto.'));
        },
      });
  }

  private buildGroupPayload(): CreateGroupExpensePayload | null {
    const title = this.groupTitle().trim();
    if (!title) {
      this.error.set('Ingresa el nombre o concepto de la salida.');
      return null;
    }

    const rows = this.groupParticipants();
    if (rows.length < 2) {
      this.error.set('Agrega al menos un participante adicional para registrar una salida grupal.');
      return null;
    }

    const bill = this.groupBillNumber();
    if (this.groupPaymentMode() === 'single') {
      if (bill <= 0) {
        this.error.set('Ingresa el valor total de la factura mayor que cero.');
        return null;
      }
      this.syncSinglePayerAmounts();
    } else if (bill > 0 && Math.abs(this.groupTotalPaid() - bill) > 0.001) {
      this.error.set(
        `La suma de lo pagado por partes (USD ${this.groupTotalPaid().toFixed(2)}) debe coincidir con el total de la factura (USD ${bill.toFixed(2)}).`,
      );
      return null;
    }

    const updatedRows = this.groupParticipants();
    const mode = this.splitMode();
    return {
      title,
      description: this.groupDescription().trim() || null,
      currency: 'USD',
      expense_date: this.groupDate(),
      split_mode: mode,
      participants: updatedRows.map((row) => ({
        kind: row.kind,
        id: row.id,
        paid_amount: (Number.parseFloat(row.paid_amount) || 0).toFixed(2),
        share_amount:
          mode === 'custom' ? (Number.parseFloat(row.share_amount) || 0).toFixed(2) : null,
        share_percentage:
          mode === 'percentage'
            ? (Number.parseFloat(row.share_percentage) || 0).toFixed(2)
            : null,
      })),
    };
  }

  private syncSinglePayerAmounts(): void {
    const rows = this.groupParticipants();
    if (rows.length === 0) {
      return;
    }
    let payerKey = this.singlePayerKey();
    if (!payerKey || !rows.some((r) => this.participantKey(r) === payerKey)) {
      payerKey = this.participantKey(rows[0]);
      this.singlePayerKey.set(payerKey);
    }
    const billStr = this.groupBillNumber() > 0 ? this.groupBillNumber().toFixed(2) : '';
    this.groupParticipants.set(
      rows.map((row) => ({
        ...row,
        paid_amount: this.participantKey(row) === payerKey ? billStr : '0',
      })),
    );
  }

  private initSelfParticipant(): void {
    const me = this.authService.user();
    if (!me) {
      return;
    }
    const selfRow: GroupParticipantRow = {
      kind: 'user',
      id: me.id,
      display_name: me.display_name,
      isSelf: true,
      paid_amount: '',
      share_amount: '',
      share_percentage: '',
    };
    this.groupParticipants.set([selfRow]);
    this.singlePayerKey.set(this.participantKey(selfRow));
  }

  private loadPeople(): void {
    this.loadingPeople.set(true);
    this.financeService.getUserDirectory().subscribe({
      next: (res) => {
        this.users.set(res.items);
        this.loadingPeople.set(false);
        this.applyPendingTemplate();
      },
      error: () => {
        this.loadingPeople.set(false);
      },
    });

    this.financeService.getGuests().subscribe({
      next: (res) => {
        this.guests.set(res.items);
        this.applyPendingTemplate();
      },
      error: () => {},
    });
  }

  private applyPendingTemplate(): void {
    const tpl = this.pendingTemplate;
    if (!tpl) {
      return;
    }
    this.loadedTemplateId.set(tpl.id);
    this.loadedTemplateTitle.set(tpl.title);

    if (tpl.expense_type === 'individual') {
      this.mode.set('individual');
      const d = tpl.template_data;
      if (d.counterparty_type === 'user' || d.counterparty_type === 'guest') {
        this.counterpartyType.set(d.counterparty_type);
      }
      if (d.payer === 'me' || d.payer === 'counterparty') {
        this.payer.set(d.payer);
      }
      this.form.patchValue({
        title: tpl.title,
        description: tpl.description ?? '',
        amount: d.amount ?? '',
        counterparty_id: d.counterparty_id ?? '',
        expense_date: this.todayIso(),
      });
      return;
    }

    this.mode.set('group');
    const d = tpl.template_data;
    this.groupTitle.set(tpl.title);
    this.groupDescription.set(tpl.description ?? '');
    this.groupDate.set(this.todayIso());
    this.groupTotalBill.set(d.total_bill ?? '');
    this.groupPaymentMode.set(d.payment_mode === 'multiple' ? 'multiple' : 'single');
    if (d.split_mode === 'equal' || d.split_mode === 'custom' || d.split_mode === 'percentage') {
      this.splitMode.set(d.split_mode);
    }

    const me = this.authService.user();
    const userMap = new Map(this.users().map((u) => [u.id, u.display_name]));
    const guestMap = new Map(this.guests().map((g) => [g.id, g.display_name]));

    if (d.participants && d.participants.length > 0) {
      const built: GroupParticipantRow[] = d.participants.map((p) => {
        const isSelf = p.kind === 'user' && me?.id === p.id;
        const name = isSelf
          ? (me?.display_name ?? 'Tú')
          : p.kind === 'user'
            ? (userMap.get(p.id) ?? 'Usuario')
            : (guestMap.get(p.id) ?? 'Invitado');
        return {
          kind: p.kind,
          id: p.id,
          display_name: name,
          isSelf,
          paid_amount: p.paid_amount ?? '0',
          share_amount: p.share_amount ?? '',
          share_percentage: p.share_percentage ?? '',
        };
      });
      this.groupParticipants.set(built);
      if (d.single_payer_kind && d.single_payer_id) {
        this.singlePayerKey.set(`${d.single_payer_kind}:${d.single_payer_id}`);
      } else if (built.length > 0) {
        this.singlePayerKey.set(this.participantKey(built[0]));
      }
      if (this.groupPaymentMode() === 'single') {
        this.syncSinglePayerAmounts();
      }
    }
  }

  private markLoadedTemplateUsedIfAny(): void {
    const templateId = this.loadedTemplateId();
    if (!templateId) {
      return;
    }
    this.financeService.markRecurringTemplateUsed(templateId).subscribe({
      next: () => {},
      error: () => {},
    });
  }

  private todayIso(): string {
    const now = new Date();
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const day = String(now.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  private extractError(err: unknown, fallback: string): string {
    if (err instanceof HttpErrorResponse && typeof err.error?.detail === 'string') {
      return err.error.detail;
    }
    return fallback;
  }
}
