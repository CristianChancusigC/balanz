import { calculatePrivateSettlement } from './calculator.engine';

describe('calculatePrivateSettlement', () => {
  it('cancels circular debts completely to zero transfers', () => {
    const result = calculatePrivateSettlement([
      { id: '1', debtorName: 'Ana', creditorName: 'Beto', amount: '10.00' },
      { id: '2', debtorName: 'Beto', creditorName: 'Carla', amount: '10.00' },
      { id: '3', debtorName: 'Carla', creditorName: 'Ana', amount: '10.00' },
    ]);

    expect(result.transfers).toEqual([]);
    expect(result.totalOriginalAmount).toBe('30.00');
    expect(result.totalSimplifiedAmount).toBe('0.00');
    expect(result.balances.every((b) => b.netCents === 0)).toBe(true);
  });

  it('simplifies multi-person chains with case-insensitive name matching', () => {
    const result = calculatePrivateSettlement([
      { id: '1', debtorName: 'Luis', creditorName: 'Karen', amount: '20.00' },
      { id: '2', debtorName: 'karen', creditorName: 'Mateo', amount: '15.00' },
      { id: '3', debtorName: 'Mateo', creditorName: 'luis', amount: '5.00' },
    ]);

    expect(result.transfers).toEqual([
      { from: 'Luis', to: 'Mateo', amountCents: 1000, amount: '10.00' },
      { from: 'Luis', to: 'Karen', amountCents: 500, amount: '5.00' },
    ]);
    expect(result.totalSimplifiedAmount).toBe('15.00');
  });

  it('ignores invalid, zero, or self-referencing entries safely', () => {
    const result = calculatePrivateSettlement([
      { id: '1', debtorName: 'Ana', creditorName: 'ana', amount: '15.00' },
      { id: '2', debtorName: 'Ana', creditorName: 'Beto', amount: '0' },
      { id: '3', debtorName: '', creditorName: 'Beto', amount: '12.50' },
    ]);

    expect(result.balances).toEqual([]);
    expect(result.transfers).toEqual([]);
  });
});
