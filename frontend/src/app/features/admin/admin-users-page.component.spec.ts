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

  it('allows admin to edit display_name, username, and email inline', () => {
    const fixture = TestBed.createComponent(AdminUsersPageComponent);
    fixture.detectChanges();
    flushInitialLoads();
    fixture.detectChanges();

    const component = fixture.componentInstance as unknown as {
      openEditUser: (user: UserProfile) => void;
      editForm: {
        patchValue: (v: {
          display_name?: string;
          username?: string;
          email?: string;
          role?: 'admin' | 'manager' | 'member';
        }) => void;
      };
      onConfirmEdit: (user: UserProfile) => void;
    };

    component.openEditUser(MOCK_MEMBER);
    component.editForm.patchValue({
      display_name: 'Karen Editada',
      username: ' @Karen.New ',
      email: ' Karen.Real@Balanz.Local ',
      role: 'manager',
    });
    component.onConfirmEdit(MOCK_MEMBER);

    const patchReq = httpMock.expectOne(`/api/admin/users/${MOCK_MEMBER.id}`);
    expect(patchReq.request.method).toBe('PATCH');
    expect(patchReq.request.body).toEqual({
      display_name: 'Karen Editada',
      username: 'karen.new',
      email: 'karen.real@balanz.local',
      role: 'manager',
    });

    const updatedMember: UserProfile = {
      ...MOCK_MEMBER,
      display_name: 'Karen Editada',
      username: 'karen.new',
      email: 'karen.real@balanz.local',
      role: 'manager',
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

  it('opens 3-dot submenu and concise confirmation modal before deleting a user', () => {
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

    // Opens concise delete confirmation pop-up
    component.openDeleteModal(MOCK_MEMBER);
    fixture.detectChanges();
    const dialog = fixture.nativeElement.querySelector('[role="dialog"]');
    expect(dialog).not.toBeNull();
    expect(dialog.textContent).toContain('Eliminar cuenta');
    expect(dialog.textContent).toContain('¿Deseas eliminar esta cuenta permanentemente?');

    // Case 1: 409 Conflict shows short error inside modal with option to deactivate instead
    component.onConfirmDelete(MOCK_MEMBER);
    const conflictReq = httpMock.expectOne(`/api/admin/users/${MOCK_MEMBER.id}`);
    expect(conflictReq.request.method).toBe('DELETE');
    conflictReq.flush(
      {
        detail:
          'No se puede eliminar porque este usuario ya tiene registros asociados. Puedes desactivarlo en su lugar.',
      },
      { status: 409, statusText: 'Conflict' },
    );
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Desactivar en su lugar');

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

  it('restricts manager menu to member password reset and hides admin actions', () => {
    const mockManager: UserProfile = {
      id: '33333333-3333-3333-3333-333333333333',
      email: 'gestor@balanz.local',
      username: 'gestor',
      display_name: 'Gestor Equipo',
      role: 'manager',
      is_active: true,
      created_at: '2026-12-10T00:00:00Z',
    };

    authService.login({ identifier: 'gestor', password: 'Password123!' }).subscribe();
    httpMock.expectOne('/api/auth/login').flush(mockManager);

    const fixture = TestBed.createComponent(AdminUsersPageComponent);
    fixture.detectChanges();
    flushInitialLoads([MOCK_ADMIN, mockManager, MOCK_MEMBER]);
    fixture.detectChanges();

    const component = fixture.componentInstance as unknown as {
      canOpenActionsMenu: (user: UserProfile) => boolean;
      toggleUserMenu: (userId: string) => void;
    };

    expect(component.canOpenActionsMenu(MOCK_ADMIN)).toBe(false);
    expect(component.canOpenActionsMenu(mockManager)).toBe(false);
    expect(component.canOpenActionsMenu(MOCK_MEMBER)).toBe(true);

    component.toggleUserMenu(MOCK_MEMBER.id);
    fixture.detectChanges();
    const menuText = fixture.nativeElement.querySelector('[role="menu"]')?.textContent ?? '';
    expect(menuText).toContain('Restablecer clave');
    expect(menuText).not.toContain('Editar cuenta');
    expect(menuText).not.toContain('Eliminar cuenta');
    expect(menuText).not.toContain('Desactivar cuenta');
  });
});
