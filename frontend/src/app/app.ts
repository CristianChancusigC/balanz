import { HttpErrorResponse } from '@angular/common/http';
import { Component, OnInit, inject, signal } from '@angular/core';
import { RouterOutlet } from '@angular/router';

import { HealthResponse, HealthService } from './core/services/health.service';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet],
  templateUrl: './app.html',
  styleUrl: './app.css',
})
export class App implements OnInit {
  private readonly healthService = inject(HealthService);

  protected readonly loading = signal(true);
  protected readonly health = signal<HealthResponse | null>(null);
  protected readonly error = signal<string | null>(null);

  ngOnInit(): void {
    this.refreshHealth();
  }

  protected refreshHealth(): void {
    this.loading.set(true);
    this.error.set(null);

    this.healthService.checkHealth().subscribe({
      next: (response) => {
        this.health.set(response);
        this.loading.set(false);
      },
      error: (err: unknown) => {
        if (err instanceof HttpErrorResponse && this.isHealthResponse(err.error)) {
          this.health.set(err.error);
          this.error.set('La API FastAPI respondió, pero la base de datos no está disponible.');
        } else {
          this.health.set(null);
          this.error.set('No se pudo conectar con /api/health.');
        }
        this.loading.set(false);
      },
    });
  }

  private isHealthResponse(value: unknown): value is HealthResponse {
    if (!value || typeof value !== 'object') {
      return false;
    }
    const candidate = value as Record<string, unknown>;
    return (
      typeof candidate['service'] === 'string' &&
      typeof candidate['environment'] === 'string' &&
      (candidate['status'] === 'ok' || candidate['status'] === 'degraded') &&
      (candidate['database'] === 'ok' || candidate['database'] === 'error')
    );
  }
}
