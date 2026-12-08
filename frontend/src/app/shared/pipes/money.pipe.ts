import { Pipe, PipeTransform } from '@angular/core';

@Pipe({
  name: 'money',
})
export class MoneyPipe implements PipeTransform {
  transform(value: string | number | null | undefined, currency = 'USD'): string {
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
