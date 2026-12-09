import { TestBed } from '@angular/core/testing';

import { CalculatorPageComponent } from './calculator-page.component';

describe('CalculatorPageComponent', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [CalculatorPageComponent],
    }).compileComponents();
  });

  it('adds private debt entries and computes simplified transfers without calling backend', () => {
    const fixture = TestBed.createComponent(CalculatorPageComponent);
    fixture.detectChanges();

    const comp = fixture.componentInstance as unknown as {
      loadExample: () => void;
    };
    comp.loadExample();
    fixture.detectChanges();

    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain('100% privada y local');
    expect(text).toContain('Luis');
    expect(text).toContain('Mateo');
    expect(text).toContain('USD 10.00');
    expect(text).toContain('USD 5.00');
  });
});
