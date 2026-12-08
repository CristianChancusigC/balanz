import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';

import { GroupOutingDetail } from '../../core/models/finance.model';
import { OutingDetailPageComponent } from './outing-detail-page.component';

function makeOutingDetail(overrides: Partial<GroupOutingDetail> = {}): GroupOutingDetail {
  return {
    id: 'outing-1',
    title: 'Pizza de viernes',
    description: 'Cena en equipo',
    currency: 'USD',
    total_amount: '60.00',
    expense_date: '2026-12-08',
    status: 'posted',
    created_by: 'u-1',
    created_at: '2026-12-08T20:00:00Z',
    cancelled_at: null,
    can_cancel_expense: true,
    participants: [
      {
        participant_id: 'ep-1',
        kind: 'user',
        user_id: 'u-1',
        guest_id: null,
        display_name: 'Cristian',
        current_display_name: 'Cristian',
        is_guest_unlinked: false,
        paid_amount: '40.00',
        share_amount: '20.00',
        balance: '20.00',
      },
      {
        participant_id: 'ep-2',
        kind: 'user',
        user_id: 'u-2',
        guest_id: null,
        display_name: 'David',
        current_display_name: 'David',
        is_guest_unlinked: false,
        paid_amount: '20.00',
        share_amount: '20.00',
        balance: '0.00',
      },
      {
        participant_id: 'ep-3',
        kind: 'guest',
        user_id: null,
        guest_id: 'g-1',
        display_name: 'Mateo',
        current_display_name: 'Mateo',
        is_guest_unlinked: true,
        paid_amount: '0.00',
        share_amount: '20.00',
        balance: '-20.00',
      },
    ],
    debts: [
      {
        id: 'debt-10',
        debtor_display_name: 'Mateo',
        debtor_is_guest_unlinked: true,
        creditor_display_name: 'Cristian',
        creditor_is_guest_unlinked: false,
        original_amount: '20.00',
        confirmed_paid: '0.00',
        pending_amount: '0.00',
        remaining_amount: '20.00',
        status: 'open',
        is_involving_me: true,
        my_direction: 'owed_to_me',
      },
      {
        id: 'debt-11',
        debtor_display_name: 'David',
        debtor_is_guest_unlinked: false,
        creditor_display_name: 'Sofía',
        creditor_is_guest_unlinked: false,
        original_amount: '5.00',
        confirmed_paid: '0.00',
        pending_amount: '0.00',
        remaining_amount: '5.00',
        status: 'open',
        is_involving_me: false,
        my_direction: null,
      },
    ],
    ...overrides,
  };
}

describe('OutingDetailPageComponent', () => {
  let httpMock: HttpTestingController;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [OutingDetailPageComponent],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { paramMap: convertToParamMap({ id: 'outing-1' }) } },
        },
      ],
    }).compileComponents();

    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('renders outing breakdown, links only debts involving the current user, and supports cancellation', async () => {
    const fixture = TestBed.createComponent(OutingDetailPageComponent);
    fixture.detectChanges();

    httpMock.expectOne('/api/expenses/group/outing-1').flush(makeOutingDetail());
    await fixture.whenStable();
    fixture.detectChanges();

    const host = fixture.nativeElement as HTMLElement;
    const text = host.textContent ?? '';
    expect(text).toContain('Pizza de viernes');
    expect(text).toContain('USD 60.00');
    expect(text).toContain('Mateo');
    expect(text).toContain('Invitado');

    const debtLinks = Array.from(host.querySelectorAll('a')).filter((a) =>
      (a.textContent ?? '').includes('Ver deuda / abonos'),
    );
    expect(debtLinks.length).toBe(1);

    const component = fixture.componentInstance as unknown as {
      onConfirmCancel: (id: string) => void;
    };
    component.onConfirmCancel('outing-1');

    const cancelReq = httpMock.expectOne('/api/expenses/outing-1/cancel');
    expect(cancelReq.request.method).toBe('POST');
    cancelReq.flush({ detail: 'Gasto cancelado correctamente' });

    httpMock.expectOne('/api/expenses/group/outing-1').flush(
      makeOutingDetail({
        status: 'cancelled',
        cancelled_at: '2026-12-08T21:00:00Z',
        can_cancel_expense: false,
        debts: [
          {
            id: 'debt-10',
            debtor_display_name: 'Mateo',
            debtor_is_guest_unlinked: true,
            creditor_display_name: 'Cristian',
            creditor_is_guest_unlinked: false,
            original_amount: '20.00',
            confirmed_paid: '0.00',
            pending_amount: '0.00',
            remaining_amount: '20.00',
            status: 'cancelled',
            is_involving_me: true,
            my_direction: 'owed_to_me',
          },
        ],
      }),
    );

    await fixture.whenStable();
    fixture.detectChanges();

    expect((fixture.nativeElement as HTMLElement).textContent ?? '').toContain('Cancelada');
  });
});
