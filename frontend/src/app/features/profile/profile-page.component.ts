import { HttpErrorResponse } from '@angular/common/http';
import { Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';

import { AuthService } from '../../core/services/auth.service';

@Component({
  selector: 'app-profile-page',
  imports: [ReactiveFormsModule],
  template: `
    <div class="space-y-6">
      <header>
        <p class="text-xs font-semibold uppercase tracking-wider text-emerald-700">Cuenta personal</p>
        <h1 class="mt-1 text-2xl font-bold tracking-tight text-stone-900">Perfil y seguridad</h1>
      </header>

      @if (authService.user(); as user) {
        <section class="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs sm:p-6">
          <div class="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 class="text-lg font-semibold text-stone-900">{{ user.display_name }}</h2>
              <p class="text-sm text-stone-500">&#64;{{ user.username }} · {{ user.email }}</p>
            </div>
            <span
              class="inline-flex items-center rounded-full px-3 py-1 text-xs font-semibold"
              [class.bg-emerald-100]="user.role === 'admin'"
              [class.text-emerald-900]="user.role === 'admin'"
              [class.bg-stone-100]="user.role !== 'admin'"
              [class.text-stone-700]="user.role !== 'admin'"
            >
              {{ user.role === 'admin' ? 'Administrador' : 'Miembro' }}
            </span>
          </div>
        </section>
      }

      <section class="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs sm:p-6">
        <h2 class="text-base font-semibold text-stone-900">Cambiar contraseña</h2>
        <p class="mt-1 text-sm text-stone-600">
          Al actualizar tu contraseña se cerrarán automáticamente tus otras sesiones activas.
        </p>

        @if (successMessage(); as msg) {
          <div
            role="status"
            class="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-sm text-emerald-900"
          >
            {{ msg }}
          </div>
        }

        @if (errorMessage(); as err) {
          <div
            role="alert"
            class="mt-4 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-800"
          >
            {{ err }}
          </div>
        }

        <form [formGroup]="passwordForm" (ngSubmit)="onChangePassword()" class="mt-4 max-w-md space-y-4" novalidate>
          <div>
            <label for="current_password" class="block text-sm font-medium text-stone-700">
              Contraseña actual
            </label>
            <input
              id="current_password"
              type="password"
              formControlName="current_password"
              autocomplete="current-password"
              class="mt-1.5 block min-h-11 w-full rounded-xl border border-stone-300 bg-white px-3.5 text-sm text-stone-900 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
            />
          </div>

          <div>
            <label for="new_password" class="block text-sm font-medium text-stone-700">
              Nueva contraseña (mín. 8 caracteres)
            </label>
            <input
              id="new_password"
              type="password"
              formControlName="new_password"
              autocomplete="new-password"
              class="mt-1.5 block min-h-11 w-full rounded-xl border border-stone-300 bg-white px-3.5 text-sm text-stone-900 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
            />
            @if (passwordForm.controls.new_password.touched && passwordForm.controls.new_password.invalid) {
              <p class="mt-1 text-xs text-red-700">Debe tener al menos 8 caracteres.</p>
            }
          </div>

          <div>
            <label for="confirm_password" class="block text-sm font-medium text-stone-700">
              Confirmar nueva contraseña
            </label>
            <input
              id="confirm_password"
              type="password"
              formControlName="confirm_password"
              autocomplete="new-password"
              class="mt-1.5 block min-h-11 w-full rounded-xl border border-stone-300 bg-white px-3.5 text-sm text-stone-900 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
            />
          </div>

          <button
            type="submit"
            [disabled]="savingPassword()"
            class="inline-flex min-h-11 items-center justify-center rounded-xl bg-emerald-800 px-5 text-sm font-semibold text-white transition hover:bg-emerald-900 disabled:opacity-50 cursor-pointer"
          >
            {{ savingPassword() ? 'Guardando…' : 'Actualizar contraseña' }}
          </button>
        </form>
      </section>

      <section class="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs sm:p-6">
        <div class="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 class="text-base font-semibold text-stone-900">Sesión actual</h2>
            <p class="text-sm text-stone-600">Cierra tu sesión en este dispositivo.</p>
          </div>
          <button
            type="button"
            (click)="onLogout()"
            [disabled]="loggingOut()"
            class="inline-flex min-h-11 items-center justify-center rounded-xl border border-red-200 bg-red-50 px-5 text-sm font-semibold text-red-800 transition hover:bg-red-100 disabled:opacity-50 cursor-pointer"
          >
            {{ loggingOut() ? 'Cerrando…' : 'Cerrar sesión' }}
          </button>
        </div>
      </section>
    </div>
  `,
})
export class ProfilePageComponent {
  protected readonly authService = inject(AuthService);
  private readonly fb = inject(FormBuilder);
  private readonly router = inject(Router);

  protected readonly savingPassword = signal(false);
  protected readonly loggingOut = signal(false);
  protected readonly successMessage = signal<string | null>(null);
  protected readonly errorMessage = signal<string | null>(null);

  protected readonly passwordForm = this.fb.nonNullable.group({
    current_password: ['', [Validators.required]],
    new_password: ['', [Validators.required, Validators.minLength(8), Validators.maxLength(128)]],
    confirm_password: ['', [Validators.required]],
  });

  protected onChangePassword(): void {
    this.successMessage.set(null);
    this.errorMessage.set(null);

    if (this.passwordForm.invalid) {
      this.passwordForm.markAllAsTouched();
      return;
    }

    const { current_password, new_password, confirm_password } = this.passwordForm.getRawValue();
    if (new_password !== confirm_password) {
      this.errorMessage.set('La confirmación no coincide con la nueva contraseña.');
      return;
    }

    this.savingPassword.set(true);
    this.authService.changePassword({ current_password, new_password }).subscribe({
      next: (res) => {
        this.savingPassword.set(false);
        this.successMessage.set(res.detail);
        this.passwordForm.reset();
      },
      error: (err: unknown) => {
        this.savingPassword.set(false);
        if (err instanceof HttpErrorResponse && typeof err.error?.detail === 'string') {
          this.errorMessage.set(err.error.detail);
        } else {
          this.errorMessage.set('No se pudo actualizar la contraseña.');
        }
      },
    });
  }

  protected onLogout(): void {
    this.loggingOut.set(true);
    this.authService.logout().subscribe({
      next: () => {
        this.loggingOut.set(false);
        void this.router.navigate(['/login']);
      },
      error: () => {
        this.loggingOut.set(false);
        void this.router.navigate(['/login']);
      },
    });
  }
}
