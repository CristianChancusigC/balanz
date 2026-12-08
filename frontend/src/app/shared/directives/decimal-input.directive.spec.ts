import { Component } from '@angular/core';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { TestBed } from '@angular/core/testing';

import { DecimalInputDirective, sanitizeDecimalInput } from './decimal-input.directive';

@Component({
  imports: [ReactiveFormsModule, DecimalInputDirective],
  template: `<input type="text" appDecimalInput [formControl]="amount" />`,
})
class TestHostComponent {
  amount = new FormControl('', { nonNullable: true });
}

describe('DecimalInputDirective', () => {
  it('sanitizes letters, commas, duplicate dots, and excess decimals', () => {
    expect(sanitizeDecimalInput('12abc.5x9')).toBe('12.59');
    expect(sanitizeDecimalInput('15,75')).toBe('15.75');
    expect(sanitizeDecimalInput('10.999')).toBe('10.99');
    expect(sanitizeDecimalInput('12.3.4')).toBe('12.34');
    expect(sanitizeDecimalInput('.5')).toBe('0.5');
    expect(sanitizeDecimalInput('abc')).toBe('');
  });

  it('strips invalid characters from input element and syncs Reactive FormControl', () => {
    const fixture = TestBed.createComponent(TestHostComponent);
    fixture.detectChanges();

    const inputEl = fixture.nativeElement.querySelector('input') as HTMLInputElement;
    inputEl.value = '45ab,678';
    inputEl.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    expect(inputEl.value).toBe('45.67');
    expect(fixture.componentInstance.amount.value).toBe('45.67');
  });
});
