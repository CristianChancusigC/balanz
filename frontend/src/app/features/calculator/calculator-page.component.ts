import { Component, computed, signal } from '@angular/core';

import { DecimalInputDirective, sanitizeDecimalInput } from '../../shared/directives/decimal-input.directive';
import { MoneyPipe } from '../../shared/pipes/money.pipe';
import { PrivateDebtEntry, calculatePrivateSettlement } from './calculator.engine';

@Component({
  selector: 'app-calculator-page',
  imports: [DecimalInputDirective, MoneyPipe],
  template: `
    <div class="space-y-6">
      <header class="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p class="text-xs font-semibold uppercase tracking-wider text-emerald-700">
            Utilidad independiente
          </p>
          <h1 class="mt-1 text-2xl font-bold tracking-tight text-stone-900">
            Calculadora privada de deudas
          </h1>
          <p class="mt-0.5 text-sm text-stone-600">
            Simula cuentas entre varias personas y obtén la liquidación mínima sin tocar tus deudas reales.
          </p>
        </div>

        <div class="flex flex-wrap gap-2">
          <button
            type="button"
            (click)="loadExample()"
            class="min-h-10 rounded-xl border border-stone-300 bg-white px-3.5 text-xs font-semibold text-stone-700 hover:bg-stone-50 cursor-pointer"
          >
            Cargar ejemplo
          </button>
          @if (entries().length > 0) {
            <button
              type="button"
              (click)="clearAll()"
              class="min-h-10 rounded-xl border border-red-200 bg-white px-3.5 text-xs font-semibold text-red-800 hover:bg-red-50 cursor-pointer"
            >
              Limpiar todo
            </button>
          }
        </div>
      </header>

      <!-- Aviso permanente de aislamiento -->
      <div
        role="note"
        class="rounded-2xl border border-emerald-200 bg-emerald-50/70 px-4 py-3 text-xs text-emerald-950"
      >
        <strong class="font-semibold">100% privada y local:</strong> los datos ingresados aquí solo
        existen en tu navegador. No consultan balances de otros usuarios ni crean, editan o eliminan
        deudas reales en Balanz.
      </div>

      @if (formError(); as err) {
        <div role="alert" class="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {{ err }}
        </div>
      }

      @if (copiedFeedback()) {
        <div role="status" class="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
          Resumen copiado al portapapeles.
        </div>
      }

      <!-- Formulario de nueva relación -->
      <section class="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs space-y-4">
        <h2 class="text-base font-semibold text-stone-900">Agregar relación de deuda</h2>

        <div class="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label for="calc_debtor" class="block text-xs font-medium text-stone-600">Quién debe</label>
            <input
              id="calc_debtor"
              type="text"
              [value]="debtorInput()"
              (input)="debtorInput.set($any($event.target).value)"
              placeholder="Ej. Luis"
              class="mt-1 block min-h-11 w-full rounded-xl border border-stone-300 bg-white px-3 text-sm"
            />
          </div>

          <div>
            <label for="calc_creditor" class="block text-xs font-medium text-stone-600">A quién le debe</label>
            <input
              id="calc_creditor"
              type="text"
              [value]="creditorInput()"
              (input)="creditorInput.set($any($event.target).value)"
              placeholder="Ej. Karen"
              class="mt-1 block min-h-11 w-full rounded-xl border border-stone-300 bg-white px-3 text-sm"
            />
          </div>

          <div>
            <label for="calc_amount" class="block text-xs font-medium text-stone-600">Monto (USD)</label>
            <input
              id="calc_amount"
              type="text"
              inputmode="decimal"
              appDecimalInput
              [value]="amountInput()"
              (input)="onAmountInput($event)"
              placeholder="15.00"
              class="mt-1 block min-h-11 w-full rounded-xl border border-stone-300 bg-white px-3 text-sm tabular-nums"
            />
          </div>

          <div>
            <label for="calc_note" class="block text-xs font-medium text-stone-600">Concepto (opcional)</label>
            <input
              id="calc_note"
              type="text"
              [value]="noteInput()"
              (input)="noteInput.set($any($event.target).value)"
              placeholder="Ej. Entradas"
              class="mt-1 block min-h-11 w-full rounded-xl border border-stone-300 bg-white px-3 text-sm"
            />
          </div>
        </div>

        <div class="flex justify-end">
          <button
            type="button"
            (click)="addEntry()"
            class="min-h-11 rounded-xl bg-emerald-800 px-5 text-sm font-semibold text-white hover:bg-emerald-900 cursor-pointer"
          >
            Agregar deuda a la simulación
          </button>
        </div>
      </section>

      <!-- Lista de deudas ingresadas -->
      <section class="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs space-y-3">
        <div class="flex items-center justify-between gap-2">
          <h2 class="text-base font-semibold text-stone-900">
            Relaciones ingresadas ({{ entries().length }})
          </h2>
          @if (entries().length > 0) {
            <span class="text-xs text-stone-500">
              Total bruto: <strong class="tabular-nums text-stone-800">{{ result().totalOriginalAmount | money: 'USD' }}</strong>
            </span>
          }
        </div>

        @if (entries().length === 0) {
          <p class="rounded-xl border border-dashed border-stone-200 p-6 text-center text-sm text-stone-500">
            Agrega dos o más deudas arriba (o presiona “Cargar ejemplo”) para ver la liquidación simplificada.
          </p>
        } @else {
          <ul class="divide-y divide-stone-100">
            @for (entry of entries(); track entry.id) {
              <li class="flex flex-wrap items-center justify-between gap-3 py-2.5 text-sm">
                <div class="min-w-0">
                  <p class="text-stone-800">
                    <strong class="font-semibold text-stone-900">{{ entry.debtorName }}</strong>
                    debe a
                    <strong class="font-semibold text-stone-900">{{ entry.creditorName }}</strong>
                  </p>
                  @if (entry.note) {
                    <p class="text-xs text-stone-500">{{ entry.note }}</p>
                  }
                </div>

                <div class="flex items-center gap-3">
                  <span class="font-bold tabular-nums text-stone-900">
                    {{ entry.amount | money: 'USD' }}
                  </span>
                  <button
                    type="button"
                    (click)="removeEntry(entry.id)"
                    class="text-xs font-medium text-red-700 hover:underline cursor-pointer"
                  >
                    Quitar
                  </button>
                </div>
              </li>
            }
          </ul>
        }
      </section>

      <!-- Resultados: Saldos netos y liquidación mínima -->
      @if (result().balances.length > 0) {
        <div class="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <section class="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs space-y-3">
            <h2 class="text-base font-semibold text-stone-900">Saldos netos</h2>
            <div class="space-y-2">
              @for (b of result().balances; track b.name) {
                <div class="flex items-center justify-between rounded-xl border border-stone-200 bg-stone-50/70 px-3.5 py-2.5 text-sm">
                  <span class="font-medium text-stone-900">{{ b.name }}</span>
                  <span
                    class="font-bold tabular-nums"
                    [class.text-emerald-800]="b.netCents > 0"
                    [class.text-rose-700]="b.netCents < 0"
                    [class.text-stone-500]="b.netCents === 0"
                  >
                    {{ b.netCents > 0 ? '+' : '' }}{{ b.netAmount | money: 'USD' }}
                  </span>
                </div>
              }
            </div>
          </section>

          <section class="rounded-2xl border border-emerald-200 bg-white p-5 shadow-xs space-y-3">
            <div class="flex items-center justify-between gap-2">
              <div>
                <h2 class="text-base font-semibold text-stone-900">Liquidación simplificada</h2>
                <p class="text-xs text-stone-500">
                  Total a mover: {{ result().totalSimplifiedAmount | money: 'USD' }}
                </p>
              </div>
              @if (result().transfers.length > 0) {
                <button
                  type="button"
                  (click)="copySummary()"
                  class="min-h-9 rounded-lg border border-emerald-700 bg-white px-3 text-xs font-semibold text-emerald-800 hover:bg-emerald-50 cursor-pointer"
                >
                  Copiar resumen
                </button>
              }
            </div>

            @if (result().transfers.length === 0) {
              <p class="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
                Todas las cuentas se compensan entre sí: nadie necesita transferir dinero.
              </p>
            } @else {
              <ul class="space-y-2">
                @for (t of result().transfers; track $index) {
                  <li class="flex items-center justify-between rounded-xl border border-stone-200 bg-stone-50/70 px-3.5 py-2.5 text-sm">
                    <span>
                      <strong class="font-semibold text-stone-900">{{ t.from }}</strong>
                      paga a
                      <strong class="font-semibold text-stone-900">{{ t.to }}</strong>
                    </span>
                    <span class="font-bold tabular-nums text-emerald-800">
                      {{ t.amount | money: 'USD' }}
                    </span>
                  </li>
                }
              </ul>
            }
          </section>
        </div>
      }
    </div>
  `,
})
export class CalculatorPageComponent {
  protected readonly debtorInput = signal('');
  protected readonly creditorInput = signal('');
  protected readonly amountInput = signal('');
  protected readonly noteInput = signal('');
  protected readonly formError = signal<string | null>(null);
  protected readonly copiedFeedback = signal(false);

  protected readonly entries = signal<PrivateDebtEntry[]>([]);
  protected readonly result = computed(() => calculatePrivateSettlement(this.entries()));

  private nextId = 1;

  protected onAmountInput(event: Event): void {
    this.amountInput.set(sanitizeDecimalInput((event.target as HTMLInputElement).value, 2));
  }

  protected addEntry(): void {
    this.formError.set(null);
    const debtor = this.debtorInput().trim();
    const creditor = this.creditorInput().trim();
    const numAmount = Number.parseFloat(this.amountInput());

    if (!debtor || !creditor) {
      this.formError.set('Ingresa el nombre de quien debe y a quién le debe.');
      return;
    }
    if (debtor.toLowerCase() === creditor.toLowerCase()) {
      this.formError.set('Las dos personas deben ser diferentes.');
      return;
    }
    if (Number.isNaN(numAmount) || numAmount <= 0) {
      this.formError.set('Ingresa un monto mayor que cero.');
      return;
    }

    const id = `calc-${this.nextId++}`;
    this.entries.update((list) => [
      ...list,
      {
        id,
        debtorName: debtor,
        creditorName: creditor,
        amount: numAmount.toFixed(2),
        note: this.noteInput().trim() || undefined,
      },
    ]);

    this.debtorInput.set('');
    this.creditorInput.set('');
    this.amountInput.set('');
    this.noteInput.set('');
  }

  protected removeEntry(id: string): void {
    this.entries.update((list) => list.filter((e) => e.id !== id));
  }

  protected clearAll(): void {
    this.entries.set([]);
    this.formError.set(null);
  }

  protected loadExample(): void {
    this.formError.set(null);
    this.entries.set([
      { id: `calc-${this.nextId++}`, debtorName: 'Luis', creditorName: 'Karen', amount: '20.00', note: 'Cena' },
      { id: `calc-${this.nextId++}`, debtorName: 'Karen', creditorName: 'Mateo', amount: '15.00', note: 'Taxi' },
      { id: `calc-${this.nextId++}`, debtorName: 'Mateo', creditorName: 'Luis', amount: '5.00', note: 'Café' },
    ]);
  }

  protected copySummary(): void {
    const lines = [
      'Liquidación simplificada (Calculadora Balanz):',
      ...this.result().transfers.map((t) => `- ${t.from} paga USD ${t.amount} a ${t.to}`),
    ];
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      void navigator.clipboard.writeText(lines.join('\n')).then(() => {
        this.copiedFeedback.set(true);
        setTimeout(() => this.copiedFeedback.set(false), 2500);
      });
    }
  }
}
