import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { AuthService } from '../../core/services/auth.service';
import { RecurringPageComponent } from './recurring-page.component';

describe('RecurringPageComponent', () => {
  let httpMock: HttpTestingController;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [RecurringPageComponent],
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

  it('loads recurring templates and creates a new individual template', async () => {
    const fixture = TestBed.createComponent(RecurringPageComponent);
    fixture.detectChanges();

    httpMock.expectOne('/api/recurring').flush({ items: [], total: 0 });
    httpMock.expectOne('/api/users/directory').flush({
      items: [{ id: 'u-2', username: 'david', display_name: 'David' }],
      total: 1,
    });
    httpMock.expectOne('/api/guests').flush({ items: [], total: 0 });

    const comp = fixture.componentInstance as unknown as {
      title: { set: (v: string) => void };
      amount: { set: (v: string) => void };
      counterpartyId: { set: (v: string) => void };
      nextDueDate: { set: (v: string) => void };
      onCreateTemplate: () => void;
    };

    comp.title.set('Spotify familiar');
    comp.amount.set('6.5');
    comp.counterpartyId.set('u-2');
    comp.nextDueDate.set('2026-12-15');
    comp.onCreateTemplate();

    const postReq = httpMock.expectOne('/api/recurring');
    expect(postReq.request.method).toBe('POST');
    expect(postReq.request.body).toEqual({
      title: 'Spotify familiar',
      description: null,
      expense_type: 'individual',
      currency: 'USD',
      frequency: 'monthly',
      next_due_date: '2026-12-15',
      template_data: {
        amount: '6.50',
        counterparty_type: 'user',
        counterparty_id: 'u-2',
        payer: 'me',
      },
    });

    const created = {
      id: 'tpl-1',
      title: 'Spotify familiar',
      description: null,
      expense_type: 'individual',
      currency: 'USD',
      frequency: 'monthly',
      next_due_date: '2026-12-15',
      is_active: true,
      template_data: {
        amount: '6.50',
        counterparty_type: 'user',
        counterparty_id: 'u-2',
        payer: 'me',
      },
      last_used_at: null,
      created_at: '2026-12-08T20:00:00Z',
      updated_at: '2026-12-08T20:00:00Z',
    };
    postReq.flush(created);

    httpMock.expectOne('/api/recurring').flush({ items: [created], total: 1 });

    await fixture.whenStable();
    fixture.detectChanges();

    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain('Spotify familiar');
    expect(text).toContain('Generar borrador');
    expect(text).toContain('USD 6.50');
  });
});
