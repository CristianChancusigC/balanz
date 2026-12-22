import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { HistoryPageComponent } from './history-page.component';

describe('HistoryPageComponent', () => {
  let httpMock: HttpTestingController;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [HistoryPageComponent],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();

    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('paginates history items with 20 per page and navigates to next page', async () => {
    const fixture = TestBed.createComponent(HistoryPageComponent);
    fixture.detectChanges();

    const makeItem = (id: string, title: string) => ({
      event_type: 'debt' as const,
      debt_id: id,
      expense_id: `exp-${id}`,
      expense_type: 'individual' as const,
      title,
      event_date: '2026-12-08',
      currency: 'USD',
      direction: 'owed_to_me' as const,
      counterparty: {
        participant_id: 'p-1',
        kind: 'user' as const,
        user_id: 'u-2',
        guest_id: null,
        display_name: 'Karen',
        current_display_name: 'Karen',
        is_guest_unlinked: false,
      },
      original_amount: '10.00',
      confirmed_paid: '0.00',
      pending_amount: '0.00',
      remaining_amount: '10.00',
      status: 'open' as const,
      created_at: '2026-12-08T12:00:00Z',
    });

    const req1 = httpMock.expectOne('/api/history?category=all&page=1&page_size=20');
    req1.flush({
      items: [makeItem('d-1', 'Almuerzo página 1')],
      total: 25,
      page: 1,
      page_size: 20,
      total_pages: 2,
      has_next: true,
      has_prev: false,
    });
    httpMock.expectOne('/api/expenses/group').flush({ items: [], total: 0 });

    await fixture.whenStable();
    fixture.detectChanges();

    const text1 = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text1).toContain('Página 1 de 2');
    expect(text1).toContain('Almuerzo página 1');

    const comp = fixture.componentInstance as unknown as { goToPage: (p: number) => void };
    comp.goToPage(2);

    const req2 = httpMock.expectOne('/api/history?category=all&page=2&page_size=20');
    req2.flush({
      items: [makeItem('d-2', 'Café página 2')],
      total: 25,
      page: 2,
      page_size: 20,
      total_pages: 2,
      has_next: false,
      has_prev: true,
    });

    await fixture.whenStable();
    fixture.detectChanges();

    const text2 = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text2).toContain('Página 2 de 2');
    expect(text2).toContain('Café página 2');
  });

  it('displays original amount and Pagado label instead of USD 0.00 for settled debts', async () => {
    const fixture = TestBed.createComponent(HistoryPageComponent);
    fixture.detectChanges();

    httpMock.expectOne('/api/history?category=all&page=1&page_size=20').flush({
      items: [
        {
          event_type: 'debt',
          debt_id: 'd-settled',
          expense_id: 'exp-settled',
          expense_type: 'individual',
          title: 'Cena pagada',
          event_date: '2026-12-10',
          currency: 'USD',
          direction: 'i_owe',
          counterparty: {
            participant_id: 'p-1',
            kind: 'user',
            user_id: 'u-2',
            guest_id: null,
            display_name: 'Karen',
            current_display_name: 'Karen',
            is_guest_unlinked: false,
          },
          original_amount: '18.50',
          confirmed_paid: '18.50',
          pending_amount: '0.00',
          remaining_amount: '0.00',
          status: 'settled',
          created_at: '2026-12-10T12:00:00Z',
        },
      ],
      total: 1,
      page: 1,
      page_size: 20,
      total_pages: 1,
      has_next: false,
      has_prev: false,
    });
    httpMock.expectOne('/api/expenses/group').flush({ items: [], total: 0 });

    await fixture.whenStable();
    fixture.detectChanges();

    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain('Le pagaste a');
    expect(text).toContain('USD 18.50');
    expect(text).toContain('Pagado');
    expect(text).not.toContain('USD 0.00');
  });
});
