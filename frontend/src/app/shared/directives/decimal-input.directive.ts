import { Directive, ElementRef, HostListener, inject, input } from '@angular/core';
import { NgControl } from '@angular/forms';

export function sanitizeDecimalInput(raw: string, maxDecimals = 2): string {
  const normalized = raw.replaceAll(',', '.');
  let result = '';
  let hasDot = false;
  let decimals = 0;

  for (const ch of normalized) {
    if (ch >= '0' && ch <= '9') {
      if (hasDot) {
        if (decimals >= maxDecimals) {
          continue;
        }
        decimals++;
      }
      result += ch;
    } else if (ch === '.' && !hasDot && maxDecimals > 0) {
      hasDot = true;
      result += result.length === 0 ? '0.' : '.';
    }
  }

  return result;
}

const ALLOWED_CONTROL_KEYS = new Set([
  'Backspace',
  'Delete',
  'Tab',
  'Enter',
  'Escape',
  'ArrowLeft',
  'ArrowRight',
  'ArrowUp',
  'ArrowDown',
  'Home',
  'End',
  'Unidentified',
  'Process',
]);

@Directive({
  selector: 'input[appDecimalInput]',
})
export class DecimalInputDirective {
  private readonly elementRef = inject<ElementRef<HTMLInputElement>>(ElementRef);
  private readonly ngControl = inject(NgControl, { optional: true, self: true });

  readonly maxDecimals = input<number>(2);

  @HostListener('keydown', ['$event'])
  onKeyDown(event: KeyboardEvent): void {
    if (event.ctrlKey || event.metaKey || event.altKey) {
      return;
    }
    if (ALLOWED_CONTROL_KEYS.has(event.key)) {
      return;
    }
    if (event.key >= '0' && event.key <= '9') {
      return;
    }
    if ((event.key === '.' || event.key === ',') && this.maxDecimals() > 0) {
      const current = this.elementRef.nativeElement.value;
      if (!current.includes('.')) {
        return;
      }
    }
    event.preventDefault();
  }

  @HostListener('input')
  onInput(): void {
    const el = this.elementRef.nativeElement;
    const sanitized = sanitizeDecimalInput(el.value, this.maxDecimals());
    if (el.value !== sanitized) {
      el.value = sanitized;
      this.ngControl?.control?.setValue(sanitized, { emitEvent: true });
    }
  }
}
