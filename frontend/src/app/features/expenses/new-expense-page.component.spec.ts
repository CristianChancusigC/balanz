import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { AuthService } from '../../core/services/auth.service';
import { NewExpensePageComponent } from './new-expense-page.component';

describe('NewExpensePageComponent', () => {
  let httpMock: HttpTestingController;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [NewExpensePageComponent],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: AuthService,
          useValue: {
            user: signal({
              id: 'u-1',
              email: 'cristian@balanz.local',
              username: 'cristian',
              display_name: 'Cristian',
              role: 'member',
              is_active: true,
              created_at: '2026-12-08T10:00:00Z',
            }),
          },
        },
      ],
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

  it('previews and confirms a group outing with total bill, single payer, and partial payments mode', async () => {
    const fixture = TestBed.createComponent(NewExpensePageComponent);
    fixture.detectChanges();

    httpMock.expectOne('/api/users/directory').flush({
      items: [{ id: 'u-2', username: 'david', display_name: 'David' }],
      total: 1,
    });
    httpMock.expectOne('/api/guests').flush({
      items: [
        {
          id: 'g-1',
          display_name: 'Mateo',
          created_by: 'u-1',
          linked_user_id: null,
          linked_user_username: null,
          linked_user_display_name: null,
          linked_at: null,
          created_at: '2026-12-08T12:00:00Z',
        },
      ],
      total: 1,
    });

    const component = fixture.componentInstance as unknown as {
      setMode: (m: 'individual' | 'group') => void;
      groupTitle: { set: (v: string) => void };
      groupDate: { set: (v: string) => void };
      groupTotalBill: { set: (v: string) => void };
      selectedGroupUserId: { set: (v: string) => void };
      selectedGroupGuestId: { set: (v: string) => void };
      addSelectedGroupUser: () => void;
      addSelectedGroupGuest: () => void;
      setGroupPaymentMode: (m: 'single' | 'multiple') => void;
      updateParticipantField: (
        index: number,
        field: 'paid_amount' | 'share_amount' | 'share_percentage',
        value: string,
      ) => void;
      assignRemainingToParticipant: (index: number) => void;
      onPreviewGroup: () => void;
      onConfirmGroupExpense: () => void;
    };

    component.setMode('group');
    component.groupTitle.set('Cena grupal');
    component.groupDate.set('2026-12-08');
    component.groupTotalBill.set('55');
    component.selectedGroupUserId.set('u-2');
    component.addSelectedGroupUser();
    component.selectedGroupGuestId.set('g-1');
    component.addSelectedGroupGuest();

    // Default single-payer mode assigns full USD 55.00 to self without editing rows
    component.onPreviewGroup();

    const previewReq = httpMock.expectOne('/api/expenses/group/preview');
    expect(previewReq.request.method).toBe('POST');
    expect(previewReq.request.body).toEqual({
      title: 'Cena grupal',
      description: null,
      currency: 'USD',
      expense_date: '2026-12-08',
      split_mode: 'equal',
      participants: [
        { kind: 'user', id: 'u-1', paid_amount: '55.00', share_amount: null, share_percentage: null },
        { kind: 'user', id: 'u-2', paid_amount: '0.00', share_amount: null, share_percentage: null },
        { kind: 'guest', id: 'g-1', paid_amount: '0.00', share_amount: null, share_percentage: null },
      ],
    });

    previewReq.flush({
      total_amount: '55.00',
      currency: 'USD',
      split_mode: 'equal',
      participants: [
        {
          participant_id: null,
          kind: 'user',
          user_id: 'u-1',
          guest_id: null,
          display_name: 'Cristian',
          current_display_name: 'Cristian',
          is_guest_unlinked: false,
          paid_amount: '55.00',
          share_amount: '18.34',
          balance: '36.66',
        },
        {
          participant_id: null,
          kind: 'user',
          user_id: 'u-2',
          guest_id: null,
          display_name: 'David',
          current_display_name: 'David',
          is_guest_unlinked: false,
          paid_amount: '0.00',
          share_amount: '18.33',
          balance: '-18.33',
        },
        {
          participant_id: null,
          kind: 'guest',
          user_id: null,
          guest_id: 'g-1',
          display_name: 'Mateo',
          current_display_name: 'Mateo',
          is_guest_unlinked: true,
          paid_amount: '0.00',
          share_amount: '18.33',
          balance: '-18.33',
        },
      ],
      transfers: [
        {
          debtor_kind: 'user',
          debtor_display_name: 'David',
          creditor_kind: 'user',
          creditor_display_name: 'Cristian',
          amount: '18.33',
        },
        {
          debtor_kind: 'guest',
          debtor_display_name: 'Mateo',
          creditor_kind: 'user',
          creditor_display_name: 'Cristian',
          amount: '18.33',
        },
      ],
    });

    await fixture.whenStable();
    fixture.detectChanges();

    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain('Vista previa de liquidación');
    expect(text).toContain('David');
    expect(text).toContain('Mateo');
    expect(text).toContain('USD 18.33');

    // Switch to multiple-payers mode and assign remaining delta cleanly
    component.setGroupPaymentMode('multiple');
    component.updateParticipantField(0, 'paid_amount', '35');
    component.assignRemainingToParticipant(1);
    component.onConfirmGroupExpense();

    const createReq = httpMock.expectOne('/api/expenses/group');
    expect(createReq.request.method).toBe('POST');
    expect(createReq.request.body.participants[0].paid_amount).toBe('35.00');
    expect(createReq.request.body.participants[1].paid_amount).toBe('20.00');
    createReq.flush({
      id: 'outing-99',
      title: 'Cena grupal',
      description: null,
      currency: 'USD',
      total_amount: '55.00',
      expense_date: '2026-12-08',
      status: 'posted',
      created_by: 'u-1',
      created_at: '2026-12-08T15:00:00Z',
      cancelled_at: null,
      can_cancel_expense: true,
      participants: [],
      debts: [],
    });
  });
});
