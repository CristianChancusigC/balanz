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
  host: {
    '(document:keydown.escape)': 'onEscapeKey()',
  },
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
                <div class="flex items-start justify-between gap-3">
                  <div class="min-w-0 flex-1">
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

                  <div class="relative shrink-0">
                    <button
                      type="button"
                      (click)="toggleUserMenu(user.id)"
                      [attr.aria-label]="'Acciones para ' + user.display_name"
                      aria-haspopup="menu"
                      [attr.aria-expanded]="openMenuUserId() === user.id"
                      class="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-stone-200 bg-white text-stone-600 transition hover:bg-stone-50 hover:text-stone-900 cursor-pointer"
                      [class.border-emerald-700]="openMenuUserId() === user.id"
                      [class.bg-stone-50]="openMenuUserId() === user.id"
                      [class.text-stone-900]="openMenuUserId() === user.id"
                    >
                      <svg class="h-5 w-5" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                        <circle cx="12" cy="5" r="1.75" />
                        <circle cx="12" cy="12" r="1.75" />
                        <circle cx="12" cy="19" r="1.75" />
                      </svg>
                    </button>

                    @if (openMenuUserId() === user.id) {
                      <div
                        class="fixed inset-0 z-20"
                        (click)="closeUserMenu()"
                        aria-hidden="true"
                      ></div>

                      <div
                        role="menu"
                        [attr.aria-label]="'Opciones de ' + user.display_name"
                        class="absolute right-0 top-12 z-30 w-56 rounded-2xl border border-stone-200 bg-white p-1.5 shadow-xl"
                      >
                        <button
                          type="button"
                          role="menuitem"
                          (click)="openEditUser(user)"
                          class="flex min-h-10 w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-semibold text-stone-700 transition hover:bg-stone-100 cursor-pointer"
                        >
                          <svg class="h-4 w-4 shrink-0 text-stone-500" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                            <path stroke-linecap="round" stroke-linejoin="round" d="M16.862 3.487a2.25 2.25 0 0 1 3.182 3.182L7.5 19.213l-4.25 1.063 1.063-4.25L16.862 3.487Z" />
                          </svg>
                          {{ editTargetId() === user.id ? 'Cerrar edición' : 'Editar cuenta' }}
                        </button>

                        <button
                          type="button"
                          role="menuitem"
                          (click)="openResetPassword(user.id)"
                          class="flex min-h-10 w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-semibold text-stone-700 transition hover:bg-stone-100 cursor-pointer"
                        >
                          <svg class="h-4 w-4 shrink-0 text-stone-500" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                            <circle cx="7.5" cy="15.5" r="4.5" />
                            <path stroke-linecap="round" stroke-linejoin="round" d="m10.8 12.2 8.7-8.7M16.5 6.5l2.5 2.5M14 9l2 2" />
                          </svg>
                          Restablecer clave
                        </button>

                        @if (user.id !== authService.user()?.id) {
                          <div class="my-1 border-t border-stone-100"></div>

                          @if (user.is_active) {
                            <button
                              type="button"
                              role="menuitem"
                              (click)="openDeactivateModal(user)"
                              class="flex min-h-10 w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-semibold text-amber-800 transition hover:bg-amber-50 cursor-pointer"
                            >
                              <svg class="h-4 w-4 shrink-0 text-amber-700" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                <circle cx="12" cy="12" r="9" />
                                <path stroke-linecap="round" d="M10 9v6m4-6v6" />
                              </svg>
                              Desactivar cuenta
                            </button>
                          } @else {
                            <button
                              type="button"
                              role="menuitem"
                              (click)="reactivateUser(user)"
                              class="flex min-h-10 w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-semibold text-emerald-800 transition hover:bg-emerald-50 cursor-pointer"
                            >
                              <svg class="h-4 w-4 shrink-0 text-emerald-700" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                <circle cx="12" cy="12" r="9" />
                                <path stroke-linecap="round" stroke-linejoin="round" d="m9 12 2 2 4-4" />
                              </svg>
                              Reactivar cuenta
                            </button>
                          }

                          <button
                            type="button"
                            role="menuitem"
                            (click)="openDeleteModal(user)"
                            class="flex min-h-10 w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-semibold text-red-700 transition hover:bg-red-50 cursor-pointer"
                          >
                            <svg class="h-4 w-4 shrink-0 text-red-600" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                              <path stroke-linecap="round" stroke-linejoin="round" d="M3 6h18M8 6V4.5A1.5 1.5 0 0 1 9.5 3h5A1.5 1.5 0 0 1 16 4.5V6m2 0v13.5A1.5 1.5 0 0 1 16.5 21h-9A1.5 1.5 0 0 1 6 19.5V6m4 4.5v6m4-6v6" />
                            </svg>
                            Eliminar cuenta
                          </button>
                        }
                      </div>
                    }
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

      <!-- Modal de confirmación para eliminar cuenta -->
      @if (deleteModalUser(); as target) {
        <div
          class="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          (click)="closeDeleteModal()"
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-user-modal-title"
            (click)="$event.stopPropagation()"
            class="w-full max-w-md rounded-2xl border border-stone-200 bg-white p-5 shadow-2xl sm:p-6"
          >
            <div class="flex items-start justify-between gap-3">
              <div class="flex items-center gap-3">
                <div class="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-red-50 text-red-700">
                  <svg class="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <path stroke-linecap="round" stroke-linejoin="round" d="M3 6h18M8 6V4.5A1.5 1.5 0 0 1 9.5 3h5A1.5 1.5 0 0 1 16 4.5V6m2 0v13.5A1.5 1.5 0 0 1 16.5 21h-9A1.5 1.5 0 0 1 6 19.5V6m4 4.5v6m4-6v6" />
                  </svg>
                </div>
                <div>
                  <h2 id="delete-user-modal-title" class="text-base font-bold text-stone-900">
                    Eliminar cuenta permanentemente
                  </h2>
                  <p class="text-xs text-stone-500">Revisa esta información antes de confirmar</p>
                </div>
              </div>

              <button
                type="button"
                (click)="closeDeleteModal()"
                [disabled]="deleting()"
                aria-label="Cerrar ventana"
                class="inline-flex h-8 w-8 items-center justify-center rounded-lg text-stone-500 transition hover:bg-stone-100 hover:text-stone-900 disabled:opacity-50 cursor-pointer"
              >
                <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <path stroke-linecap="round" d="M6 6l12 12M18 6 6 18" />
                </svg>
              </button>
            </div>

            <div class="mt-4 rounded-xl border border-stone-200 bg-stone-50 px-3.5 py-2.5">
              <p class="text-sm font-semibold text-stone-900">{{ target.display_name }}</p>
              <p class="text-xs text-stone-600">&#64;{{ target.username }} · {{ target.email }}</p>
            </div>

            <div class="mt-4 space-y-2.5 text-xs text-stone-600">
              <p class="font-semibold text-stone-800">Lo que debes saber:</p>
              <ul class="space-y-2">
                <li class="flex items-start gap-2">
                  <svg class="mt-0.5 h-4 w-4 shrink-0 text-red-600" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <path stroke-linecap="round" stroke-linejoin="round" d="M12 9v4m0 4h.01M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0Z" />
                  </svg>
                  <span>
                    Esta acción es <strong>irreversible</strong>: se eliminará la cuenta, sus sesiones activas y sus plantillas recurrentes privadas.
                  </span>
                </li>
                <li class="flex items-start gap-2">
                  <svg class="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <path stroke-linecap="round" stroke-linejoin="round" d="M12 3 4 7v5c0 5 3.4 8.7 8 10 4.6-1.3 8-5 8-10V7l-8-4Z" />
                  </svg>
                  <span>
                    Solo se puede eliminar si el usuario <strong>no tiene historial financiero ni compartido</strong> (gastos, deudas, pagos, invitados o cuadres).
                  </span>
                </li>
                <li class="flex items-start gap-2">
                  <svg class="mt-0.5 h-4 w-4 shrink-0 text-amber-700" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <circle cx="12" cy="12" r="9" />
                    <path stroke-linecap="round" d="M12 8h.01M12 12v4" />
                  </svg>
                  <span>
                    Si ya participó en movimientos, Balanz bloqueará el borrado para proteger los registros; en ese caso te recomendamos <strong>desactivar</strong> la cuenta.
                  </span>
                </li>
              </ul>
            </div>

            @if (deleteModalError(); as modalErr) {
              <div
                role="alert"
                class="mt-4 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800"
              >
                <p>{{ modalErr }}</p>
                @if (target.is_active) {
                  <button
                    type="button"
                    (click)="switchDeleteToDeactivate(target)"
                    class="mt-2.5 inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-amber-700 px-3 text-xs font-semibold text-white transition hover:bg-amber-800 cursor-pointer"
                  >
                    <svg class="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                      <circle cx="12" cy="12" r="9" />
                      <path stroke-linecap="round" d="M10 9v6m4-6v6" />
                    </svg>
                    Desactivar cuenta en su lugar
                  </button>
                }
              </div>
            }

            <div class="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                (click)="closeDeleteModal()"
                [disabled]="deleting()"
                class="inline-flex min-h-10 items-center justify-center rounded-xl border border-stone-300 px-4 text-xs font-semibold text-stone-700 transition hover:bg-stone-50 disabled:opacity-50 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                (click)="onConfirmDelete(target)"
                [disabled]="deleting()"
                class="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl bg-red-700 px-4 text-xs font-semibold text-white transition hover:bg-red-800 disabled:opacity-50 cursor-pointer"
              >
                <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <path stroke-linecap="round" stroke-linejoin="round" d="M3 6h18M8 6V4.5A1.5 1.5 0 0 1 9.5 3h5A1.5 1.5 0 0 1 16 4.5V6m2 0v13.5A1.5 1.5 0 0 1 16.5 21h-9A1.5 1.5 0 0 1 6 19.5V6" />
                </svg>
                {{ deleting() ? 'Eliminando…' : 'Sí, eliminar cuenta' }}
              </button>
            </div>
          </div>
        </div>
      }

      <!-- Modal de confirmación para desactivar cuenta -->
      @if (deactivateModalUser(); as target) {
        <div
          class="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          (click)="closeDeactivateModal()"
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="deactivate-user-modal-title"
            (click)="$event.stopPropagation()"
            class="w-full max-w-md rounded-2xl border border-stone-200 bg-white p-5 shadow-2xl sm:p-6"
          >
            <div class="flex items-start justify-between gap-3">
              <div class="flex items-center gap-3">
                <div class="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-700">
                  <svg class="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <circle cx="12" cy="12" r="9" />
                    <path stroke-linecap="round" d="M10 9v6m4-6v6" />
                  </svg>
                </div>
                <div>
                  <h2 id="deactivate-user-modal-title" class="text-base font-bold text-stone-900">
                    Desactivar cuenta
                  </h2>
                  <p class="text-xs text-stone-500">Acceso pausado sin perder historial</p>
                </div>
              </div>

              <button
                type="button"
                (click)="closeDeactivateModal()"
                [disabled]="updatingStatus()"
                aria-label="Cerrar ventana"
                class="inline-flex h-8 w-8 items-center justify-center rounded-lg text-stone-500 transition hover:bg-stone-100 hover:text-stone-900 disabled:opacity-50 cursor-pointer"
              >
                <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <path stroke-linecap="round" d="M6 6l12 12M18 6 6 18" />
                </svg>
              </button>
            </div>

            <div class="mt-4 rounded-xl border border-stone-200 bg-stone-50 px-3.5 py-2.5">
              <p class="text-sm font-semibold text-stone-900">{{ target.display_name }}</p>
              <p class="text-xs text-stone-600">&#64;{{ target.username }} · {{ target.email }}</p>
            </div>

            <p class="mt-4 text-xs leading-relaxed text-stone-600">
              Al desactivar esta cuenta se cerrarán sus sesiones activas al instante y ya no aparecerá al crear nuevos gastos. Todo su historial financiero y deudas se conservarán intactos, y podrás reactivarla cuando quieras.
            </p>

            <div class="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                (click)="closeDeactivateModal()"
                [disabled]="updatingStatus()"
                class="inline-flex min-h-10 items-center justify-center rounded-xl border border-stone-300 px-4 text-xs font-semibold text-stone-700 transition hover:bg-stone-50 disabled:opacity-50 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                (click)="toggleActive(target)"
                [disabled]="updatingStatus()"
                class="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl bg-amber-700 px-4 text-xs font-semibold text-white transition hover:bg-amber-800 disabled:opacity-50 cursor-pointer"
              >
                {{ updatingStatus() ? 'Desactivando…' : 'Sí, desactivar cuenta' }}
              </button>
            </div>
          </div>
        </div>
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
  protected readonly updatingStatus = signal(false);
  protected readonly deleting = signal(false);
  protected readonly resetting = signal(false);
  protected readonly linking = signal(false);
  protected readonly showCreateForm = signal(false);
  protected readonly searchTerm = signal('');
  protected readonly statusFilter = signal<'all' | 'active' | 'inactive'>('all');
  protected readonly openMenuUserId = signal<string | null>(null);
  protected readonly editTargetId = signal<string | null>(null);
  protected readonly deactivateModalUser = signal<UserProfile | null>(null);
  protected readonly deleteModalUser = signal<UserProfile | null>(null);
  protected readonly deleteModalError = signal<string | null>(null);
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

  protected toggleUserMenu(userId: string): void {
    this.openMenuUserId.set(this.openMenuUserId() === userId ? null : userId);
  }

  protected closeUserMenu(): void {
    this.openMenuUserId.set(null);
  }

  protected onEscapeKey(): void {
    if (this.openMenuUserId()) {
      this.openMenuUserId.set(null);
    }
    if (this.deleteModalUser() && !this.deleting()) {
      this.closeDeleteModal();
    }
    if (this.deactivateModalUser() && !this.updatingStatus()) {
      this.closeDeactivateModal();
    }
  }

  protected openDeactivateModal(user: UserProfile): void {
    this.openMenuUserId.set(null);
    this.deactivateModalUser.set(user);
    this.error.set(null);
  }

  protected closeDeactivateModal(): void {
    if (this.updatingStatus()) {
      return;
    }
    this.deactivateModalUser.set(null);
  }

  protected reactivateUser(user: UserProfile): void {
    this.openMenuUserId.set(null);
    this.toggleActive(user);
  }

  protected openDeleteModal(user: UserProfile): void {
    this.openMenuUserId.set(null);
    this.deleteModalError.set(null);
    this.deleteModalUser.set(user);
    this.error.set(null);
  }

  protected closeDeleteModal(): void {
    if (this.deleting()) {
      return;
    }
    this.deleteModalUser.set(null);
    this.deleteModalError.set(null);
  }

  protected switchDeleteToDeactivate(user: UserProfile): void {
    this.deleteModalUser.set(null);
    this.deleteModalError.set(null);
    this.deactivateModalUser.set(user);
  }

  protected toggleActive(user: UserProfile): void {
    this.error.set(null);
    this.feedback.set(null);
    this.updatingStatus.set(true);
    const nextState = !user.is_active;

    this.adminUsersService.updateUser(user.id, { is_active: nextState }).subscribe({
      next: (updated) => {
        this.updatingStatus.set(false);
        this.deactivateModalUser.set(null);
        this.feedback.set(
          updated.is_active
            ? `Cuenta @${updated.username} reactivada.`
            : `Cuenta @${updated.username} desactivada y sesiones revocadas.`,
        );
        this.loadUsers();
        this.loadActiveUsersForLinking();
      },
      error: (err: unknown) => {
        this.updatingStatus.set(false);
        this.deactivateModalUser.set(null);
        this.error.set(this.extractError(err, 'No se pudo actualizar el estado del usuario.'));
      },
    });
  }

  protected openEditUser(user: UserProfile): void {
    this.openMenuUserId.set(null);
    if (this.editTargetId() === user.id) {
      this.editTargetId.set(null);
      return;
    }
    this.editTargetId.set(user.id);
    this.resetTargetId.set(null);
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
    this.deleteModalError.set(null);
    this.feedback.set(null);
    this.deleting.set(true);

    this.adminUsersService.deleteUser(user.id).subscribe({
      next: () => {
        this.deleting.set(false);
        this.deleteModalUser.set(null);
        this.deleteModalError.set(null);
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
        const detail = this.extractError(err, 'No se pudo eliminar la cuenta.');
        this.deleteModalError.set(detail);
        this.error.set(detail);
      },
    });
  }

  protected openResetPassword(userId: string): void {
    this.openMenuUserId.set(null);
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
