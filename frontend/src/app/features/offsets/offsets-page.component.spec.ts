import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { OffsetsPageComponent } from './offsets-page.component';

describe('OffsetsPageComponent', () => {
  let httpMock: HttpTestingController;

  beforeEach(async () => {
    localStorage.removeItem('balanz_hide_balances');
    await TestBed.configureTestingModule({
      imports: [OffsetsPageComponent],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();

    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('loads candidates, previews FIFO offset, submits proposal, and confirms pending offset', async () => {
    const fixture = TestBed.createComponent(OffsetsPageComponent);
    fixture.detectChanges();

    const candidate = {
      counterparty_kind: 'user' as const,
      counterparty_id: 'u-karen',
      display_name: 'Karen',
      is_guest_unlinked: false,
      currency: 'USD',
      owed_to_me_available: '100.00',
      i_owe_available: '80.00',
      max_offset_amount: '80.00',
      owed_to_me_debts: [
        {
          debt_id: 'd-karen',
          expense_id: 'e-1',
          expense_title: 'Concierto',
          expense_date: '2026-12-01',
          original_amount: '100.00',
          remaining_amount: '100.00',
          available_amount: '100.00',
        },
      ],
      i_owe_debts: [
        {
          debt_id: 'd-mine-1',
          expense_id: 'e-2',
          expense_title: 'Almuerzo',
          expense_date: '2026-12-02',
          original_amount: '20.00',
          remaining_amount: '20.00',
          available_amount: '20.00',
        },
        {
          debt_id: 'd-mine-2',
          expense_id: 'e-3',
          expense_title: 'Supermercado',
          expense_date: '2026-12-03',
          original_amount: '60.00',
          remaining_amount: '60.00',
          available_amount: '60.00',
        },
      ],
    };

    httpMock.expectOne('/api/offsets/candidates').flush({ items: [candidate], total: 1 });
    httpMock.expectOne('/api/offsets/pending-confirmations').flush({ items: [], total: 0 });
    httpMock.expectOne('/api/offsets').flush({ items: [], total: 0 });

    const comp = fixture.componentInstance as unknown as {
      selectCandidate: (c: typeof candidate) => void;
      onSubmitOffset: () => void;
    };

    comp.selectCandidate(candidate);

    const prevReq = httpMock.expectOne('/api/offsets/preview');
    expect(prevReq.request.method).toBe('POST');
    expect(prevReq.request.body).toEqual({
      counterparty_kind: 'user',
      counterparty_id: 'u-karen',
      owed_to_me_debt_ids: ['d-karen'],
      i_owe_debt_ids: ['d-mine-1', 'd-mine-2'],
    });

    prevReq.flush({
      counterparty_kind: 'user',
      counterparty_id: 'u-karen',
      counterparty_display_name: 'Karen',
      is_guest_unlinked: false,
      requires_confirmation: true,
      currency: 'USD',
      offset_amount: '80.00',
      owed_to_me_allocations: [
        {
          debt_id: 'd-karen',
          expense_id: 'e-1',
          expense_title: 'Concierto',
          expense_date: '2026-12-01',
          remaining_before: '100.00',
          offset_amount: '80.00',
          remaining_after: '20.00',
          will_settle: false,
        },
      ],
      i_owe_allocations: [
        {
          debt_id: 'd-mine-1',
          expense_id: 'e-2',
          expense_title: 'Almuerzo',
          expense_date: '2026-12-02',
          remaining_before: '20.00',
          offset_amount: '20.00',
          remaining_after: '0.00',
          will_settle: true,
        },
        {
          debt_id: 'd-mine-2',
          expense_id: 'e-3',
          expense_title: 'Supermercado',
          expense_date: '2026-12-03',
          remaining_before: '60.00',
          offset_amount: '60.00',
          remaining_after: '0.00',
          will_settle: true,
        },
      ],
      summary_before: { owed_to_me: '100.00', i_owe: '80.00' },
      summary_after: { owed_to_me: '20.00', i_owe: '0.00' },
    });

    await fixture.whenStable();
    fixture.detectChanges();

    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain('Vista previa del cuadre');
    expect(text).toContain('USD 80.00');
    expect(text).toContain('Concierto');
    expect(text).toContain('Saldada');

    comp.onSubmitOffset();
    const postReq = httpMock.expectOne('/api/offsets');
    expect(postReq.request.method).toBe('POST');
    postReq.flush({
      id: 'off-1',
      status: 'pending',
      currency: 'USD',
      total_amount: '80.00',
      proposer_user_id: 'u-1',
      proposer_name: 'Cristian',
      counterparty_display_name: 'Karen',
      is_guest_unlinked: false,
      is_proposer: true,
      can_confirm: false,
      can_reject: false,
      can_cancel: true,
      note: null,
      rejection_note: null,
      created_at: '2026-12-08T19:00:00Z',
      resolved_at: null,
      owed_to_me_items: [],
      i_owe_items: [],
    });

    // Reload after create
    httpMock.expectOne('/api/offsets/candidates').flush({ items: [], total: 0 });
    httpMock.expectOne('/api/offsets/pending-confirmations').flush({ items: [], total: 0 });
    httpMock.expectOne('/api/offsets').flush({ items: [], total: 0 });
  });
});
