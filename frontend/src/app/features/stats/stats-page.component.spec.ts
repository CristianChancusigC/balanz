import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { StatsPageComponent } from './stats-page.component';

describe('StatsPageComponent', () => {
  let httpMock: HttpTestingController;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [StatsPageComponent],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();

    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('loads personal statistics distinguishing paid amount from personal share', async () => {
    const fixture = TestBed.createComponent(StatsPageComponent);
    fixture.detectChanges();

    const req = httpMock.expectOne('/api/stats');
    expect(req.request.method).toBe('GET');
    req.flush({
      currency: 'USD',
      date_from: null,
      date_to: null,
      owed_to_me_total: '75.00',
      i_owe_total: '12.00',
      net_balance: '63.00',
      confirmed_payments_received: '10.00',
      confirmed_payments_sent: '0.00',
      confirmed_payments_total: '10.00',
      pending_payments_count: 1,
      total_paid_amount: '100.00',
      total_personal_share: '25.00',
      group_outings_count: 1,
      individual_expenses_count: 2,
      monthly_spending: [
        {
          month: '2026-12',
          personal_share: '25.00',
          paid_amount: '100.00',
          expenses_count: 3,
        },
      ],
      top_counterparties: [
        {
          person_key: 'user:u-2',
          display_name: 'David',
          is_guest_unlinked: false,
          interactions_count: 3,
          open_owed_to_me: '25.00',
          open_i_owe: '0.00',
        },
      ],
      people_balances: [],
    });

    await fixture.whenStable();
    fixture.detectChanges();

    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain('USD 25.00');
    expect(text).toContain('USD 100.00');
    expect(text).toContain('2026-12');
    expect(text).toContain('David');
  });
});
