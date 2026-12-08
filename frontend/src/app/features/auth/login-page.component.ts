import { HttpErrorResponse } from '@angular/common/http';
import { Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';

import { AuthService } from '../../core/services/auth.service';

@Component({
  selector: 'app-login-page',
  imports: [ReactiveFormsModule],
  template: `
    <main class="min-h-dvh flex flex-col items-center justify-center bg-stone-50 px-4 py-8">
      <section class="w-full max-w-sm rounded-2xl border border-stone-200 bg-white p-6 shadow-sm sm:p-8">
        <header class="mb-6 text-center">
          <div
            class="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-800 text-lg font-bold text-white shadow-sm"
            aria-hidden="true"
          >
            B
          </div>
          <h1 class="mt-4 text-2xl font-bold tracking-tight text-stone-900">Balanz</h1>
          <p class="mt-1 text-sm text-stone-600">Las cuentas claras, sin complicaciones.</p>
        </header>

        @if (errorMessage(); as error) {
          <div
            role="alert"
            class="mb-4 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-800"
          >
            {{ error }}
          </div>
        }

        <form [formGroup]="form" (ngSubmit)="onSubmit()" class="space-y-4" novalidate>
          <div>
            <label for="identifier" class="block text-sm font-medium text-stone-700">
              Correo o usuario
            </label>
            <input
              id="identifier"
              type="text"
              formControlName="identifier"
              autocomplete="username"
              autocapitalize="none"
              spellcheck="false"
              placeholder="tu@correo.com o usuario"
              class="mt-1.5 block min-h-11 w-full rounded-xl border border-stone-300 bg-white px-3.5 text-sm text-stone-900 placeholder:text-stone-400 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
            />
            @if (form.controls.identifier.touched && form.controls.identifier.invalid) {
              <p class="mt-1 text-xs text-red-700">Ingresa tu correo o nombre de usuario.</p>
            }
          </div>

          <div>
            <label for="password" class="block text-sm font-medium text-stone-700">
              Contraseña
            </label>
            <div class="relative mt-1.5">
              <input
                id="password"
                [type]="showPassword() ? 'text' : 'password'"
                formControlName="password"
                autocomplete="current-password"
                placeholder="••••••••"
                class="block min-h-11 w-full rounded-xl border border-stone-300 bg-white px-3.5 pr-20 text-sm text-stone-900 placeholder:text-stone-400 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
              />
              <button
                type="button"
                (click)="togglePassword()"
                class="absolute inset-y-0 right-2 flex items-center px-2 text-xs font-medium text-stone-500 hover:text-stone-800 cursor-pointer"
              >
                {{ showPassword() ? 'Ocultar' : 'Mostrar' }}
              </button>
            </div>
            @if (form.controls.password.touched && form.controls.password.invalid) {
              <p class="mt-1 text-xs text-red-700">Ingresa tu contraseña.</p>
            }
          </div>

          <button
            type="submit"
            [disabled]="submitting()"
            class="mt-2 flex min-h-11 w-full items-center justify-center rounded-xl bg-emerald-800 px-4 text-sm font-semibold text-white transition hover:bg-emerald-900 disabled:opacity-50 cursor-pointer"
          >
            {{ submitting() ? 'Ingresando…' : 'Iniciar sesión' }}
          </button>
        </form>

        <p class="mt-6 text-center text-xs text-stone-500">
          Acceso privado por invitación. Si olvidaste tu clave, solicita un restablecimiento al administrador.
        </p>
      </section>
    </main>
  `,
})
export class LoginPageComponent {
  private readonly fb = inject(FormBuilder);
  private readonly authService = inject(AuthService);
  private readonly router = inject(Router);

  protected readonly submitting = signal(false);
  protected readonly showPassword = signal(false);
  protected readonly errorMessage = signal<string | null>(null);

  protected readonly form = this.fb.nonNullable.group({
    identifier: ['', [Validators.required]],
    password: ['', [Validators.required]],
  });

  protected togglePassword(): void {
    this.showPassword.update((v) => !v);
  }

  protected onSubmit(): void {
    this.errorMessage.set(null);

    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    const { identifier, password } = this.form.getRawValue();
    this.submitting.set(true);

    this.authService.login({ identifier: identifier.trim(), password }).subscribe({
      next: () => {
        this.submitting.set(false);
        void this.router.navigate(['/dashboard']);
      },
      error: (err: unknown) => {
        this.submitting.set(false);
        if (err instanceof HttpErrorResponse && typeof err.error?.detail === 'string') {
          this.errorMessage.set(err.error.detail);
        } else {
          this.errorMessage.set('No se pudo iniciar sesión. Intenta nuevamente.');
        }
      },
    });
  }
}
