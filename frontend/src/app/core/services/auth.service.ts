import { HttpClient } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { Observable, catchError, finalize, map, of, shareReplay, tap } from 'rxjs';

import {
  ChangePasswordPayload,
  LoginPayload,
  MessageResponse,
  UpdateOwnProfilePayload,
  UserProfile,
} from '../models/user.model';

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);

  private readonly _user = signal<UserProfile | null>(null);
  private readonly _hydrated = signal(false);
  private hydrationRequest$: Observable<UserProfile | null> | null = null;

  readonly user = this._user.asReadonly();
  readonly hydrated = this._hydrated.asReadonly();
  readonly isAuthenticated = computed(() => this._user() !== null);
  readonly isAdmin = computed(() => this._user()?.role === 'admin');
  readonly isManager = computed(() => this._user()?.role === 'manager');
  readonly canManageUsers = computed(() => {
    const role = this._user()?.role;
    return role === 'admin' || role === 'manager';
  });

  ensureHydrated(): Observable<UserProfile | null> {
    if (this._hydrated()) {
      return of(this._user());
    }
    if (this.hydrationRequest$) {
      return this.hydrationRequest$;
    }

    this.hydrationRequest$ = this.http.get<UserProfile>('/api/auth/me').pipe(
      tap((profile) => {
        this._user.set(profile);
        this._hydrated.set(true);
      }),
      catchError(() => {
        this._user.set(null);
        this._hydrated.set(true);
        return of(null);
      }),
      finalize(() => {
        this.hydrationRequest$ = null;
      }),
      shareReplay(1),
    );

    return this.hydrationRequest$;
  }

  login(payload: LoginPayload): Observable<UserProfile> {
    return this.http.post<UserProfile>('/api/auth/login', payload).pipe(
      tap((profile) => {
        this._user.set(profile);
        this._hydrated.set(true);
      }),
    );
  }

  logout(): Observable<void> {
    return this.http.post<MessageResponse>('/api/auth/logout', {}).pipe(
      catchError(() => of({ detail: 'Sesión cerrada' })),
      tap(() => {
        this._user.set(null);
        this._hydrated.set(true);
      }),
      map(() => void 0),
    );
  }

  updateProfile(payload: UpdateOwnProfilePayload): Observable<UserProfile> {
    return this.http.patch<UserProfile>('/api/auth/me', payload).pipe(
      tap((profile) => {
        this._user.set(profile);
      }),
    );
  }

  syncUser(profile: UserProfile): void {
    if (this._user()?.id === profile.id) {
      this._user.set(profile);
    }
  }

  changePassword(payload: ChangePasswordPayload): Observable<MessageResponse> {
    return this.http.post<MessageResponse>('/api/auth/change-password', payload);
  }

  clearSession(): void {
    this._user.set(null);
    this._hydrated.set(true);
  }
}
