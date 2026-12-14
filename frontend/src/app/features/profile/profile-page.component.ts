import { HttpErrorResponse } from '@angular/common/http';
import { Component, effect, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';

import { AuthService } from '../../core/services/auth.service';
import { PrivacyService } from '../../core/services/privacy.service';
import { BalanzTheme, ThemeService } from '../../core/services/theme.service';

const USERNAME_PATTERN = /^[a-zA-Z0-9._-]+$/;

@Component({
  selector: 'app-profile-page',
  imports: [ReactiveFormsModule],
  template: `
    <div class="space-y-6">
      <header>
        <p class="text-xs font-semibold uppercase tracking-wider text-emerald-700">Cuenta y preferencias</p>
        <h1 class="mt-1 text-2xl font-bold tracking-tight text-stone-900">Perfil y configuraciones</h1>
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
              [class.bg-amber-100]="user.role === 'manager'"
              [class.text-amber-900]="user.role === 'manager'"
              [class.bg-stone-100]="user.role === 'member'"
              [class.text-stone-700]="user.role === 'member'"
            >
              {{ user.role === 'admin' ? 'Administrador' : user.role === 'manager' ? 'Gestor' : 'Miembro' }}
            </span>
          </div>

          <div class="mt-5 border-t border-stone-200 pt-5">
            <h3 class="text-base font-semibold text-stone-900">Datos de tu cuenta</h3>
            <p class="mt-1 text-sm text-stone-600">
              Actualiza cómo te ven los demás y tu identificador &#64;usuario para iniciar sesión.
            </p>

            @if (profileSuccess(); as msg) {
              <div
                role="status"
                class="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-sm text-emerald-900"
              >
                {{ msg }}
              </div>
            }

            @if (profileError(); as err) {
              <div
                role="alert"
                class="mt-4 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-800"
              >
                {{ err }}
              </div>
            }

            <form
              [formGroup]="profileForm"
              (ngSubmit)="onUpdateProfile()"
              class="mt-4 max-w-md space-y-4"
              novalidate
            >
              <div>
                <label for="profile_display_name" class="block text-sm font-medium text-stone-700">
                  Nombre visible
                </label>
                <input
                  id="profile_display_name"
                  type="text"
                  formControlName="display_name"
                  autocomplete="name"
                  class="mt-1.5 block min-h-11 w-full rounded-xl border border-stone-300 bg-white px-3.5 text-sm text-stone-900 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
                />
                @if (profileForm.controls.display_name.touched && profileForm.controls.display_name.invalid) {
                  <p class="mt-1 text-xs text-red-700">Ingresa un nombre visible válido (máx. 120 caracteres).</p>
                }
              </div>

              <div>
                <label for="profile_username" class="block text-sm font-medium text-stone-700">
                  Usuario (&#64;usuario)
                </label>
                <div class="mt-1.5 flex items-center rounded-xl border border-stone-300 bg-white focus-within:border-emerald-700 focus-within:ring-2 focus-within:ring-emerald-700/20">
                  <span class="select-none pl-3.5 text-sm font-medium text-stone-400">&#64;</span>
                  <input
                    id="profile_username"
                    type="text"
                    formControlName="username"
                    autocomplete="username"
                    autocapitalize="none"
                    spellcheck="false"
                    class="block min-h-11 w-full rounded-r-xl border-0 bg-transparent px-2 text-sm text-stone-900 focus:outline-none"
                  />
                </div>
                <p class="mt-1 text-xs text-stone-500">
                  De 3 a 32 caracteres: letras minúsculas, números, punto (.), guion (_) o (-).
                </p>
                @if (profileForm.controls.username.touched && profileForm.controls.username.invalid) {
                  <p class="mt-1 text-xs text-red-700">
                    Usuario inválido. Usa entre 3 y 32 caracteres sin espacios (a-z, 0-9, ., _, -).
                  </p>
                }
              </div>

              <div>
                <label for="profile_email" class="block text-sm font-medium text-stone-700">
                  Correo electrónico
                </label>
                <input
                  id="profile_email"
                  type="email"
                  [value]="user.email"
                  readonly
                  disabled
                  class="mt-1.5 block min-h-11 w-full cursor-not-allowed rounded-xl border border-stone-200 bg-stone-50 px-3.5 text-sm text-stone-500"
                />
                <p class="mt-1 text-xs text-stone-500">
                  Si necesitas cambiar tu correo electrónico, solicítalo a un administrador.
                </p>
              </div>

              <button
                type="submit"
                [disabled]="savingProfile()"
                class="inline-flex min-h-11 items-center justify-center rounded-xl bg-emerald-800 px-5 text-sm font-semibold text-white transition hover:bg-emerald-900 disabled:opacity-50 cursor-pointer"
              >
                {{ savingProfile() ? 'Guardando…' : 'Guardar cambios' }}
              </button>
            </form>
          </div>
        </section>
      }

      <section class="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs sm:p-6">
        <div class="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 class="text-base font-semibold text-stone-900">Apariencia</h2>
            <p class="mt-1 text-sm text-stone-600">
              Elige entre modo claro o modo oscuro. Los colores se gestionan con variables CSS globales.
            </p>
          </div>

          <div
            class="inline-flex rounded-xl border border-stone-200 bg-stone-50 p-1 self-start"
            role="group"
            aria-label="Selector de tema"
          >
            <button
              type="button"
              (click)="setTheme('light')"
              [attr.aria-pressed]="themeService.theme() === 'light'"
              [class.bg-emerald-800]="themeService.theme() === 'light'"
              [class.text-white]="themeService.theme() === 'light'"
              class="inline-flex min-h-10 items-center gap-2 rounded-lg px-3.5 text-xs font-semibold text-stone-700 transition cursor-pointer"
            >
              <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <circle cx="12" cy="12" r="4" />
                <path stroke-linecap="round" d="M12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32 1.41 1.41M2 12h2m16 0h2M4.93 19.07l1.41-1.41m11.32-11.32 1.41-1.41" />
              </svg>
              Claro
            </button>
            <button
              type="button"
              (click)="setTheme('dark')"
              [attr.aria-pressed]="themeService.theme() === 'dark'"
              [class.bg-emerald-800]="themeService.theme() === 'dark'"
              [class.text-white]="themeService.theme() === 'dark'"
              class="inline-flex min-h-10 items-center gap-2 rounded-lg px-3.5 text-xs font-semibold text-stone-700 transition cursor-pointer"
            >
              <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path stroke-linecap="round" stroke-linejoin="round" d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79Z" />
              </svg>
              Oscuro
            </button>
          </div>
        </div>

        <div class="mt-5 flex flex-col gap-4 border-t border-stone-200 pt-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 class="text-sm font-semibold text-stone-900">Privacidad de saldos</h3>
            <p class="mt-0.5 text-xs text-stone-600">
              Oculta solo los totales de cuánto debes y cuánto te deben como
              <span class="font-mono font-semibold">USD ****.**</span>, manteniendo visibles tus movimientos.
            </p>
          </div>

          <button
            type="button"
            (click)="privacyService.toggle()"
            [attr.aria-pressed]="privacyService.hideBalances()"
            [class.bg-emerald-800]="privacyService.hideBalances()"
            [class.text-white]="privacyService.hideBalances()"
            class="inline-flex min-h-10 items-center justify-center gap-2 self-start rounded-xl border border-stone-300 bg-stone-50 px-4 text-xs font-semibold text-stone-700 transition cursor-pointer"
          >
            @if (privacyService.hideBalances()) {
              <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path stroke-linecap="round" stroke-linejoin="round" d="M3 3l18 18M10.58 10.58a2 2 0 1 0 2.83 2.83M9.88 5.09A10.45 10.45 0 0 1 12 4.5c5.25 0 9.27 3.74 10.5 7.5a11.73 11.73 0 0 1-3.09 4.74M6.61 6.61A11.75 11.75 0 0 0 1.5 12c1.23 3.76 5.25 7.5 10.5 7.5 1.72 0 3.34-.4 4.78-1.1" />
              </svg>
              Saldos ocultos (activar vista)
            } @else {
              <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path stroke-linecap="round" stroke-linejoin="round" d="M1.5 12C2.73 8.24 6.75 4.5 12 4.5s9.27 3.74 10.5 7.5c-1.23 3.76-5.25 7.5-10.5 7.5S2.73 15.76 1.5 12Z" />
                <circle cx="12" cy="12" r="3" />
              </svg>
              Saldos visibles (ocultar)
            }
          </button>
        </div>
      </section>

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
  protected readonly themeService = inject(ThemeService);
  protected readonly privacyService = inject(PrivacyService);
  private readonly fb = inject(FormBuilder);
  private readonly router = inject(Router);

  protected setTheme(theme: BalanzTheme): void {
    this.themeService.setTheme(theme);
  }

  protected readonly savingProfile = signal(false);
  protected readonly profileSuccess = signal<string | null>(null);
  protected readonly profileError = signal<string | null>(null);

  protected readonly savingPassword = signal(false);
  protected readonly loggingOut = signal(false);
  protected readonly successMessage = signal<string | null>(null);
  protected readonly errorMessage = signal<string | null>(null);

  protected readonly profileForm = this.fb.nonNullable.group({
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
  });

  protected readonly passwordForm = this.fb.nonNullable.group({
    current_password: ['', [Validators.required]],
    new_password: ['', [Validators.required, Validators.minLength(8), Validators.maxLength(128)]],
    confirm_password: ['', [Validators.required]],
  });

  constructor() {
    effect(() => {
      const user = this.authService.user();
      if (user && !this.profileForm.dirty) {
        this.profileForm.patchValue(
          {
            display_name: user.display_name,
            username: user.username,
          },
          { emitEvent: false },
        );
      }
    });
  }

  protected onUpdateProfile(): void {
    this.profileSuccess.set(null);
    this.profileError.set(null);

    const raw = this.profileForm.getRawValue();
    const cleanedDisplayName = raw.display_name.trim();
    const cleanedUsername = raw.username.trim().replace(/^@+/, '').toLowerCase();

    this.profileForm.patchValue(
      {
        display_name: cleanedDisplayName,
        username: cleanedUsername,
      },
      { emitEvent: false },
    );

    if (this.profileForm.invalid) {
      this.profileForm.markAllAsTouched();
      return;
    }

    const current = this.authService.user();
    if (
      current &&
      cleanedDisplayName === current.display_name &&
      cleanedUsername === current.username
    ) {
      this.profileSuccess.set('No hay cambios pendientes por guardar.');
      this.profileForm.markAsPristine();
      return;
    }

    this.savingProfile.set(true);
    this.authService
      .updateProfile({
        display_name: cleanedDisplayName,
        username: cleanedUsername,
      })
      .subscribe({
        next: (updated) => {
          this.savingProfile.set(false);
          this.profileForm.reset(
            {
              display_name: updated.display_name,
              username: updated.username,
            },
            { emitEvent: false },
          );
          this.profileSuccess.set(`Perfil actualizado correctamente (@${updated.username}).`);
        },
        error: (err: unknown) => {
          this.savingProfile.set(false);
          if (err instanceof HttpErrorResponse && typeof err.error?.detail === 'string') {
            this.profileError.set(err.error.detail);
          } else {
            this.profileError.set('No se pudo actualizar tu perfil.');
          }
        },
      });
  }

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
