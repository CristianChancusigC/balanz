import { HttpErrorResponse } from '@angular/common/http';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';

import {
  GuestItem,
  RecurringFrequency,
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

interface GroupPersonPick {
  kind: 'user' | 'guest';
  id: string;
  display_name: string;
  isSelf: boolean;
}

@Component({
  selector: 'app-recurring-page',
  imports: [RouterLink, DecimalInputDirective, MoneyPipe],
  template: `
    <div class="space-y-6">
      <header class="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p class="text-xs font-semibold uppercase tracking-wider text-emerald-700">
            Plantillas reutilizables
          </p>
          <h1 class="mt-1 text-2xl font-bold tracking-tight text-stone-900">Gastos recurrentes</h1>
          <p class="mt-0.5 text-sm text-stone-600">
            Guarda tus gastos repetitivos (cancha, suscripciones, almuerzos) y genera un borrador revisable antes de publicar.
          </p>
        </div>

        <button
          type="button"
          (click)="showForm.set(!showForm())"
          class="inline-flex min-h-11 items-center justify-center rounded-xl bg-emerald-800 px-4 text-sm font-semibold text-white hover:bg-emerald-900 cursor-pointer"
        >
          {{ showForm() ? 'Cerrar formulario' : '+ Nueva plantilla' }}
        </button>
      </header>

      <div
        role="note"
        class="rounded-2xl border border-stone-200 bg-white px-4 py-3 text-xs text-stone-600"
      >
        <strong class="text-stone-900">Control total:</strong> ninguna plantilla crea deudas automáticamente.
        Al presionar <strong class="text-emerald-800">Generar borrador</strong>, revisarás los datos y decidirás si publicarlo.
      </div>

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

      @if (showForm()) {
        <section class="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs space-y-4">
          <h2 class="text-base font-semibold text-stone-900">Crear plantilla recurrente</h2>

          <!-- Tipo -->
          <div class="grid grid-cols-2 gap-1.5 rounded-xl bg-stone-100 p-1">
            <button
              type="button"
              (click)="setExpenseType('individual')"
              [class.bg-white]="expenseType() === 'individual'"
              [class.text-emerald-900]="expenseType() === 'individual'"
              [class.shadow-xs]="expenseType() === 'individual'"
              class="min-h-10 rounded-lg text-xs font-semibold text-stone-600 cursor-pointer"
            >
              Entre personas (1 a 1)
            </button>
            <button
              type="button"
              (click)="setExpenseType('group')"
              [class.bg-white]="expenseType() === 'group'"
              [class.text-emerald-900]="expenseType() === 'group'"
              [class.shadow-xs]="expenseType() === 'group'"
              class="min-h-10 rounded-lg text-xs font-semibold text-stone-600 cursor-pointer"
            >
              Salida grupal
            </button>
          </div>

          <div class="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div class="sm:col-span-2">
              <label for="rec_title" class="block text-xs font-medium text-stone-600">Concepto</label>
              <input
                id="rec_title"
                type="text"
                [value]="title()"
                (input)="title.set($any($event.target).value)"
                placeholder="Ej. Cancha de los jueves, Spotify familiar"
                class="mt-1 block min-h-11 w-full rounded-xl border border-stone-300 bg-white px-3 text-sm"
              />
            </div>

            <div>
              <label for="rec_freq" class="block text-xs font-medium text-stone-600">Frecuencia</label>
              <select
                id="rec_freq"
                [value]="frequency()"
                (change)="frequency.set($any($event.target).value)"
                class="mt-1 block min-h-11 w-full rounded-xl border border-stone-300 bg-white px-3 text-sm"
              >
                <option value="weekly">Semanal</option>
                <option value="biweekly">Quincenal</option>
                <option value="monthly">Mensual</option>
                <option value="custom">Personalizada</option>
              </select>
            </div>
          </div>

          <div class="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label for="rec_amount" class="block text-xs font-medium text-stone-600">
                {{ expenseType() === 'individual' ? 'Monto (USD)' : 'Total factura (USD)' }}
              </label>
              <input
                id="rec_amount"
                type="text"
                inputmode="decimal"
                appDecimalInput
                [value]="amount()"
                (input)="amount.set(cleanDecimal($any($event.target).value))"
                placeholder="20.00"
                class="mt-1 block min-h-11 w-full rounded-xl border border-stone-300 bg-white px-3 text-sm tabular-nums"
              />
            </div>

            <div>
              <label for="rec_due" class="block text-xs font-medium text-stone-600">
                Próxima fecha sugerida
              </label>
              <input
                id="rec_due"
                type="date"
                [value]="nextDueDate()"
                (change)="nextDueDate.set($any($event.target).value)"
                class="mt-1 block min-h-11 w-full rounded-xl border border-stone-300 bg-white px-3 text-sm"
              />
            </div>

            <div>
              <label for="rec_desc" class="block text-xs font-medium text-stone-600">Nota opcional</label>
              <input
                id="rec_desc"
                type="text"
                [value]="description()"
                (input)="description.set($any($event.target).value)"
                placeholder="Detalle opcional"
                class="mt-1 block min-h-11 w-full rounded-xl border border-stone-300 bg-white px-3 text-sm"
              />
            </div>
          </div>

          @if (expenseType() === 'individual') {
            <div class="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label for="rec_cp_type" class="block text-xs font-medium text-stone-600">Tipo de persona</label>
                <select
                  id="rec_cp_type"
                  [value]="counterpartyType()"
                  (change)="onCounterpartyTypeChange($any($event.target).value)"
                  class="mt-1 block min-h-11 w-full rounded-xl border border-stone-300 bg-white px-3 text-sm"
                >
                  <option value="user">Usuario registrado</option>
                  <option value="guest">Invitado</option>
                </select>
              </div>

              <div>
                <label for="rec_cp_id" class="block text-xs font-medium text-stone-600">Persona</label>
                <select
                  id="rec_cp_id"
                  [value]="counterpartyId()"
                  (change)="counterpartyId.set($any($event.target).value)"
                  class="mt-1 block min-h-11 w-full rounded-xl border border-stone-300 bg-white px-3 text-sm"
                >
                  <option value="">Selecciona…</option>
                  @if (counterpartyType() === 'user') {
                    @for (u of users(); track u.id) {
                      <option [value]="u.id">{{ u.display_name }}</option>
                    }
                  } @else {
                    @for (g of unlinkedGuests(); track g.id) {
                      <option [value]="g.id">{{ g.display_name }}</option>
                    }
                  }
                </select>
              </div>

              <div>
                <label for="rec_payer" class="block text-xs font-medium text-stone-600">¿Quién paga?</label>
                <select
                  id="rec_payer"
                  [value]="payer()"
                  (change)="payer.set($any($event.target).value)"
                  class="mt-1 block min-h-11 w-full rounded-xl border border-stone-300 bg-white px-3 text-sm"
                >
                  <option value="me">Yo pago (me deben)</option>
                  <option value="counterparty">La otra persona paga (le debo)</option>
                </select>
              </div>
            </div>
          } @else {
            <div class="space-y-3 rounded-xl border border-stone-200 bg-stone-50/70 p-3.5">
              <div class="flex flex-wrap items-center justify-between gap-2">
                <span class="text-xs font-semibold text-stone-700">
                  Participantes ({{ groupPeople().length }})
                </span>
                <select
                  aria-label="Modo de reparto"
                  [value]="groupSplitMode()"
                  (change)="groupSplitMode.set($any($event.target).value)"
                  class="min-h-9 rounded-lg border border-stone-300 bg-white px-2.5 text-xs"
                >
                  <option value="equal">Partes iguales</option>
                  <option value="custom">Monto por persona</option>
                  <option value="percentage">Por porcentaje</option>
                </select>
              </div>

              <div class="flex flex-wrap gap-2">
                <select
                  aria-label="Añadir usuario a plantilla"
                  [value]="selectedUserToAdd()"
                  (change)="selectedUserToAdd.set($any($event.target).value)"
                  class="min-h-10 flex-1 rounded-xl border border-stone-300 bg-white px-3 text-xs"
                >
                  <option value="">Agregar usuario…</option>
                  @for (u of availableGroupUsers(); track u.id) {
                    <option [value]="u.id">{{ u.display_name }}</option>
                  }
                </select>
                <button
                  type="button"
                  (click)="addGroupUser()"
                  [disabled]="!selectedUserToAdd()"
                  class="min-h-10 rounded-xl bg-emerald-800 px-3 text-xs font-semibold text-white disabled:opacity-40 cursor-pointer"
                >
                  Añadir
                </button>
              </div>

              <div class="flex flex-wrap gap-2">
                @for (p of groupPeople(); track p.kind + ':' + p.id; let i = $index) {
                  <span class="inline-flex items-center gap-1.5 rounded-full border border-stone-200 bg-white px-3 py-1 text-xs font-medium text-stone-800">
                    {{ p.display_name }}{{ p.isSelf ? ' (Tú)' : '' }}
                    @if (!p.isSelf) {
                      <button
                        type="button"
                        (click)="removeGroupPerson(i)"
                        class="text-red-700 hover:underline cursor-pointer"
                      >
                        ×
                      </button>
                    }
                  </span>
                }
              </div>
            </div>
          }

          <div class="flex justify-end gap-2 pt-1">
            <button
              type="button"
              (click)="showForm.set(false)"
              class="min-h-10 rounded-xl border border-stone-300 bg-white px-4 text-xs font-semibold text-stone-700 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="button"
              (click)="onCreateTemplate()"
              [disabled]="saving()"
              class="min-h-10 rounded-xl bg-emerald-800 px-5 text-xs font-semibold text-white hover:bg-emerald-900 disabled:opacity-50 cursor-pointer"
            >
              {{ saving() ? 'Guardando…' : 'Guardar plantilla' }}
            </button>
          </div>
        </section>
      }

      <!-- Listado de plantillas -->
      @if (loading()) {
        <div class="h-32 animate-pulse rounded-2xl border border-stone-200 bg-white"></div>
      } @else if (templates().length === 0) {
        <div class="rounded-2xl border border-dashed border-stone-300 bg-white p-8 text-center">
          <p class="text-sm font-medium text-stone-800">Todavía no tienes plantillas recurrentes.</p>
          <p class="mt-1 text-xs text-stone-500">
            Crea una para gastos como cancha semanal, suscripciones compartidas o almuerzos frecuentes.
          </p>
        </div>
      } @else {
        <div class="space-y-3">
          @for (tpl of templates(); track tpl.id) {
            <article class="rounded-2xl border border-stone-200 bg-white p-4 shadow-xs sm:p-5 space-y-3">
              <div class="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div class="min-w-0">
                  <div class="flex flex-wrap items-center gap-2">
                    <h2 class="truncate text-base font-semibold text-stone-900">{{ tpl.title }}</h2>
                    <span class="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-900">
                      {{ frequencyLabel(tpl.frequency) }}
                    </span>
                    <span class="rounded-full bg-stone-100 px-2.5 py-0.5 text-[11px] font-medium text-stone-700">
                      {{ tpl.expense_type === 'group' ? 'Salida grupal' : 'Entre personas' }}
                    </span>
                    @if (!tpl.is_active) {
                      <span class="rounded-full bg-stone-200 px-2.5 py-0.5 text-[11px] font-medium text-stone-600">
                        Pausada
                      </span>
                    }
                  </div>

                  <p class="mt-1 text-xs text-stone-600">
                    @if (templateAmount(tpl); as amt) {
                      Monto base: <strong class="tabular-nums text-stone-900">{{ amt | money: tpl.currency }}</strong>
                    }
                    @if (tpl.next_due_date) {
                      · Próxima fecha: <strong class="text-stone-800">{{ tpl.next_due_date }}</strong>
                    }
                  </p>
                  @if (tpl.description) {
                    <p class="mt-0.5 text-xs text-stone-500">{{ tpl.description }}</p>
                  }
                </div>

                <div class="flex flex-wrap gap-2">
                  <button
                    type="button"
                    (click)="openDraft(tpl)"
                    class="min-h-10 rounded-xl bg-emerald-800 px-4 text-xs font-semibold text-white hover:bg-emerald-900 cursor-pointer"
                  >
                    Generar borrador
                  </button>
                  <button
                    type="button"
                    (click)="toggleActive(tpl)"
                    class="min-h-10 rounded-xl border border-stone-300 bg-white px-3 text-xs font-medium text-stone-700 hover:bg-stone-50 cursor-pointer"
                  >
                    {{ tpl.is_active ? 'Pausar' : 'Activar' }}
                  </button>
                  @if (deletingId() === tpl.id) {
                    <button
                      type="button"
                      (click)="onDeleteTemplate(tpl.id)"
                      class="min-h-10 rounded-xl bg-red-700 px-3 text-xs font-semibold text-white cursor-pointer"
                    >
                      Confirmar borrado
                    </button>
                  } @else {
                    <button
                      type="button"
                      (click)="deletingId.set(tpl.id)"
                      class="min-h-10 rounded-xl border border-red-200 bg-white px-3 text-xs font-semibold text-red-800 hover:bg-red-50 cursor-pointer"
                    >
                      Eliminar
                    </button>
                  }
                </div>
              </div>
            </article>
          }
        </div>
      }

      <div class="pt-1">
        <a routerLink="/expenses/new" class="text-xs font-semibold text-emerald-800 hover:underline">
          O registrar un gasto único ahora →
        </a>
      </div>
    </div>
  `,
})
export class RecurringPageComponent implements OnInit {
  private readonly authService = inject(AuthService);
  private readonly financeService = inject(FinanceService);
  private readonly router = inject(Router);

  protected readonly loading = signal(true);
  protected readonly templates = signal<RecurringTemplateItem[]>([]);
  protected readonly users = signal<UserDirectoryItem[]>([]);
  protected readonly guests = signal<GuestItem[]>([]);
  protected readonly showForm = signal(false);
  protected readonly saving = signal(false);
  protected readonly deletingId = signal<string | null>(null);
  protected readonly feedback = signal<string | null>(null);
  protected readonly error = signal<string | null>(null);

  protected readonly expenseType = signal<'individual' | 'group'>('individual');
  protected readonly title = signal('');
  protected readonly description = signal('');
  protected readonly frequency = signal<RecurringFrequency>('monthly');
  protected readonly amount = signal('');
  protected readonly nextDueDate = signal(this.todayIso());
  protected readonly counterpartyType = signal<'user' | 'guest'>('user');
  protected readonly counterpartyId = signal('');
  protected readonly payer = signal<'me' | 'counterparty'>('me');

  protected readonly groupSplitMode = signal<SplitMode>('equal');
  protected readonly groupPeople = signal<GroupPersonPick[]>([]);
  protected readonly selectedUserToAdd = signal('');

  protected readonly unlinkedGuests = computed(() =>
    this.guests().filter((g) => !g.linked_user_id),
  );

  protected readonly availableGroupUsers = computed(() => {
    const existing = new Set(
      this.groupPeople()
        .filter((p) => p.kind === 'user')
        .map((p) => p.id),
    );
    return this.users().filter((u) => !existing.has(u.id));
  });

  ngOnInit(): void {
    this.initGroupSelf();
    this.loadAll();
  }

  protected cleanDecimal(raw: string): string {
    return sanitizeDecimalInput(raw, 2);
  }

  protected frequencyLabel(freq: RecurringFrequency): string {
    switch (freq) {
      case 'weekly':
        return 'Semanal';
      case 'biweekly':
        return 'Quincenal';
      case 'monthly':
        return 'Mensual';
      case 'custom':
        return 'Personalizada';
    }
  }

  protected templateAmount(tpl: RecurringTemplateItem): string | null {
    return tpl.expense_type === 'individual'
      ? (tpl.template_data.amount ?? null)
      : (tpl.template_data.total_bill ?? null);
  }

  protected setExpenseType(next: 'individual' | 'group'): void {
    this.expenseType.set(next);
    this.error.set(null);
    if (next === 'group' && this.groupPeople().length === 0) {
      this.initGroupSelf();
    }
  }

  protected onCounterpartyTypeChange(next: 'user' | 'guest'): void {
    this.counterpartyType.set(next);
    this.counterpartyId.set('');
  }

  protected addGroupUser(): void {
    const id = this.selectedUserToAdd();
    const found = this.users().find((u) => u.id === id);
    if (!found) {
      return;
    }
    this.groupPeople.update((list) => [
      ...list,
      { kind: 'user', id: found.id, display_name: found.display_name, isSelf: false },
    ]);
    this.selectedUserToAdd.set('');
  }

  protected removeGroupPerson(index: number): void {
    this.groupPeople.update((list) => list.filter((_, i) => i !== index));
  }

  protected onCreateTemplate(): void {
    this.error.set(null);
    this.feedback.set(null);

    const cleanTitle = this.title().trim();
    const numAmt = Number.parseFloat(this.amount());
    if (!cleanTitle) {
      this.error.set('Ingresa el concepto de la plantilla.');
      return;
    }
    if (Number.isNaN(numAmt) || numAmt <= 0) {
      this.error.set('Ingresa un monto mayor que cero.');
      return;
    }

    const type = this.expenseType();
    if (type === 'individual' && !this.counterpartyId()) {
      this.error.set('Selecciona la persona para la plantilla individual.');
      return;
    }
    if (type === 'group' && this.groupPeople().length < 2) {
      this.error.set('Agrega al menos un participante adicional para la plantilla grupal.');
      return;
    }

    const me = this.authService.user();
    const template_data =
      type === 'individual'
        ? {
            amount: numAmt.toFixed(2),
            counterparty_type: this.counterpartyType(),
            counterparty_id: this.counterpartyId(),
            payer: this.payer(),
          }
        : {
            total_bill: numAmt.toFixed(2),
            payment_mode: 'single' as const,
            single_payer_kind: 'user' as const,
            single_payer_id: me?.id ?? null,
            split_mode: this.groupSplitMode(),
            participants: this.groupPeople().map((p) => ({
              kind: p.kind,
              id: p.id,
              paid_amount: p.isSelf ? numAmt.toFixed(2) : '0.00',
              share_amount: null,
              share_percentage: null,
            })),
          };

    this.saving.set(true);
    this.financeService
      .createRecurringTemplate({
        title: cleanTitle,
        description: this.description().trim() || null,
        expense_type: type,
        currency: 'USD',
        frequency: this.frequency(),
        next_due_date: this.nextDueDate() || null,
        template_data,
      })
      .subscribe({
        next: () => {
          this.saving.set(false);
          this.showForm.set(false);
          this.title.set('');
          this.description.set('');
          this.amount.set('');
          this.counterpartyId.set('');
          this.initGroupSelf();
          this.feedback.set('Plantilla recurrente guardada.');
          this.loadTemplates();
        },
        error: (err: unknown) => {
          this.saving.set(false);
          this.error.set(this.extractError(err, 'No se pudo guardar la plantilla.'));
        },
      });
  }

  protected openDraft(tpl: RecurringTemplateItem): void {
    void this.router.navigate(['/expenses/new'], {
      queryParams: { template: tpl.id },
    });
  }

  protected toggleActive(tpl: RecurringTemplateItem): void {
    this.financeService
      .updateRecurringTemplate(tpl.id, { is_active: !tpl.is_active })
      .subscribe({
        next: () => this.loadTemplates(),
        error: (err: unknown) =>
          this.error.set(this.extractError(err, 'No se pudo actualizar la plantilla.')),
      });
  }

  protected onDeleteTemplate(templateId: string): void {
    this.financeService.deleteRecurringTemplate(templateId).subscribe({
      next: () => {
        this.deletingId.set(null);
        this.feedback.set('Plantilla eliminada.');
        this.loadTemplates();
      },
      error: (err: unknown) => {
        this.deletingId.set(null);
        this.error.set(this.extractError(err, 'No se pudo eliminar la plantilla.'));
      },
    });
  }

  private initGroupSelf(): void {
    const me = this.authService.user();
    if (!me) {
      return;
    }
    this.groupPeople.set([
      { kind: 'user', id: me.id, display_name: me.display_name, isSelf: true },
    ]);
  }

  private loadAll(): void {
    this.loadTemplates();
    this.financeService.getUserDirectory().subscribe({
      next: (res) => this.users.set(res.items),
      error: () => {},
    });
    this.financeService.getGuests().subscribe({
      next: (res) => this.guests.set(res.items),
      error: () => {},
    });
  }

  private loadTemplates(): void {
    this.loading.set(true);
    this.financeService.getRecurringTemplates().subscribe({
      next: (res) => {
        this.templates.set(res.items);
        this.loading.set(false);
      },
      error: () => {
        this.error.set('No se pudieron cargar tus plantillas recurrentes.');
        this.loading.set(false);
      },
    });
  }

  private todayIso(): string {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  }

  private extractError(err: unknown, fallback: string): string {
    if (err instanceof HttpErrorResponse && typeof err.error?.detail === 'string') {
      return err.error.detail;
    }
    return fallback;
  }
}
