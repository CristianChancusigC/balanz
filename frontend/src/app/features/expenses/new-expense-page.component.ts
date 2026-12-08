import { HttpErrorResponse } from '@angular/common/http';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';

import { GuestItem, UserDirectoryItem } from '../../core/models/finance.model';
import { FinanceService } from '../../core/services/finance.service';
import { DecimalInputDirective } from '../../shared/directives/decimal-input.directive';

@Component({
  selector: 'app-new-expense-page',
  imports: [ReactiveFormsModule, RouterLink, DecimalInputDirective],
  template: `
    <div class="space-y-6">
      <header class="flex items-center justify-between gap-3">
        <div>
          <p class="text-xs font-semibold uppercase tracking-wider text-emerald-700">Entre personas</p>
          <h1 class="mt-1 text-2xl font-bold tracking-tight text-stone-900">Registrar gasto</h1>
          <p class="mt-0.5 text-sm text-stone-600">
            Registra una deuda individual con un usuario de Balanz o un invitado sin cuenta.
          </p>
        </div>
        <a
          routerLink="/dashboard"
          class="inline-flex min-h-10 items-center rounded-xl border border-stone-300 bg-white px-3 text-xs font-medium text-stone-700 hover:bg-stone-50"
        >
          Volver
        </a>
      </header>

      @if (error(); as err) {
        <div role="alert" class="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {{ err }}
        </div>
      }

      <form
        [formGroup]="form"
        (ngSubmit)="onSubmit()"
        class="space-y-5 rounded-2xl border border-stone-200 bg-white p-5 shadow-xs sm:p-6"
        novalidate
      >
        <!-- Tipo de contraparte -->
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

        <!-- Selector de persona -->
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
                  (click)="onQuickCreateGuest()"
                  [disabled]="creatingGuest() || !newGuestName().trim()"
                  class="min-h-10 rounded-xl border border-emerald-700 bg-white px-4 text-xs font-semibold text-emerald-800 transition hover:bg-emerald-50 disabled:opacity-50 cursor-pointer"
                >
                  {{ creatingGuest() ? 'Creando…' : 'Agregar invitado' }}
                </button>
              </div>
            </div>
          </div>
        }

        <!-- Quién pagó -->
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

        <!-- Monto y fecha -->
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

        <!-- Concepto y nota -->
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
          <label for="description" class="block text-sm font-medium text-stone-700">
            Nota opcional
          </label>
          <textarea
            id="description"
            rows="2"
            formControlName="description"
            placeholder="Detalle adicional (opcional)"
            class="mt-1.5 block w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-sm text-stone-900 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
          ></textarea>
        </div>

        <!-- Resumen previo -->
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
    </div>
  `,
})
export class NewExpensePageComponent implements OnInit {
  private readonly fb = inject(FormBuilder);
  private readonly financeService = inject(FinanceService);
  private readonly router = inject(Router);

  protected readonly users = signal<UserDirectoryItem[]>([]);
  protected readonly guests = signal<GuestItem[]>([]);
  protected readonly loadingPeople = signal(true);
  protected readonly counterpartyType = signal<'user' | 'guest'>('user');
  protected readonly payer = signal<'me' | 'counterparty'>('me');
  protected readonly newGuestName = signal('');
  protected readonly creatingGuest = signal(false);
  protected readonly submitting = signal(false);
  protected readonly error = signal<string | null>(null);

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

  ngOnInit(): void {
    this.loadPeople();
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

  protected onQuickCreateGuest(): void {
    const name = this.newGuestName().trim();
    if (!name) {
      return;
    }

    this.creatingGuest.set(true);
    this.error.set(null);
    this.financeService.createGuest(name).subscribe({
      next: (created) => {
        this.guests.update((list) => [created, ...list]);
        this.form.controls.counterparty_id.setValue(created.id);
        this.newGuestName.set('');
        this.creatingGuest.set(false);
      },
      error: (err: unknown) => {
        this.creatingGuest.set(false);
        this.error.set(this.extractError(err, 'No se pudo crear el invitado.'));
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
          void this.router.navigate(['/debts', res.debt.id]);
        },
        error: (err: unknown) => {
          this.submitting.set(false);
          this.error.set(this.extractError(err, 'No se pudo guardar el gasto.'));
        },
      });
  }

  private loadPeople(): void {
    this.loadingPeople.set(true);
    this.financeService.getUserDirectory().subscribe({
      next: (res) => {
        this.users.set(res.items);
        this.loadingPeople.set(false);
      },
      error: () => {
        this.loadingPeople.set(false);
      },
    });

    this.financeService.getGuests().subscribe({
      next: (res) => this.guests.set(res.items),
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
