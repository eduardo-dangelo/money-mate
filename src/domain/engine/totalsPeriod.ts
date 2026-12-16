import { monthKey } from '../dates';
import type { Ledger } from '../types';
import { analysisWindow, roundHalfUpPounds, sumIncome, sumSpending, txsInMonths } from './analysis';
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
