import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { DashboardPageComponent } from './dashboard-page.component';

describe('DashboardPageComponent', () => {
  let httpMock: HttpTestingController;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [DashboardPageComponent],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();

    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('loads dashboard totals and renders recent debts', async () => {
    const fixture = TestBed.createComponent(DashboardPageComponent);
    fixture.detectChanges();

    const req = httpMock.expectOne('/api/dashboard');
    expect(req.request.method).toBe('GET');
    req.flush({
      currency: 'USD',
      owed_to_me_total: '15.00',
      i_owe_total: '4.50',
      net_balance: '10.50',
      pending_confirmations_count: 1,
      open_debts_count: 2,
      recent_debts: [
        {
          id: 'debt-1',
          expense_id: 'exp-1',
          expense_title: 'Almuerzo',
          expense_type: 'individual',
          expense_date: '2026-12-08',
          currency: 'USD',
          direction: 'owed_to_me',
          counterparty: {
            participant_id: 'p-2',
            kind: 'guest',
            user_id: null,
            guest_id: 'g-1',
            display_name: 'Mateo',
            current_display_name: 'Mateo',
            is_guest_unlinked: true,
          },
          original_amount: '15.00',
          confirmed_paid: '0.00',
          pending_amount: '0.00',
          remaining_amount: '15.00',
          status: 'open',
          can_cancel_expense: true,
          created_at: '2026-12-08T12:00:00Z',
          settled_at: null,
        },
      ],
      people_balances: [
        {
          person_key: 'guest:g-1',
          display_name: 'Mateo',
          is_guest_unlinked: true,
          owed_to_me: '15.00',
          i_owe: '0.00',
          net_balance: '15.00',
          open_debts_count: 1,
        },
        {
          person_key: 'user:u-3',
          display_name: 'Sofía',
          is_guest_unlinked: false,
          owed_to_me: '0.00',
          i_owe: '4.50',
          net_balance: '-4.50',
          open_debts_count: 1,
        },
      ],
    });

    const pendingReq = httpMock.expectOne('/api/payments/pending-confirmations');
    expect(pendingReq.request.method).toBe('GET');
    pendingReq.flush({ items: [], total: 0 });

    const pendingOffsetsReq = httpMock.expectOne('/api/offsets/pending-confirmations');
    expect(pendingOffsetsReq.request.method).toBe('GET');
    pendingOffsetsReq.flush({ items: [], total: 0 });

    await fixture.whenStable();
    fixture.detectChanges();

    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain('USD 15.00');
    expect(text).toContain('USD 4.50');
    expect(text).toContain('Almuerzo');
    expect(text).toContain('Mateo');
    expect(text).toContain('Sofía');
    expect(text).toContain('Invitado');

    const comp = fixture.componentInstance as unknown as {
      peopleFilter: { set: (v: 'all' | 'owed_to_me' | 'i_owe') => void };
      filteredPeopleBalances: () => { display_name: string }[];
    };
    comp.peopleFilter.set('i_owe');
    expect(comp.filteredPeopleBalances().map((p) => p.display_name)).toEqual(['Sofía']);
    comp.peopleFilter.set('owed_to_me');
    expect(comp.filteredPeopleBalances().map((p) => p.display_name)).toEqual(['Mateo']);

    // Toggle balance privacy mode: masks only Te deben / Debes totals, keeping movements visible
    const eyeBtn = (fixture.nativeElement as HTMLElement).querySelector(
      'button[aria-label="Ocultar montos"]',
    ) as HTMLButtonElement | null;
    expect(eyeBtn).not.toBeNull();
    eyeBtn?.click();
    fixture.detectChanges();

    const summaryCardsText =
      (fixture.nativeElement as HTMLElement).querySelector('section[aria-label="Resumen de saldos"]')
        ?.textContent ?? '';
    expect(summaryCardsText).toContain('USD ****.**');
    expect(summaryCardsText).not.toContain('USD 15.00');
    expect(summaryCardsText).not.toContain('USD 4.50');

    const recentSectionText =
      (fixture.nativeElement as HTMLElement).querySelector(
        'section[aria-label="Movimientos recientes"]',
      )?.textContent ?? '';
    expect(recentSectionText).toContain('USD 15.00');

    // Restore visibility for clean test isolation
    const showBtn = (fixture.nativeElement as HTMLElement).querySelector(
      'button[aria-label="Mostrar montos"]',
    ) as HTMLButtonElement | null;
    showBtn?.click();
    fixture.detectChanges();
    const visibleSummaryText =
      (fixture.nativeElement as HTMLElement).querySelector('section[aria-label="Resumen de saldos"]')
        ?.textContent ?? '';
    expect(visibleSummaryText).toContain('USD 15.00');
  });

  it('submits a bulk payment from person card modal and confirms multiple pending payments at once', async () => {
    const fixture = TestBed.createComponent(DashboardPageComponent);
    fixture.detectChanges();

    const flushDashboard = (pendingCount = 2) => {
      httpMock.expectOne('/api/dashboard').flush({
        currency: 'USD',
        owed_to_me_total: '0.00',
        i_owe_total: '23.50',
        net_balance: '-23.50',
        pending_confirmations_count: pendingCount,
        open_debts_count: 2,
        recent_debts: [],
        people_balances: [
          {
            person_key: 'user:u-9',
            display_name: 'Karen',
            is_guest_unlinked: false,
            owed_to_me: '0.00',
            i_owe: '23.50',
            net_balance: '-23.50',
            open_debts_count: 2,
          },
        ],
      });
      httpMock.expectOne('/api/payments/pending-confirmations').flush({
        items:
          pendingCount === 0
            ? []
            : [
                {
                  payment_id: 'pay-1',
                  debt_id: 'd-10',
                  expense_id: 'e-10',
                  expense_title: 'Café',
                  currency: 'USD',
                  amount: '5.00',
                  payment_method: 'transfer',
                  note: null,
                  submitted_by: 'u-5',
                  submitted_by_name: 'David',
                  debtor_name: 'David',
                  debt_original_amount: '5.00',
                  debt_remaining_amount: '5.00',
                  created_at: '2026-12-21T12:00:00Z',
                },
                {
                  payment_id: 'pay-2',
                  debt_id: 'd-11',
                  expense_id: 'e-11',
                  expense_title: 'Cena',
                  currency: 'USD',
                  amount: '10.00',
                  payment_method: 'transfer',
                  note: null,
                  submitted_by: 'u-5',
                  submitted_by_name: 'David',
                  debtor_name: 'David',
                  debt_original_amount: '10.00',
                  debt_remaining_amount: '10.00',
                  created_at: '2026-12-21T12:05:00Z',
                },
              ],
        total: pendingCount,
      });
      httpMock.expectOne('/api/offsets/pending-confirmations').flush({ items: [], total: 0 });
    };

    flushDashboard(2);
    await fixture.whenStable();
    fixture.detectChanges();

    const comp = fixture.componentInstance as unknown as {
      openBulkPaymentModal: (
        p: {
          person_key: string;
          display_name: string;
          is_guest_unlinked: boolean;
          owed_to_me: string;
          i_owe: string;
          net_balance: string;
          open_debts_count: number;
        },
        dir: 'i_owe' | 'owed_to_me',
        curr: string,
      ) => void;
      bulkModal: () => unknown;
      bulkSortMode: { set: (m: 'amount_desc' | 'amount_asc' | 'date_asc' | 'date_desc') => void };
      sortedBulkEligibleDebts: () => { id: string }[];
      toggleBulkDebtSelection: (id: string) => void;
      onSubmitBulkPayment: (t: unknown) => void;
      onConfirmAllPending: () => void;
    };

    comp.openBulkPaymentModal(
      {
        person_key: 'user:u-9',
        display_name: 'Karen',
        is_guest_unlinked: false,
        owed_to_me: '0.00',
        i_owe: '23.50',
        net_balance: '-23.50',
        open_debts_count: 2,
      },
      'i_owe',
      'USD',
    );

    httpMock.expectOne('/api/debts?direction=i_owe&status=open').flush({
      items: [
        {
          id: 'd-1',
          expense_id: 'e-1',
          expense_title: 'Almuerzo 1',
          expense_type: 'individual',
          expense_date: '2026-12-10',
          currency: 'USD',
          direction: 'i_owe',
          counterparty: {
            participant_id: 'p-9',
            kind: 'user',
            user_id: 'u-9',
            guest_id: null,
            display_name: 'Karen',
            current_display_name: 'Karen',
            is_guest_unlinked: false,
          },
          original_amount: '10.00',
          confirmed_paid: '0.00',
          pending_amount: '0.00',
          remaining_amount: '10.00',
          status: 'open',
          can_cancel_expense: false,
          created_at: '2026-12-10T10:00:00Z',
          settled_at: null,
        },
        {
          id: 'd-2',
          expense_id: 'e-2',
          expense_title: 'Almuerzo 2',
          expense_type: 'individual',
          expense_date: '2026-12-11',
          currency: 'USD',
          direction: 'i_owe',
          counterparty: {
            participant_id: 'p-9b',
            kind: 'user',
            user_id: 'u-9',
            guest_id: null,
            display_name: 'Karen',
            current_display_name: 'Karen',
            is_guest_unlinked: false,
          },
          original_amount: '13.50',
          confirmed_paid: '0.00',
          pending_amount: '0.00',
          remaining_amount: '13.50',
          status: 'open',
          can_cancel_expense: false,
          created_at: '2026-12-11T10:00:00Z',
          settled_at: null,
        },
      ],
      total: 2,
    });
    fixture.detectChanges();

    // Default sort is highest amount first (d-2 = 13.50 before d-1 = 10.00)
    expect(comp.sortedBulkEligibleDebts().map((d) => d.id)).toEqual(['d-2', 'd-1']);
    comp.bulkSortMode.set('amount_asc');
    expect(comp.sortedBulkEligibleDebts().map((d) => d.id)).toEqual(['d-1', 'd-2']);
    comp.bulkSortMode.set('amount_desc');

    // Deselect d-1 so only d-2 (13.50) is paid
    comp.toggleBulkDebtSelection('d-1');
    fixture.detectChanges();

    comp.onSubmitBulkPayment(comp.bulkModal());
    const bulkReq = httpMock.expectOne('/api/payments/bulk');
    expect(bulkReq.request.method).toBe('POST');
    expect(bulkReq.request.body).toEqual({
      counterparty_kind: 'user',
      counterparty_id: 'u-9',
      direction: 'i_owe',
      payment_method: 'transfer',
      amount: '13.50',
      note: null,
      debt_ids: ['d-2'],
    });
    bulkReq.flush({
      total_amount: '13.50',
      currency: 'USD',
      payments_count: 1,
      settled_debts_count: 0,
      status: 'pending',
      items: [],
    });
    flushDashboard(2);
    fixture.detectChanges();

    // Bulk confirm pending payments
    comp.onConfirmAllPending();
    const confirmAllReq = httpMock.expectOne('/api/payments/confirm-bulk');
    expect(confirmAllReq.request.method).toBe('POST');
    expect(confirmAllReq.request.body).toEqual({ payment_ids: ['pay-1', 'pay-2'] });
    confirmAllReq.flush({
      confirmed_count: 2,
      settled_debts_count: 2,
      total_amount: '15.00',
      currency: 'USD',
    });
    flushDashboard(0);
    fixture.detectChanges();

    expect((fixture.nativeElement as HTMLElement).textContent).toContain('Se confirmaron 2 abonos');
  });
});
