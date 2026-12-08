import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { NewExpensePageComponent } from './new-expense-page.component';

describe('NewExpensePageComponent', () => {
  let httpMock: HttpTestingController;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [NewExpensePageComponent],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();

    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('loads directory and guests, creates inline guest, and submits individual expense', async () => {
    const fixture = TestBed.createComponent(NewExpensePageComponent);
    fixture.detectChanges();

    httpMock.expectOne('/api/users/directory').flush({ items: [], total: 0 });
    httpMock.expectOne('/api/guests').flush({ items: [], total: 0 });

    const component = fixture.componentInstance as unknown as {
      setCounterpartyType: (t: 'user' | 'guest') => void;
      newGuestName: { set: (v: string) => void };
      onQuickCreateGuest: () => void;
      form: {
        patchValue: (v: Record<string, string>) => void;
      };
      onSubmit: () => void;
    };

    component.setCounterpartyType('guest');
    component.newGuestName.set('Carlos Invitado');
    component.onQuickCreateGuest();

    const guestReq = httpMock.expectOne('/api/guests');
    expect(guestReq.request.method).toBe('POST');
    expect(guestReq.request.body).toEqual({ display_name: 'Carlos Invitado' });
    guestReq.flush({
      id: 'guest-123',
      display_name: 'Carlos Invitado',
      created_by: 'u-1',
      linked_user_id: null,
      linked_user_username: null,
      linked_user_display_name: null,
      linked_at: null,
      created_at: '2026-12-08T12:00:00Z',
    });

    component.form.patchValue({
      amount: '12.5',
      title: 'Almuerzo',
      expense_date: '2026-12-08',
    });
    component.onSubmit();

    const expReq = httpMock.expectOne('/api/expenses/individual');
    expect(expReq.request.method).toBe('POST');
    expect(expReq.request.body).toEqual({
      title: 'Almuerzo',
      description: null,
      amount: '12.50',
      currency: 'USD',
      expense_date: '2026-12-08',
      counterparty_type: 'guest',
      counterparty_id: 'guest-123',
      payer: 'me',
    });
    expReq.flush({
      expense_id: 'exp-1',
      status: 'posted',
      debt: { id: 'debt-1' },
    });
  });
});
