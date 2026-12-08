import { TestBed } from '@angular/core/testing';

import { PrivacyService } from './privacy.service';

describe('PrivacyService', () => {
  beforeEach(() => {
    localStorage.removeItem('balanz_hide_balances');
  });

  it('defaults to visible balances, toggles cleanly, and persists preference', () => {
    const service = TestBed.inject(PrivacyService);

    expect(service.hideBalances()).toBe(false);

    service.toggle();
    expect(service.hideBalances()).toBe(true);
    expect(localStorage.getItem('balanz_hide_balances')).toBe('true');

    service.setHidden(false);
    expect(service.hideBalances()).toBe(false);
    expect(localStorage.getItem('balanz_hide_balances')).toBe('false');
  });
});
