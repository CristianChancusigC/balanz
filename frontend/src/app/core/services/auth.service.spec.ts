import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { UserProfile } from '../models/user.model';
import { AuthService } from './auth.service';

const MOCK_ADMIN: UserProfile = {
  id: '11111111-1111-1111-1111-111111111111',
  email: 'admin@balanz.local',
  username: 'admin',
  display_name: 'Cristian Admin',
  role: 'admin',
  is_active: true,
  created_at: '2026-12-08T00:00:00Z',
};

describe('AuthService', () => {
  let service: AuthService;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(AuthService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('hydrates authenticated session from /api/auth/me without touching localStorage', () => {
    let resolved: UserProfile | null = null;
    service.ensureHydrated().subscribe((user) => {
      resolved = user;
    });

    const req = httpMock.expectOne('/api/auth/me');
    expect(req.request.method).toBe('GET');
    req.flush(MOCK_ADMIN);

    expect(resolved).toEqual(MOCK_ADMIN);
    expect(service.isAuthenticated()).toBe(true);
    expect(service.isAdmin()).toBe(true);
    expect(service.hydrated()).toBe(true);
    expect(localStorage.length).toBe(0);
  });

  it('handles 401 during hydration as unauthenticated', () => {
    let resolved: UserProfile | null | undefined = undefined;
    service.ensureHydrated().subscribe((user) => {
      resolved = user;
    });

    const req = httpMock.expectOne('/api/auth/me');
    req.flush({ detail: 'No autenticado' }, { status: 401, statusText: 'Unauthorized' });

    expect(resolved).toBeNull();
    expect(service.isAuthenticated()).toBe(false);
    expect(service.hydrated()).toBe(true);
  });

  it('updates signal on login and clears it on logout', () => {
    service.login({ identifier: 'admin', password: 'Password123!' }).subscribe();

    const loginReq = httpMock.expectOne('/api/auth/login');
    expect(loginReq.request.method).toBe('POST');
    loginReq.flush(MOCK_ADMIN);
    expect(service.user()?.username).toBe('admin');

    service.logout().subscribe();
    const logoutReq = httpMock.expectOne('/api/auth/logout');
    expect(logoutReq.request.method).toBe('POST');
    logoutReq.flush({ detail: 'Sesión cerrada' });

    expect(service.user()).toBeNull();
    expect(service.isAuthenticated()).toBe(false);
  });

  it('updates own profile via PATCH /api/auth/me and syncs signal', () => {
    service.login({ identifier: 'admin', password: 'Password123!' }).subscribe();
    httpMock.expectOne('/api/auth/login').flush(MOCK_ADMIN);

    const updated: UserProfile = {
      ...MOCK_ADMIN,
      display_name: 'Cristian Nuevo',
      username: 'cristian.nuevo',
    };

    service
      .updateProfile({ display_name: 'Cristian Nuevo', username: 'cristian.nuevo' })
      .subscribe();

    const patchReq = httpMock.expectOne('/api/auth/me');
    expect(patchReq.request.method).toBe('PATCH');
    expect(patchReq.request.body).toEqual({
      display_name: 'Cristian Nuevo',
      username: 'cristian.nuevo',
    });
    patchReq.flush(updated);

    expect(service.user()?.display_name).toBe('Cristian Nuevo');
    expect(service.user()?.username).toBe('cristian.nuevo');
  });
});
