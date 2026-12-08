import { DOCUMENT } from '@angular/common';
import { Injectable, inject, signal } from '@angular/core';

const PRIVACY_STORAGE_KEY = 'balanz_hide_balances';

@Injectable({ providedIn: 'root' })
export class PrivacyService {
  private readonly document = inject(DOCUMENT);
  private readonly _hideBalances = signal<boolean>(this.resolveInitial());

  readonly hideBalances = this._hideBalances.asReadonly();

  setHidden(hidden: boolean): void {
    this._hideBalances.set(hidden);
    this.persist(hidden);
  }

  toggle(): void {
    this.setHidden(!this._hideBalances());
  }

  private resolveInitial(): boolean {
    try {
      return this.document.defaultView?.localStorage?.getItem(PRIVACY_STORAGE_KEY) === 'true';
    } catch {
      return false;
    }
  }

  private persist(hidden: boolean): void {
    try {
      this.document.defaultView?.localStorage?.setItem(PRIVACY_STORAGE_KEY, String(hidden));
    } catch {
      // Ignore storage restrictions
    }
  }
}
