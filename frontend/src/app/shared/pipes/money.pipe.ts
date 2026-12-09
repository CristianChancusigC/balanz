import { Pipe, PipeTransform, inject } from '@angular/core';

import { PrivacyService } from '../../core/services/privacy.service';

@Pipe({
  name: 'money',
  pure: false,
})
export class MoneyPipe implements PipeTransform {
  private readonly privacy = inject(PrivacyService, { optional: true });

  transform(
    value: string | number | null | undefined,
    currency = 'USD',
    maskable = false,
  ): string {
    if (maskable && this.privacy?.hideBalances()) {
      return `${currency} ****.**`;
    }
    if (value === null || value === undefined || value === '') {
      return `${currency} 0.00`;
    }
    const numeric = typeof value === 'number' ? value : Number.parseFloat(value);
    if (Number.isNaN(numeric)) {
      return `${currency} 0.00`;
    }
    return `${currency} ${numeric.toFixed(2)}`;
  }
}
