export interface PrivateDebtEntry {
  id: string;
  debtorName: string;
  creditorName: string;
  amount: string;
  note?: string;
}

export interface PrivateNetBalance {
  name: string;
  netCents: number;
  netAmount: string;
}

export interface PrivateTransfer {
  from: string;
  to: string;
  amountCents: number;
  amount: string;
}

export interface PrivateSettlementResult {
  balances: PrivateNetBalance[];
  transfers: PrivateTransfer[];
  totalOriginalCents: number;
  totalOriginalAmount: string;
  totalSimplifiedCents: number;
  totalSimplifiedAmount: string;
}

function toCents(raw: string): number {
  const num = Number.parseFloat(raw);
  if (Number.isNaN(num) || num <= 0) {
    return 0;
  }
  return Math.round(num * 100);
}

function centsToString(cents: number): string {
  const sign = cents < 0 ? '-' : '';
  const abs = Math.abs(cents);
  return `${sign}${(abs / 100).toFixed(2)}`;
}

export function calculatePrivateSettlement(
  entries: PrivateDebtEntry[],
): PrivateSettlementResult {
  const canonicalName = new Map<string, string>();
  const netByKey = new Map<string, number>();
  let totalOriginalCents = 0;

  for (const entry of entries) {
    const debtorClean = entry.debtorName.trim();
    const creditorClean = entry.creditorName.trim();
    const cents = toCents(entry.amount);
    if (!debtorClean || !creditorClean || cents <= 0) {
      continue;
    }

    const debtorKey = debtorClean.toLowerCase();
    const creditorKey = creditorClean.toLowerCase();
    if (debtorKey === creditorKey) {
      continue;
    }

    if (!canonicalName.has(debtorKey)) {
      canonicalName.set(debtorKey, debtorClean);
    }
    if (!canonicalName.has(creditorKey)) {
      canonicalName.set(creditorKey, creditorClean);
    }

    totalOriginalCents += cents;
    netByKey.set(debtorKey, (netByKey.get(debtorKey) ?? 0) - cents);
    netByKey.set(creditorKey, (netByKey.get(creditorKey) ?? 0) + cents);
  }

  const balances: PrivateNetBalance[] = Array.from(netByKey.entries())
    .map(([key, netCents]) => ({
      name: canonicalName.get(key) ?? key,
      netCents,
      netAmount: centsToString(netCents),
    }))
    .sort((a, b) => b.netCents - a.netCents || a.name.localeCompare(b.name));

  const debtors = balances
    .filter((b) => b.netCents < 0)
    .map((b) => ({ name: b.name, remaining: -b.netCents }))
    .sort((a, b) => b.remaining - a.remaining || a.name.localeCompare(b.name));

  const creditors = balances
    .filter((b) => b.netCents > 0)
    .map((b) => ({ name: b.name, remaining: b.netCents }))
    .sort((a, b) => b.remaining - a.remaining || a.name.localeCompare(b.name));

  const transfers: PrivateTransfer[] = [];
  let i = 0;
  let j = 0;
  let totalSimplifiedCents = 0;

  while (i < debtors.length && j < creditors.length) {
    const d = debtors[i];
    const c = creditors[j];
    const transferCents = Math.min(d.remaining, c.remaining);

    if (transferCents > 0) {
      transfers.push({
        from: d.name,
        to: c.name,
        amountCents: transferCents,
        amount: centsToString(transferCents),
      });
      totalSimplifiedCents += transferCents;
      d.remaining -= transferCents;
      c.remaining -= transferCents;
    }

    if (d.remaining === 0) i++;
    if (c.remaining === 0) j++;
  }

  return {
    balances,
    transfers,
    totalOriginalCents,
    totalOriginalAmount: centsToString(totalOriginalCents),
    totalSimplifiedCents,
    totalSimplifiedAmount: centsToString(totalSimplifiedCents),
  };
}
