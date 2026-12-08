import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { catchError, throwError } from 'rxjs';

import { AuthService } from '../services/auth.service';

export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const authService = inject(AuthService);
  const router = inject(Router);

  const requestWithCredentials = req.url.startsWith('/api')
    ? req.clone({ withCredentials: true })
    : req;

  return next(requestWithCredentials).pipe(
    catchError((error: unknown) => {
      const isAuthBootstrapOrLogin =
        req.url.includes('/api/auth/login') ||
        req.url.includes('/api/auth/me') ||
        req.url.includes('/api/auth/logout');

      if (error instanceof HttpErrorResponse && error.status === 401 && !isAuthBootstrapOrLogin) {
        authService.clearSession();
        void router.navigate(['/login']);
      }

      return throwError(() => error);
    }),
  );
};
