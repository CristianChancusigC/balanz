import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';

import { DebtDetail } from '../../core/models/finance.model';
import { DebtDetailPageComponent } from './debt-detail-page.component';

function makeDebtDetail(overrides: Partial<DebtDetail> = {}): DebtDetail {
  return {
    id: 'debt-1',
    expense_id: 'exp-1',
    expense_title: 'Almuerzo',
    expense_type: 'individual',
    expense_date: '2026-12-08',
    currency: 'USD',
    direction: 'i_owe',
    counterparty: {
      participant_id: 'p-1',
      kind: 'user',
      user_id: 'u-1',
      guest_id: null,
      display_name: 'Cristian',
      current_display_name: 'Cristian',
      is_guest_unlinked: false,
    },
    original_amount: '20.00',
    confirmed_paid: '0.00',
    pending_amount: '0.00',
    remaining_amount: '20.00',
    status: 'open',
    can_cancel_expense: false,
    created_at: '2026-12-08T12:00:00Z',
    settled_at: null,
    expense_description: null,
    created_by: 'u-1',
    cancelled_at: null,
    available_to_propose: '20.00',
    can_submit_payment: true,
    is_guest_external_payment_mode: false,
    payments: [],
    ...overrides,
  };
}

describe('DebtDetailPageComponent', () => {
  let httpMock: HttpTestingController;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [DebtDetailPageComponent],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { paramMap: convertToParamMap({ id: 'debt-1' }) } },
        },
      ],
    }).compileComponents();

    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('submits a partial payment as debtor and keeps remaining balance unchanged while pending', async () => {
    const fixture = TestBed.createComponent(DebtDetailPageComponent);
    fixture.detectChanges();

    const initialDebt = makeDebtDetail();
    httpMock.expectOne('/api/debts/debt-1').flush(initialDebt);
    await fixture.whenStable();
    fixture.detectChanges();

    const component = fixture.componentInstance as unknown as {
      paymentForm: { patchValue: (v: Record<string, string>) => void };
      onSubmitPayment: (d: DebtDetail) => void;
    };
    component.paymentForm.patchValue({ amount: '8.5', payment_method: 'transfer', note: 'Abono 1' });
    component.onSubmitPayment(initialDebt);

    const postReq = httpMock.expectOne('/api/debts/debt-1/payments');
    expect(postReq.request.method).toBe('POST');
    expect(postReq.request.body).toEqual({
      amount: '8.50',
      payment_method: 'transfer',
      note: 'Abono 1',
    });

    postReq.flush({
      payment: {
        id: 'pay-1',
        amount: '8.50',
        payment_method: 'transfer',
        note: 'Abono 1',
        status: 'pending',
        submitted_by: 'u-2',
        submitted_by_name: 'David',
        created_at: '2026-12-08T13:00:00Z',
        confirmed_by: null,
        confirmed_by_name: null,
        confirmed_at: null,
        rejection_note: null,
      },
      debt: makeDebtDetail({
        pending_amount: '8.50',
        available_to_propose: '11.50',
        payments: [
          {
            id: 'pay-1',
            amount: '8.50',
            payment_method: 'transfer',
            note: 'Abono 1',
            status: 'pending',
            submitted_by: 'u-2',
            submitted_by_name: 'David',
            created_at: '2026-12-08T13:00:00Z',
            confirmed_by: null,
            confirmed_by_name: null,
            confirmed_at: null,
            rejection_note: null,
          },
        ],
      }),
    });

    await fixture.whenStable();
    fixture.detectChanges();

    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain('Por confirmar');
    expect(text).toContain('USD 20.00');
    expect(text).toContain('USD 8.50');
  });

  it('confirms a pending payment as creditor and settles the debt at 100%', async () => {
    const fixture = TestBed.createComponent(DebtDetailPageComponent);
    fixture.detectChanges();

    httpMock.expectOne('/api/debts/debt-1').flush(
      makeDebtDetail({
        direction: 'owed_to_me',
        can_submit_payment: false,
        pending_amount: '20.00',
        available_to_propose: '0.00',
        payments: [
          {
            id: 'pay-9',
            amount: '20.00',
            payment_method: 'cash',
            note: null,
            status: 'pending',
            submitted_by: 'u-2',
            submitted_by_name: 'David',
            created_at: '2026-12-08T13:00:00Z',
            confirmed_by: null,
            confirmed_by_name: null,
            confirmed_at: null,
            rejection_note: null,
          },
        ],
      }),
    );

    await fixture.whenStable();
    fixture.detectChanges();

    const component = fixture.componentInstance as unknown as {
      onConfirmPayment: (id: string) => void;
    };
    component.onConfirmPayment('pay-9');

    const confirmReq = httpMock.expectOne('/api/payments/pay-9/confirm');
    expect(confirmReq.request.method).toBe('POST');
    confirmReq.flush({
      payment: {
        id: 'pay-9',
        amount: '20.00',
        payment_method: 'cash',
        note: null,
        status: 'confirmed',
        submitted_by: 'u-2',
        submitted_by_name: 'David',
        created_at: '2026-12-08T13:00:00Z',
        confirmed_by: 'u-1',
        confirmed_by_name: 'Cristian',
        confirmed_at: '2026-12-08T13:05:00Z',
        rejection_note: null,
      },
      debt: makeDebtDetail({
        direction: 'owed_to_me',
        confirmed_paid: '20.00',
        pending_amount: '0.00',
        remaining_amount: '0.00',
        available_to_propose: '0.00',
        status: 'settled',
        settled_at: '2026-12-08T13:05:00Z',
        can_submit_payment: false,
      }),
    });

    await fixture.whenStable();
    fixture.detectChanges();

    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain('Saldada');
    expect(text).toContain('100%');
  });

  it('edits expense title, amount, date, payer, and description inline when allowed', async () => {
    const fixture = TestBed.createComponent(DebtDetailPageComponent);
    fixture.detectChanges();

    const editableDebt = makeDebtDetail({
      direction: 'owed_to_me',
      can_edit_expense: true,
      can_edit_amount: true,
      expense_title: 'Almuerso',
      expense_description: 'Nota erronea',
    });
    httpMock.expectOne('/api/debts/debt-1').flush(editableDebt);
    await fixture.whenStable();
    fixture.detectChanges();

    const component = fixture.componentInstance as unknown as {
      toggleEditExpense: (d: DebtDetail) => void;
      editExpenseForm: {
        setValue: (v: {
          title: string;
          amount: string;
          expense_date: string;
          direction: 'owed_to_me' | 'i_owe';
          description: string;
        }) => void;
      };
      onSaveExpenseEdit: (d: DebtDetail) => void;
    };

    component.toggleEditExpense(editableDebt);
    fixture.detectChanges();

    component.editExpenseForm.setValue({
      title: '  Almuerzo corregido  ',
      amount: '25.5',
      expense_date: '2026-12-20',
      direction: 'i_owe',
      description: '  Menú del día  ',
    });
    component.onSaveExpenseEdit(editableDebt);

    const patchReq = httpMock.expectOne('/api/expenses/exp-1');
    expect(patchReq.request.method).toBe('PATCH');
    expect(patchReq.request.body).toEqual({
      title: 'Almuerzo corregido',
      description: 'Menú del día',
      expense_date: '2026-12-20',
      amount: '25.50',
      swap_payer: true,
    });

    patchReq.flush({
      id: 'exp-1',
      title: 'Almuerzo corregido',
      description: 'Menú del día',
      total_amount: '25.50',
      expense_date: '2026-12-20',
      updated_at: '2026-12-21T18:00:00Z',
    });

    httpMock.expectOne('/api/debts/debt-1').flush(
      makeDebtDetail({
        direction: 'i_owe',
        can_edit_expense: true,
        can_edit_amount: true,
        expense_title: 'Almuerzo corregido',
        expense_description: 'Menú del día',
        original_amount: '25.50',
        remaining_amount: '25.50',
        available_to_propose: '25.50',
        expense_date: '2026-12-20',
      }),
    );

    await fixture.whenStable();
    fixture.detectChanges();

    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain('Almuerzo corregido');
    expect(text).toContain('Menú del día');
    expect(text).toContain('USD 25.50');
    expect(text).toContain('Gasto actualizado correctamente.');
  });
});
