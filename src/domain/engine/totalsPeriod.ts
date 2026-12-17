import { monthKey } from '../dates';
import type { Ledger } from '../types';
import {
  analysisWindow,
  isSpending,
  roundHalfUpPounds,
  sumIncome,
  sumSpending,
  txsInMonths,
} from './analysis';
import { buildSnapshot, listMonths } from './snapshot';

export type PeriodMode = 'month' | 'year' | 'custom' | 'all';

export type PeriodTotals = {
  incomePence: number;
  spendingPence: number;
  leftoverPence: number;
  monthCount: number;
  positiveMonths: number;
  label: string;
  months: string[];
};

const CATEGORY_LABELS: Record<string, string> = {
  essentials: 'Essentials',
  agreements: 'Agreements',
  everyday: 'Everyday',
  subscriptions: 'Subscriptions',
};

export type TotalsAccountRow = {
  id: string;
  name: string;
  type: string;
  incomePence: number;
  spendingPence: number;
  leftoverPence: number;
};

export type TotalsCategoryRow = {
  key: string;
  label: string;
  amountPence: number;
  share: number;
};

export type TotalsMonthRow = {
  month: string;
  incomePence: number;
  spendingPence: number;
  leftoverPence: number;
};

function monthsForMode(ledger: Ledger, asOfISO: string, mode: PeriodMode, customStart?: string, customEnd?: string): { months: string[]; label: string } {
  const asOfMonth = monthKey(asOfISO);
  const all = listMonths(ledger).filter((month) => month <= asOfMonth);
  if (mode === 'month') {
    const month = all[0] ?? asOfMonth;
    return { months: [month], label: month };
  }
  if (mode === 'year') {
    const year = asOfISO.slice(0, 4);
    const months = all.filter((month) => month.startsWith(year)).reverse();
    return { months, label: year };
  }
  if (mode === 'custom' && customStart && customEnd) {
    const start = monthKey(customStart);
    const end = monthKey(customEnd);
    const months = all.filter((month) => month >= start && month <= end).reverse();
    return { months, label: `${start}–${end}` };
  }
  const window = analysisWindow(ledger, asOfISO, 6);
  return { months: window.months, label: window.months.length ? `${window.months[0]}–${window.months[window.months.length - 1]}` : 'All time' };
}

export function buildPeriodTotals(
  ledger: Ledger,
  asOfISO: string,
  mode: PeriodMode = 'all',
  accountIds: string[] | null = null,
  customStart?: string,
  customEnd?: string,
): PeriodTotals {
  const { months, label } = monthsForMode(ledger, asOfISO, mode, customStart, customEnd);
  const txs = txsInMonths(ledger, months, accountIds);
  const incomePence = roundHalfUpPounds(sumIncome(txs));
  const spendingPence = roundHalfUpPounds(sumSpending(txs));
  let positiveMonths = 0;
  for (const month of months) {
    if (buildSnapshot(ledger, month, asOfISO).surplus > 0) positiveMonths += 1;
  }
  return {
    incomePence,
    spendingPence,
    leftoverPence: incomePence - spendingPence,
    monthCount: months.length,
    positiveMonths,
    label,
    months,
  };
}

/** Snapshot Totals card periods: `'all'` or a calendar year like `2026`. */
export function buildTotalsForPeriod(
  ledger: Ledger,
  asOfISO: string,
  period: 'all' | string,
): PeriodTotals {
  const asOfMonth = monthKey(asOfISO);
  const all = listMonths(ledger).filter((month) => month <= asOfMonth);
  if (period === 'all') {
    const newest = all[0];
    const oldest = all[all.length - 1];
    if (!newest || !oldest) return buildPeriodTotals(ledger, asOfISO, 'all', null);
    return buildPeriodTotals(ledger, asOfISO, 'custom', null, `${oldest}-01`, `${newest}-28`);
  }
  return buildPeriodTotals(ledger, asOfISO, 'custom', null, `${period}-01-01`, `${period}-12-31`);
}

export function buildTotalsBreakdown(
  ledger: Ledger,
  asOfISO: string,
  period: 'all' | string,
): PeriodTotals & {
  periodKey: 'all' | string;
  periodTitle: string;
  accounts: TotalsAccountRow[];
  categories: TotalsCategoryRow[];
  monthly: TotalsMonthRow[];
} {
  const totals = buildTotalsForPeriod(ledger, asOfISO, period);
  const txs = txsInMonths(ledger, totals.months, null);

  const accounts: TotalsAccountRow[] = ledger.accounts
    .map((account) => {
      const accountTxs = txs.filter((item) => item.accountId === account.id);
      const incomePence = roundHalfUpPounds(sumIncome(accountTxs));
      const spendingPence = roundHalfUpPounds(sumSpending(accountTxs));
      return {
        id: account.id,
        name: account.name,
        type: account.type,
        incomePence,
        spendingPence,
        leftoverPence: incomePence - spendingPence,
      };
    })
    .filter((account) => account.incomePence !== 0 || account.spendingPence !== 0)
    .sort((left, right) => Math.abs(right.spendingPence) - Math.abs(left.spendingPence));

  const byCategory = new Map<string, number>();
  for (const item of txs.filter(isSpending)) {
    byCategory.set(item.category, (byCategory.get(item.category) ?? 0) + item.amount);
  }
  const catSum = [...byCategory.values()].reduce((sum, value) => sum + value, 0) || 1;
  const categories = [...byCategory.entries()]
    .map(([key, amount]) => ({
      key,
      label: CATEGORY_LABELS[key] ?? key,
      amountPence: roundHalfUpPounds(amount),
      share: amount / catSum,
    }))
    .sort((left, right) => right.amountPence - left.amountPence);

  const monthly = totals.months.map((month) => {
    const monthTxs = txsInMonths(ledger, [month], null);
    const incomePence = roundHalfUpPounds(sumIncome(monthTxs));
    const spendingPence = roundHalfUpPounds(sumSpending(monthTxs));
    return {
      month,
      incomePence,
      spendingPence,
      leftoverPence: incomePence - spendingPence,
    };
  });

  return {
    ...totals,
    periodKey: period,
    periodTitle: period === 'all' ? 'All time' : period,
    accounts,
    categories,
    monthly,
  };
}
