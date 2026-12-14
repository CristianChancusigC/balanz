import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { UserProfile } from '../../core/models/user.model';
import { AuthService } from '../../core/services/auth.service';
import { ProfilePageComponent } from './profile-page.component';

const MOCK_USER: UserProfile = {
  id: '11111111-1111-1111-1111-111111111111',
  email: 'cristian@balanz.local',
  username: 'cristian',
  display_name: 'Cristian',
  role: 'admin',
  is_active: true,
  created_at: '2026-12-08T00:00:00Z',
};

describe('ProfilePageComponent', () => {
  let httpMock: HttpTestingController;
  let authService: AuthService;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ProfilePageComponent],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    }).compileComponents();

    httpMock = TestBed.inject(HttpTestingController);
    authService = TestBed.inject(AuthService);

    authService.login({ identifier: 'cristian', password: 'Password123!' }).subscribe();
    httpMock.expectOne('/api/auth/login').flush(MOCK_USER);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('prepopulates display_name and username and submits PATCH /api/auth/me', () => {
    const fixture = TestBed.createComponent(ProfilePageComponent);
    fixture.detectChanges();

    const component = fixture.componentInstance as unknown as {
      profileForm: { setValue: (v: { display_name: string; username: string }) => void };
      onUpdateProfile: () => void;
    };

    component.profileForm.setValue({
      display_name: '  Cristian C.  ',
      username: ' @Cristian.Dev ',
    });
    component.onUpdateProfile();

    const req = httpMock.expectOne('/api/auth/me');
    expect(req.request.method).toBe('PATCH');
    expect(req.request.body).toEqual({
      display_name: 'Cristian C.',
      username: 'cristian.dev',
    });

    req.flush({
      ...MOCK_USER,
      display_name: 'Cristian C.',
      username: 'cristian.dev',
    });
    fixture.detectChanges();

    expect(authService.user()?.display_name).toBe('Cristian C.');
    expect(authService.user()?.username).toBe('cristian.dev');
    expect(fixture.nativeElement.textContent).toContain('Perfil actualizado correctamente');
  });

  it('shows conflict error when username is already taken', () => {
    const fixture = TestBed.createComponent(ProfilePageComponent);
    fixture.detectChanges();

    const component = fixture.componentInstance as unknown as {
      profileForm: { setValue: (v: { display_name: string; username: string }) => void };
      onUpdateProfile: () => void;
    };

    component.profileForm.setValue({
      display_name: 'Cristian',
      username: 'karen',
    });
    component.onUpdateProfile();

    const req = httpMock.expectOne('/api/auth/me');
    req.flush(
      { detail: 'El nombre de usuario ya está en uso por otra cuenta' },
      { status: 409, statusText: 'Conflict' },
    );
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain(
      'El nombre de usuario ya está en uso por otra cuenta',
    );
  });
});
