import { TestBed } from '@angular/core/testing';

import { PrivacyService } from '../../core/services/privacy.service';
import { MoneyPipe } from './money.pipe';

describe('MoneyPipe', () => {
  let pipe: MoneyPipe;
  let privacy: PrivacyService;

  beforeEach(() => {
    localStorage.removeItem('balanz_hide_balances');
    TestBed.configureTestingModule({});
    privacy = TestBed.inject(PrivacyService);
    pipe = TestBed.runInInjectionContext(() => new MoneyPipe());
  });

  it('formats numeric strings and numbers with two decimals', () => {
    expect(pipe.transform('12.5', 'USD')).toBe('USD 12.50');
    expect(pipe.transform(7, 'USD')).toBe('USD 7.00');
    expect(pipe.transform('0.00', 'EUR')).toBe('EUR 0.00');
  });

  it('falls back safely to 0.00 on null or invalid input', () => {
    expect(pipe.transform(null)).toBe('USD 0.00');
    expect(pipe.transform('')).toBe('USD 0.00');
    expect(pipe.transform('abc')).toBe('USD 0.00');
  });

  it('masks amounts as ****.** only when privacy mode is active and maskable is true', () => {
    privacy.setHidden(true);
    expect(pipe.transform('1234.55', 'USD')).toBe('USD 1234.55');
    expect(pipe.transform('1234.55', 'USD', true)).toBe('USD ****.**');

    privacy.setHidden(false);
    expect(pipe.transform('1234.55', 'USD', true)).toBe('USD 1234.55');
  });
});
