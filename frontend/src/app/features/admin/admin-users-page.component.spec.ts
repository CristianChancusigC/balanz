import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { UserProfile } from '../../core/models/user.model';
import { AuthService } from '../../core/services/auth.service';
import { AdminUsersPageComponent } from './admin-users-page.component';

const MOCK_ADMIN: UserProfile = {
  id: '11111111-1111-1111-1111-111111111111',
  email: 'admin@balanz.local',
  username: 'admin',
  display_name: 'Admin Principal',
  role: 'admin',
  is_active: true,
  created_at: '2026-12-08T00:00:00Z',
};

const MOCK_MEMBER: UserProfile = {
  id: '22222222-2222-2222-2222-222222222222',
  email: 'karen@balanz.local',
  username: 'karen',
  display_name: 'Karen',
  role: 'member',
  is_active: true,
  created_at: '2026-12-09T00:00:00Z',
};

describe('AdminUsersPageComponent', () => {
  let httpMock: HttpTestingController;
  let authService: AuthService;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [AdminUsersPageComponent],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();

    httpMock = TestBed.inject(HttpTestingController);
    authService = TestBed.inject(AuthService);

    authService.login({ identifier: 'admin', password: 'Password123!' }).subscribe();
    httpMock.expectOne('/api/auth/login').flush(MOCK_ADMIN);
  });

  afterEach(() => {
    httpMock.verify();
  });

  function flushInitialLoads(users: UserProfile[] = [MOCK_ADMIN, MOCK_MEMBER]): void {
    httpMock.expectOne('/api/admin/users').flush({ items: users, total: users.length });
    httpMock
      .expectOne('/api/admin/users?is_active=true')
      .flush({ items: users.filter((u) => u.is_active), total: users.length });
    httpMock.expectOne('/api/guests').flush({ items: [], total: 0 });
  }

  it('allows admin to edit display_name and username inline', () => {
    const fixture = TestBed.createComponent(AdminUsersPageComponent);
    fixture.detectChanges();
    flushInitialLoads();
    fixture.detectChanges();

    const component = fixture.componentInstance as unknown as {
      openEditUser: (user: UserProfile) => void;
      editForm: {
        patchValue: (v: { display_name?: string; username?: string; role?: 'admin' | 'member' }) => void;
      };
      onConfirmEdit: (user: UserProfile) => void;
    };

    component.openEditUser(MOCK_MEMBER);
    component.editForm.patchValue({
      display_name: 'Karen Editada',
      username: ' @Karen.New ',
    });
    component.onConfirmEdit(MOCK_MEMBER);

    const patchReq = httpMock.expectOne(`/api/admin/users/${MOCK_MEMBER.id}`);
    expect(patchReq.request.method).toBe('PATCH');
    expect(patchReq.request.body).toEqual({
      display_name: 'Karen Editada',
      username: 'karen.new',
      role: 'member',
    });

    const updatedMember: UserProfile = {
      ...MOCK_MEMBER,
      display_name: 'Karen Editada',
      username: 'karen.new',
    };
    patchReq.flush(updatedMember);

    httpMock
      .expectOne('/api/admin/users')
      .flush({ items: [MOCK_ADMIN, updatedMember], total: 2 });
    httpMock
      .expectOne('/api/admin/users?is_active=true')
      .flush({ items: [MOCK_ADMIN, updatedMember], total: 2 });
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('Cuenta @karen.new actualizada');
  });

  it('opens 3-dot submenu and confirmation modal before deleting a user', () => {
    const fixture = TestBed.createComponent(AdminUsersPageComponent);
    fixture.detectChanges();
    flushInitialLoads();
    fixture.detectChanges();

    const component = fixture.componentInstance as unknown as {
      toggleUserMenu: (userId: string) => void;
      openDeleteModal: (user: UserProfile) => void;
      onConfirmDelete: (user: UserProfile) => void;
    };

    // Opens 3-dot menu and exposes iconized submenu items
    component.toggleUserMenu(MOCK_MEMBER.id);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Editar cuenta');
    expect(fixture.nativeElement.textContent).toContain('Restablecer clave');
    expect(fixture.nativeElement.textContent).toContain('Desactivar cuenta');
    expect(fixture.nativeElement.textContent).toContain('Eliminar cuenta');

    // Opens delete confirmation pop-up with important guidance
    component.openDeleteModal(MOCK_MEMBER);
    fixture.detectChanges();
    const dialog = fixture.nativeElement.querySelector('[role="dialog"]');
    expect(dialog).not.toBeNull();
    expect(dialog.textContent).toContain('Eliminar cuenta permanentemente');
    expect(dialog.textContent).toContain('Lo que debes saber');
    expect(dialog.textContent).toContain('irreversible');

    // Case 1: 409 Conflict shows error inside modal with option to deactivate instead
    component.onConfirmDelete(MOCK_MEMBER);
    const conflictReq = httpMock.expectOne(`/api/admin/users/${MOCK_MEMBER.id}`);
    expect(conflictReq.request.method).toBe('DELETE');
    conflictReq.flush(
      {
        detail:
          'Este usuario tiene movimientos o registros asociados y no se puede eliminar. Puedes desactivarlo para revocar su acceso conservando el historial.',
      },
      { status: 409, statusText: 'Conflict' },
    );
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Desactivar cuenta en su lugar');

    // Case 2: 204 No Content deletes user and closes modal
    component.onConfirmDelete(MOCK_MEMBER);
    const okReq = httpMock.expectOne(`/api/admin/users/${MOCK_MEMBER.id}`);
    expect(okReq.request.method).toBe('DELETE');
    okReq.flush(null, { status: 204, statusText: 'No Content' });

    httpMock.expectOne('/api/admin/users').flush({ items: [MOCK_ADMIN], total: 1 });
    httpMock.expectOne('/api/admin/users?is_active=true').flush({ items: [MOCK_ADMIN], total: 1 });
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('[role="dialog"]')).toBeNull();
    expect(fixture.nativeElement.textContent).toContain('Cuenta @karen eliminada permanentemente.');
  });
});
