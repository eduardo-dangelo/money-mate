import { merchantKey } from '../merchants';
import type { Transaction } from '../types';

export type RecurringSeries = {
  merchantKey: string;
  merchant: string;
  monthAmounts: { month: string; amount: number }[];
  latestAmount: number;
  priceDeltaMonthly: number | null;
  transactionIds: string[];
  earliestDate: string;
  latestDate: string;
};

function median(values: number[]): number {
  const sorted = [...values].sort((left, right) => left - right);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 0) return Math.round((sorted[mid - 1] + sorted[mid]) / 2);
  return sorted[mid];
}

export function detectRecurring(transactions: Transaction[]): RecurringSeries[] {
  const groups = new Map<string, Transaction[]>();
  for (const transaction of transactions) {
    if (transaction.direction !== 'out' || transaction.amount <= 0) continue;
    const key = merchantKey(transaction.merchant);
    const bucket = groups.get(key);
    if (bucket) bucket.push(transaction);
    else groups.set(key, [transaction]);
  }

  const series: RecurringSeries[] = [];
  for (const [key, items] of groups) {
    const ordered = [...items].sort((left, right) => left.date.localeCompare(right.date));
    const byMonth = new Map<string, { amount: number; ids: string[] }>();
    for (const item of ordered) {
      const month = item.date.slice(0, 7);
      const current = byMonth.get(month) ?? { amount: 0, ids: [] };
      current.amount += item.amount;
      current.ids.push(item.id);
      byMonth.set(month, current);
    }
    if (byMonth.size < 2) continue;

    const monthAmounts = [...byMonth.entries()]
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([month, value]) => ({ month, amount: value.amount }));
    const latest = monthAmounts[monthAmounts.length - 1];
    const prior = monthAmounts.slice(0, -1).map((item) => item.amount);
    const typical = median(prior);
    const rise = latest.amount - typical;
    const priceDeltaMonthly = rise >= 100 && typical > 0 && rise / typical >= 0.05 ? rise : null;

    series.push({
      merchantKey: key,
      merchant: ordered[ordered.length - 1].merchant,
      monthAmounts,
      latestAmount: latest.amount,
      priceDeltaMonthly,
      transactionIds: ordered.map((item) => item.id),
      earliestDate: ordered[0].date,
      latestDate: ordered[ordered.length - 1].date,
    });
  }

  return series.sort((left, right) => left.merchant.localeCompare(right.merchant));
}

export function seriesForProvider(series: RecurringSeries[], provider: string): RecurringSeries | undefined {
  const key = merchantKey(provider);
  return series.find((item) => item.merchantKey === key || item.merchantKey.includes(key) || key.includes(item.merchantKey));
}
