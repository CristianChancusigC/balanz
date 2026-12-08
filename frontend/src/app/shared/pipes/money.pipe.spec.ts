import { MoneyPipe } from './money.pipe';

describe('MoneyPipe', () => {
  const pipe = new MoneyPipe();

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
});
