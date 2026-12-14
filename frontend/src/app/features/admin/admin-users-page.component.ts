import { HttpErrorResponse } from '@angular/common/http';
import { Component, OnInit, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';

import { GuestItem } from '../../core/models/finance.model';
import { UserProfile, UserRole } from '../../core/models/user.model';
import { AuthService } from '../../core/services/auth.service';
import { FinanceService } from '../../core/services/finance.service';
import { AdminUsersService } from './admin-users.service';

const USERNAME_PATTERN = /^[a-zA-Z0-9._-]+$/;

@Component({
  selector: 'app-admin-users-page',
  imports: [ReactiveFormsModule],
  template: `
    <div class="space-y-6">
      <header class="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p class="text-xs font-semibold uppercase tracking-wider text-emerald-700">Administración</p>
          <h1 class="mt-1 text-2xl font-bold tracking-tight text-stone-900">Usuarios e invitados</h1>
          <p class="mt-0.5 text-sm text-stone-600">
            Gestiona cuentas privadas y vincula invitados existentes cuando reciban su cuenta.
          </p>
        </div>

        @if (activeTab() === 'users') {
          <button
            type="button"
            (click)="toggleCreateForm()"
            class="inline-flex min-h-11 items-center justify-center rounded-xl bg-emerald-800 px-4 text-sm font-semibold text-white transition hover:bg-emerald-900 cursor-pointer"
          >
            {{ showCreateForm() ? 'Cerrar formulario' : 'Nuevo usuario' }}
          </button>
        }
      </header>

      <!-- Tabs -->
      <div class="inline-flex gap-1 rounded-xl border border-stone-200 bg-white p-1">
        <button
          type="button"
          (click)="switchTab('users')"
          [class.bg-emerald-800]="activeTab() === 'users'"
          [class.text-white]="activeTab() === 'users'"
          class="min-h-9 rounded-lg px-4 text-xs font-semibold text-stone-700 transition cursor-pointer"
        >
          Cuentas
        </button>
        <button
          type="button"
          (click)="switchTab('guests')"
          [class.bg-emerald-800]="activeTab() === 'guests'"
          [class.text-white]="activeTab() === 'guests'"
          class="min-h-9 rounded-lg px-4 text-xs font-semibold text-stone-700 transition cursor-pointer"
        >
          Invitados ({{ guests().length }})
        </button>
      </div>

      @if (feedback(); as message) {
        <div
          role="status"
          class="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900"
        >
          {{ message }}
        </div>
      }

      @if (error(); as err) {
        <div
          role="alert"
          class="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
        >
          {{ err }}
        </div>
      }

      @if (activeTab() === 'users') {
        @if (showCreateForm()) {
          <section class="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs sm:p-6">
            <h2 class="text-base font-semibold text-stone-900">Crear cuenta</h2>

            <form
              [formGroup]="createForm"
              (ngSubmit)="onCreateUser()"
              class="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2"
              novalidate
            >
              <div>
                <label for="display_name" class="block text-sm font-medium text-stone-700">Nombre visible</label>
                <input
                  id="display_name"
                  type="text"
                  formControlName="display_name"
                  placeholder="Ej. David Pérez"
                  class="mt-1.5 block min-h-11 w-full rounded-xl border border-stone-300 px-3.5 text-sm focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
                />
              </div>

              <div>
                <label for="username" class="block text-sm font-medium text-stone-700">Usuario</label>
                <input
                  id="username"
                  type="text"
                  formControlName="username"
                  autocapitalize="none"
                  placeholder="david.perez"
                  class="mt-1.5 block min-h-11 w-full rounded-xl border border-stone-300 px-3.5 text-sm focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
                />
              </div>

              <div>
                <label for="email" class="block text-sm font-medium text-stone-700">Correo electrónico</label>
                <input
                  id="email"
                  type="email"
                  formControlName="email"
                  autocapitalize="none"
                  placeholder="david@correo.com"
                  class="mt-1.5 block min-h-11 w-full rounded-xl border border-stone-300 px-3.5 text-sm focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
                />
              </div>

              <div>
                <label for="password" class="block text-sm font-medium text-stone-700">
                  Contraseña temporal (mín. 8)
                </label>
                <input
                  id="password"
                  type="password"
                  formControlName="password"
                  class="mt-1.5 block min-h-11 w-full rounded-xl border border-stone-300 px-3.5 text-sm focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
                />
              </div>

              <div>
                <label for="role" class="block text-sm font-medium text-stone-700">Rol</label>
                <select
                  id="role"
                  formControlName="role"
                  class="mt-1.5 block min-h-11 w-full rounded-xl border border-stone-300 bg-white px-3.5 text-sm focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
                >
                  <option value="member">Miembro</option>
                  <option value="admin">Administrador</option>
                </select>
              </div>

              <div class="flex items-end">
                <button
                  type="submit"
                  [disabled]="creating()"
                  class="inline-flex min-h-11 w-full items-center justify-center rounded-xl bg-emerald-800 px-4 text-sm font-semibold text-white transition hover:bg-emerald-900 disabled:opacity-50 sm:w-auto cursor-pointer"
                >
                  {{ creating() ? 'Creando…' : 'Guardar usuario' }}
                </button>
              </div>
            </form>
          </section>
        }

        <!-- Filtros de cuentas -->
        <section class="flex flex-col gap-3 sm:flex-row sm:items-center">
          <input
            type="search"
            [value]="searchTerm()"
            (input)="onSearchInput($event)"
            placeholder="Buscar por nombre, usuario o correo…"
            aria-label="Buscar usuarios"
            class="block min-h-11 flex-1 rounded-xl border border-stone-300 bg-white px-3.5 text-sm text-stone-900 placeholder:text-stone-400 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
          />

          <div class="flex gap-1.5 rounded-xl border border-stone-200 bg-white p-1">
            <button
              type="button"
              (click)="setStatusFilter('all')"
              [class.bg-emerald-800]="statusFilter() === 'all'"
              [class.text-white]="statusFilter() === 'all'"
              class="min-h-9 rounded-lg px-3 text-xs font-medium text-stone-700 transition cursor-pointer"
            >
              Todos
            </button>
            <button
              type="button"
              (click)="setStatusFilter('active')"
              [class.bg-emerald-800]="statusFilter() === 'active'"
              [class.text-white]="statusFilter() === 'active'"
              class="min-h-9 rounded-lg px-3 text-xs font-medium text-stone-700 transition cursor-pointer"
            >
              Activos
            </button>
            <button
              type="button"
              (click)="setStatusFilter('inactive')"
              [class.bg-emerald-800]="statusFilter() === 'inactive'"
              [class.text-white]="statusFilter() === 'inactive'"
              class="min-h-9 rounded-lg px-3 text-xs font-medium text-stone-700 transition cursor-pointer"
            >
              Inactivos
            </button>
          </div>
        </section>

        @if (loading()) {
          <div class="rounded-2xl border border-stone-200 bg-white p-6 text-center text-sm text-stone-500">
            Cargando usuarios…
          </div>
        } @else if (users().length === 0) {
          <div class="rounded-2xl border border-stone-200 bg-white p-6 text-center text-sm text-stone-500">
            No se encontraron usuarios con ese criterio.
          </div>
        } @else {
          <div class="space-y-3">
            @for (user of users(); track user.id) {
              <article class="rounded-2xl border border-stone-200 bg-white p-4 shadow-xs sm:p-5">
                <div class="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                  <div class="min-w-0">
                    <div class="flex flex-wrap items-center gap-2">
                      <h3 class="truncate text-base font-semibold text-stone-900">{{ user.display_name }}</h3>
                      <span
                        class="inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold"
                        [class.bg-emerald-100]="user.role === 'admin'"
                        [class.text-emerald-900]="user.role === 'admin'"
                        [class.bg-stone-100]="user.role !== 'admin'"
                        [class.text-stone-700]="user.role !== 'admin'"
                      >
                        {{ user.role === 'admin' ? 'Admin' : 'Miembro' }}
                      </span>
                      <span
                        class="inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold"
                        [class.bg-emerald-50]="user.is_active"
                        [class.text-emerald-800]="user.is_active"
                        [class.bg-red-50]="!user.is_active"
                        [class.text-red-800]="!user.is_active"
                      >
                        {{ user.is_active ? 'Activo' : 'Inactivo' }}
                      </span>
                    </div>
                    <p class="mt-1 truncate text-sm text-stone-600">&#64;{{ user.username }} · {{ user.email }}</p>
                  </div>

                  <div class="flex flex-wrap gap-2">
                    <button
                      type="button"
                      (click)="openEditUser(user)"
                      class="min-h-10 rounded-xl border border-stone-300 bg-white px-3 text-xs font-semibold text-stone-700 transition hover:bg-stone-50 cursor-pointer"
                    >
                      {{ editTargetId() === user.id ? 'Cerrar edición' : 'Editar' }}
                    </button>

                    @if (user.id !== authService.user()?.id) {
                      @if (confirmDeactivateId() === user.id) {
                        <button
                          type="button"
                          (click)="toggleActive(user)"
                          class="min-h-10 rounded-xl bg-amber-700 px-3 text-xs font-semibold text-white transition hover:bg-amber-800 cursor-pointer"
                        >
                          Confirmar desactivación
                        </button>
                        <button
                          type="button"
                          (click)="confirmDeactivateId.set(null)"
                          class="min-h-10 rounded-xl border border-stone-300 px-3 text-xs font-medium text-stone-700 cursor-pointer"
                        >
                          Cancelar
                        </button>
                      } @else {
                        <button
                          type="button"
                          (click)="user.is_active ? requestDeactivate(user.id) : toggleActive(user)"
                          class="min-h-10 rounded-xl border px-3 text-xs font-semibold transition cursor-pointer"
                          [class.border-amber-300]="user.is_active"
                          [class.text-amber-800]="user.is_active"
                          [class.hover:bg-amber-50]="user.is_active"
                          [class.border-emerald-200]="!user.is_active"
                          [class.text-emerald-800]="!user.is_active"
                          [class.hover:bg-emerald-50]="!user.is_active"
                        >
                          {{ user.is_active ? 'Desactivar' : 'Reactivar' }}
                        </button>
                      }

                      @if (confirmDeleteId() === user.id) {
                        <button
                          type="button"
                          (click)="onConfirmDelete(user)"
                          [disabled]="deleting()"
                          class="min-h-10 rounded-xl bg-red-700 px-3 text-xs font-semibold text-white transition hover:bg-red-800 disabled:opacity-50 cursor-pointer"
                        >
                          {{ deleting() ? 'Eliminando…' : 'Confirmar eliminación' }}
                        </button>
                        <button
                          type="button"
                          (click)="confirmDeleteId.set(null)"
                          class="min-h-10 rounded-xl border border-stone-300 px-3 text-xs font-medium text-stone-700 cursor-pointer"
                        >
                          Cancelar
                        </button>
                      } @else {
                        <button
                          type="button"
                          (click)="requestDelete(user.id)"
                          class="min-h-10 rounded-xl border border-red-200 px-3 text-xs font-semibold text-red-800 transition hover:bg-red-50 cursor-pointer"
                        >
                          Eliminar
                        </button>
                      }
                    }

                    <button
                      type="button"
                      (click)="openResetPassword(user.id)"
                      class="min-h-10 rounded-xl border border-stone-300 bg-white px-3 text-xs font-semibold text-stone-700 transition hover:bg-stone-50 cursor-pointer"
                    >
                      Restablecer clave
                    </button>
                  </div>
                </div>

                @if (editTargetId() === user.id) {
                  <form
                    [formGroup]="editForm"
                    (ngSubmit)="onConfirmEdit(user)"
                    class="mt-4 space-y-3 border-t border-stone-100 pt-4"
                    novalidate
                  >
                    <div class="grid grid-cols-1 gap-3 sm:grid-cols-3">
                      <div>
                        <label class="block text-xs font-medium text-stone-600">Nombre visible</label>
                        <input
                          type="text"
                          formControlName="display_name"
                          class="mt-1 block min-h-10 w-full rounded-xl border border-stone-300 px-3 text-sm focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
                        />
                      </div>

                      <div>
                        <label class="block text-xs font-medium text-stone-600">Usuario (&#64;usuario)</label>
                        <div class="mt-1 flex items-center rounded-xl border border-stone-300 bg-white focus-within:border-emerald-700 focus-within:ring-2 focus-within:ring-emerald-700/20">
                          <span class="select-none pl-3 text-sm text-stone-400">&#64;</span>
                          <input
                            type="text"
                            formControlName="username"
                            autocapitalize="none"
                            spellcheck="false"
                            class="block min-h-10 w-full rounded-r-xl border-0 bg-transparent px-1.5 text-sm focus:outline-none"
                          />
                        </div>
                      </div>

                      <div>
                        <label class="block text-xs font-medium text-stone-600">Rol</label>
                        <select
                          formControlName="role"
                          class="mt-1 block min-h-10 w-full rounded-xl border border-stone-300 bg-white px-3 text-sm focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20 disabled:cursor-not-allowed disabled:bg-stone-50 disabled:text-stone-500"
                        >
                          <option value="member">Miembro</option>
                          <option value="admin">Administrador</option>
                        </select>
                      </div>
                    </div>

                    <div class="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                      <p class="text-xs text-stone-500">
                        Correo fijo: <span class="font-medium">{{ user.email }}</span> (no modificable).
                      </p>
                      <div class="flex gap-2">
                        <button
                          type="submit"
                          [disabled]="savingEdit()"
                          class="min-h-10 rounded-xl bg-emerald-800 px-4 text-xs font-semibold text-white hover:bg-emerald-900 disabled:opacity-50 cursor-pointer"
                        >
                          {{ savingEdit() ? 'Guardando…' : 'Guardar cambios' }}
                        </button>
                        <button
                          type="button"
                          (click)="editTargetId.set(null)"
                          class="min-h-10 rounded-xl border border-stone-300 px-3 text-xs font-medium text-stone-700 cursor-pointer"
                        >
                          Cancelar
                        </button>
                      </div>
                    </div>
                  </form>
                }

                @if (resetTargetId() === user.id) {
                  <form
                    [formGroup]="resetForm"
                    (ngSubmit)="onConfirmReset(user)"
                    class="mt-4 flex flex-col gap-2 border-t border-stone-100 pt-4 sm:flex-row sm:items-center"
                  >
                    <input
                      type="password"
                      formControlName="new_password"
                      placeholder="Nueva contraseña temporal (mín. 8 caracteres)"
                      class="min-h-10 flex-1 rounded-xl border border-stone-300 px-3 text-sm focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
                    />
                    <div class="flex gap-2">
                      <button
                        type="submit"
                        [disabled]="resetting()"
                        class="min-h-10 rounded-xl bg-emerald-800 px-4 text-xs font-semibold text-white hover:bg-emerald-900 disabled:opacity-50 cursor-pointer"
                      >
                        {{ resetting() ? 'Aplicando…' : 'Confirmar' }}
                      </button>
                      <button
                        type="button"
                        (click)="resetTargetId.set(null)"
                        class="min-h-10 rounded-xl border border-stone-300 px-3 text-xs font-medium text-stone-700 cursor-pointer"
                      >
                        Cancelar
                      </button>
                    </div>
                  </form>
                }
              </article>
            }
          </div>
        }
      } @else {
        <!-- Tab de Invitados y vinculación manual -->
        @if (loadingGuests()) {
          <div class="rounded-2xl border border-stone-200 bg-white p-6 text-center text-sm text-stone-500">
            Cargando invitados…
          </div>
        } @else if (guests().length === 0) {
          <div class="rounded-2xl border border-stone-200 bg-white p-6 text-center text-sm text-stone-500">
            Aún no se han registrado participantes invitados.
          </div>
        } @else {
          <div class="space-y-3">
            @for (guest of guests(); track guest.id) {
              <article class="rounded-2xl border border-stone-200 bg-white p-4 shadow-xs sm:p-5">
                <div class="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <div class="flex flex-wrap items-center gap-2">
                      <h3 class="text-base font-semibold text-stone-900">{{ guest.display_name }}</h3>
                      @if (guest.linked_user_id) {
                        <span class="inline-flex rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-900">
                          Vinculado
                        </span>
                      } @else {
                        <span class="inline-flex rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-900">
                          Sin cuenta
                        </span>
                      }
                    </div>
                    @if (guest.linked_user_display_name) {
                      <p class="mt-1 text-sm text-stone-600">
                        Cuenta asociada: <strong>{{ guest.linked_user_display_name }}</strong>
                        (&#64;{{ guest.linked_user_username }})
                      </p>
                    } @else {
                      <p class="mt-1 text-xs text-stone-500">
                        Al vincularlo manualmente con un usuario activo, todo su historial y deudas previas pasarán a esa cuenta.
                      </p>
                    }
                  </div>

                  @if (!guest.linked_user_id) {
                    <button
                      type="button"
                      (click)="openLinkGuest(guest.id)"
                      class="min-h-10 rounded-xl border border-emerald-700 bg-white px-3.5 text-xs font-semibold text-emerald-800 transition hover:bg-emerald-50 cursor-pointer"
                    >
                      Vincular a cuenta
                    </button>
                  }
                </div>

                @if (linkingGuestId() === guest.id) {
                  <div class="mt-4 flex flex-col gap-2 border-t border-stone-100 pt-4 sm:flex-row sm:items-center">
                    <select
                      [value]="selectedLinkUserId()"
                      (change)="onSelectLinkUser($event)"
                      aria-label="Seleccionar cuenta a vincular"
                      class="min-h-10 flex-1 rounded-xl border border-stone-300 bg-white px-3 text-sm"
                    >
                      <option value="">Selecciona una cuenta activa…</option>
                      @for (u of activeUsersForLinking(); track u.id) {
                        <option [value]="u.id">{{ u.display_name }} (&#64;{{ u.username }})</option>
                      }
                    </select>
                    <div class="flex gap-2">
                      <button
                        type="button"
                        (click)="onConfirmLinkGuest(guest)"
                        [disabled]="linking() || !selectedLinkUserId()"
                        class="min-h-10 rounded-xl bg-emerald-800 px-4 text-xs font-semibold text-white hover:bg-emerald-900 disabled:opacity-50 cursor-pointer"
                      >
                        {{ linking() ? 'Vinculando…' : 'Confirmar vinculación' }}
                      </button>
                      <button
                        type="button"
                        (click)="linkingGuestId.set(null)"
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
        }
      }
    </div>
  `,
})
export class AdminUsersPageComponent implements OnInit {
  protected readonly authService = inject(AuthService);
  private readonly adminUsersService = inject(AdminUsersService);
  private readonly financeService = inject(FinanceService);
  private readonly fb = inject(FormBuilder);

  protected readonly activeTab = signal<'users' | 'guests'>('users');
  protected readonly users = signal<UserProfile[]>([]);
  protected readonly allActiveUsers = signal<UserProfile[]>([]);
  protected readonly guests = signal<GuestItem[]>([]);
  protected readonly loading = signal(true);
  protected readonly loadingGuests = signal(true);
  protected readonly creating = signal(false);
  protected readonly savingEdit = signal(false);
  protected readonly deleting = signal(false);
  protected readonly resetting = signal(false);
  protected readonly linking = signal(false);
  protected readonly showCreateForm = signal(false);
  protected readonly searchTerm = signal('');
  protected readonly statusFilter = signal<'all' | 'active' | 'inactive'>('all');
  protected readonly editTargetId = signal<string | null>(null);
  protected readonly confirmDeactivateId = signal<string | null>(null);
  protected readonly confirmDeleteId = signal<string | null>(null);
  protected readonly resetTargetId = signal<string | null>(null);
  protected readonly linkingGuestId = signal<string | null>(null);
  protected readonly selectedLinkUserId = signal('');
  protected readonly feedback = signal<string | null>(null);
  protected readonly error = signal<string | null>(null);

  protected readonly createForm = this.fb.nonNullable.group({
    display_name: ['', [Validators.required, Validators.maxLength(120)]],
    username: [
      '',
      [
        Validators.required,
        Validators.minLength(3),
        Validators.maxLength(32),
        Validators.pattern(USERNAME_PATTERN),
      ],
    ],
    email: ['', [Validators.required, Validators.email]],
    password: ['', [Validators.required, Validators.minLength(8), Validators.maxLength(128)]],
    role: ['member' as UserRole, [Validators.required]],
  });

  protected readonly editForm = this.fb.nonNullable.group({
    display_name: ['', [Validators.required, Validators.maxLength(120)]],
    username: [
      '',
      [
        Validators.required,
        Validators.minLength(3),
        Validators.maxLength(32),
        Validators.pattern(USERNAME_PATTERN),
      ],
    ],
    role: ['member' as UserRole, [Validators.required]],
  });

  protected readonly resetForm = this.fb.nonNullable.group({
    new_password: ['', [Validators.required, Validators.minLength(8), Validators.maxLength(128)]],
  });

  ngOnInit(): void {
    this.loadUsers();
    this.loadActiveUsersForLinking();
    this.loadGuests();
  }

  protected switchTab(tab: 'users' | 'guests'): void {
    this.activeTab.set(tab);
    this.error.set(null);
    this.feedback.set(null);
    if (tab === 'guests') {
      this.loadGuests();
      this.loadActiveUsersForLinking();
    }
  }

  protected activeUsersForLinking(): UserProfile[] {
    const linkedIds = new Set(
      this.guests()
        .map((g) => g.linked_user_id)
        .filter((id): id is string => Boolean(id)),
    );
    return this.allActiveUsers().filter((u) => !linkedIds.has(u.id));
  }

  protected toggleCreateForm(): void {
    this.showCreateForm.update((v) => !v);
    this.error.set(null);
  }

  protected onSearchInput(event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    this.searchTerm.set(value);
    this.loadUsers();
  }

  protected setStatusFilter(filter: 'all' | 'active' | 'inactive'): void {
    this.statusFilter.set(filter);
    this.loadUsers();
  }

  protected loadUsers(): void {
    this.loading.set(true);
    const filter = this.statusFilter();
    const isActive = filter === 'all' ? null : filter === 'active';

    this.adminUsersService.listUsers({ is_active: isActive, search: this.searchTerm() }).subscribe({
      next: (res) => {
        this.users.set(res.items);
        this.loading.set(false);
      },
      error: (err: unknown) => {
        this.loading.set(false);
        this.error.set(this.extractError(err, 'No se pudo cargar el listado de usuarios.'));
      },
    });
  }

  protected loadActiveUsersForLinking(): void {
    this.adminUsersService.listUsers({ is_active: true }).subscribe({
      next: (res) => this.allActiveUsers.set(res.items),
      error: () => {},
    });
  }

  protected loadGuests(): void {
    this.loadingGuests.set(true);
    this.financeService.getGuests().subscribe({
      next: (res) => {
        this.guests.set(res.items);
        this.loadingGuests.set(false);
      },
      error: (err: unknown) => {
        this.loadingGuests.set(false);
        this.error.set(this.extractError(err, 'No se pudo cargar el listado de invitados.'));
      },
    });
  }

  protected onCreateUser(): void {
    this.error.set(null);
    this.feedback.set(null);

    if (this.createForm.invalid) {
      this.createForm.markAllAsTouched();
      this.error.set('Revisa los campos del formulario (usuario mín. 3 caracteres, clave mín. 8).');
      return;
    }

    this.creating.set(true);
    this.adminUsersService.createUser(this.createForm.getRawValue()).subscribe({
      next: (created) => {
        this.creating.set(false);
        this.feedback.set(`Usuario @${created.username} creado correctamente.`);
        this.createForm.reset({ display_name: '', username: '', email: '', password: '', role: 'member' });
        this.showCreateForm.set(false);
        this.loadUsers();
        this.loadActiveUsersForLinking();
      },
      error: (err: unknown) => {
        this.creating.set(false);
        this.error.set(this.extractError(err, 'No se pudo crear el usuario.'));
      },
    });
  }

  protected toggleActive(user: UserProfile): void {
    this.error.set(null);
    this.feedback.set(null);
    const nextState = !user.is_active;

    this.adminUsersService.updateUser(user.id, { is_active: nextState }).subscribe({
      next: (updated) => {
        this.confirmDeactivateId.set(null);
        this.feedback.set(
          updated.is_active
            ? `Cuenta @${updated.username} reactivada.`
            : `Cuenta @${updated.username} desactivada y sesiones revocadas.`,
        );
        this.loadUsers();
        this.loadActiveUsersForLinking();
      },
      error: (err: unknown) => {
        this.confirmDeactivateId.set(null);
        this.error.set(this.extractError(err, 'No se pudo actualizar el estado del usuario.'));
      },
    });
  }

  protected requestDeactivate(userId: string): void {
    this.confirmDeleteId.set(null);
    this.confirmDeactivateId.set(userId);
    this.error.set(null);
  }

  protected requestDelete(userId: string): void {
    this.confirmDeactivateId.set(null);
    this.confirmDeleteId.set(userId);
    this.error.set(null);
  }

  protected openEditUser(user: UserProfile): void {
    if (this.editTargetId() === user.id) {
      this.editTargetId.set(null);
      return;
    }
    this.editTargetId.set(user.id);
    this.resetTargetId.set(null);
    this.confirmDeactivateId.set(null);
    this.confirmDeleteId.set(null);
    this.error.set(null);
    this.editForm.reset({
      display_name: user.display_name,
      username: user.username,
      role: user.role,
    });
    if (user.id === this.authService.user()?.id) {
      this.editForm.controls.role.disable({ emitEvent: false });
    } else {
      this.editForm.controls.role.enable({ emitEvent: false });
    }
  }

  protected onConfirmEdit(user: UserProfile): void {
    this.error.set(null);
    this.feedback.set(null);

    const raw = this.editForm.getRawValue();
    const cleanedDisplayName = raw.display_name.trim();
    const cleanedUsername = raw.username.trim().replace(/^@+/, '').toLowerCase();

    this.editForm.patchValue(
      {
        display_name: cleanedDisplayName,
        username: cleanedUsername,
      },
      { emitEvent: false },
    );

    if (this.editForm.invalid) {
      this.editForm.markAllAsTouched();
      this.error.set(
        'Revisa el nombre visible y el usuario (3 a 32 caracteres: a-z, 0-9, ., _, -).',
      );
      return;
    }

    const isSelf = user.id === this.authService.user()?.id;
    const payload = isSelf
      ? { display_name: cleanedDisplayName, username: cleanedUsername }
      : { display_name: cleanedDisplayName, username: cleanedUsername, role: raw.role };

    this.savingEdit.set(true);
    this.adminUsersService.updateUser(user.id, payload).subscribe({
      next: (updated) => {
        this.savingEdit.set(false);
        this.editTargetId.set(null);
        this.authService.syncUser(updated);
        this.feedback.set(`Cuenta @${updated.username} actualizada correctamente.`);
        this.loadUsers();
        this.loadActiveUsersForLinking();
      },
      error: (err: unknown) => {
        this.savingEdit.set(false);
        this.error.set(this.extractError(err, 'No se pudo actualizar la cuenta.'));
      },
    });
  }

  protected onConfirmDelete(user: UserProfile): void {
    this.error.set(null);
    this.feedback.set(null);
    this.deleting.set(true);

    this.adminUsersService.deleteUser(user.id).subscribe({
      next: () => {
        this.deleting.set(false);
        this.confirmDeleteId.set(null);
        if (this.editTargetId() === user.id) {
          this.editTargetId.set(null);
        }
        if (this.resetTargetId() === user.id) {
          this.resetTargetId.set(null);
        }
        this.feedback.set(`Cuenta @${user.username} eliminada permanentemente.`);
        this.loadUsers();
        this.loadActiveUsersForLinking();
      },
      error: (err: unknown) => {
        this.deleting.set(false);
        this.confirmDeleteId.set(null);
        this.error.set(this.extractError(err, 'No se pudo eliminar la cuenta.'));
      },
    });
  }

  protected openResetPassword(userId: string): void {
    this.resetTargetId.set(this.resetTargetId() === userId ? null : userId);
    this.editTargetId.set(null);
    this.resetForm.reset();
    this.error.set(null);
  }

  protected onConfirmReset(user: UserProfile): void {
    this.error.set(null);
    this.feedback.set(null);

    if (this.resetForm.invalid) {
      this.resetForm.markAllAsTouched();
      this.error.set('La nueva contraseña debe tener al menos 8 caracteres.');
      return;
    }

    this.resetting.set(true);
    this.adminUsersService.resetPassword(user.id, this.resetForm.getRawValue()).subscribe({
      next: () => {
        this.resetting.set(false);
        this.resetTargetId.set(null);
        this.resetForm.reset();
        this.feedback.set(`Contraseña de @${user.username} restablecida y sesiones anteriores revocadas.`);
      },
      error: (err: unknown) => {
        this.resetting.set(false);
        this.error.set(this.extractError(err, 'No se pudo restablecer la contraseña.'));
      },
    });
  }

  protected openLinkGuest(guestId: string): void {
    this.linkingGuestId.set(this.linkingGuestId() === guestId ? null : guestId);
    this.selectedLinkUserId.set('');
    this.error.set(null);
  }

  protected onSelectLinkUser(event: Event): void {
    this.selectedLinkUserId.set((event.target as HTMLSelectElement).value);
  }

  protected onConfirmLinkGuest(guest: GuestItem): void {
    const userId = this.selectedLinkUserId();
    if (!userId) {
      return;
    }

    this.linking.set(true);
    this.error.set(null);
    this.feedback.set(null);

    this.financeService.linkGuest(guest.id, userId).subscribe({
      next: (linked) => {
        this.linking.set(false);
        this.linkingGuestId.set(null);
        this.selectedLinkUserId.set('');
        this.feedback.set(
          `Invitado "${linked.display_name}" vinculado correctamente a @${linked.linked_user_username}.`,
        );
        this.loadGuests();
      },
      error: (err: unknown) => {
        this.linking.set(false);
        this.error.set(this.extractError(err, 'No se pudo vincular al invitado.'));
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
