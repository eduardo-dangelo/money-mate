import { merchantKey } from '../merchants';
import type { Ledger, Transaction } from '../types';
import { analysisWindow, isIncome, isSpending, roundHalfUpPounds, sumIncome, sumSpending, txsInMonths } from './analysis';

export type Granularity = 'day' | 'week' | 'month' | 'year';

export type AverageFigures = {
  incomePence: number;
  spendingPence: number;
  leftoverPence: number;
  incomeDelta: number;
  spendingDelta: number;
  leftoverDelta: number;
  soFar: boolean;
  dayCount: number;
  monthCount: number;
};

export type CategoryAverage = {
  key: string;
  label: string;
  amountPence: number;
  share: number;
};

const CATEGORY_LABELS: Record<string, string> = {
  essentials: 'Essentials',
  agreements: 'Agreements',
  everyday: 'Everyday',
  subscriptions: 'Subscriptions',
};

function scale(total: number, granularity: Granularity, dayCount: number, monthCount: number): number {
  const months = Math.max(monthCount, 1);
  const days = Math.max(dayCount, 1);
  const monthly = total / months;
  if (granularity === 'month') return roundHalfUpPounds(monthly);
  if (granularity === 'day') return roundHalfUpPounds(total / days);
  if (granularity === 'week') return roundHalfUpPounds((total / days) * 7);
  return roundHalfUpPounds(monthly * 12);
}

export function buildAverages(
  ledger: Ledger,
  asOfISO: string,
  granularity: Granularity = 'month',
  accountIds: string[] | null = null,
): AverageFigures & { categories: CategoryAverage[] } {
  const window = analysisWindow(ledger, asOfISO, 6);
  const txs = txsInMonths(ledger, window.months, accountIds);
  const priorMonths = analysisWindow(ledger, asOfISO, 12).months.filter((month) => !window.months.includes(month)).slice(-window.months.length);
  const priorTxs = txsInMonths(ledger, priorMonths, accountIds);

  const incomeTotal = sumIncome(txs);
  const spendTotal = sumSpending(txs);
  const priorIncome = sumIncome(priorTxs);
  const priorSpend = sumSpending(priorTxs);

  const incomePence = scale(incomeTotal, granularity, window.dayCount, window.months.length);
  const spendingPence = scale(spendTotal, granularity, window.dayCount, window.months.length);
  const leftoverPence = incomePence - spendingPence;

  const priorIncomeScaled = priorMonths.length ? scale(priorIncome, granularity, Math.max(priorMonths.length * 30, 1), priorMonths.length) : incomePence;
  const priorSpendScaled = priorMonths.length ? scale(priorSpend, granularity, Math.max(priorMonths.length * 30, 1), priorMonths.length) : spendingPence;
  const priorLeft = priorIncomeScaled - priorSpendScaled;

  const byCategory = new Map<string, number>();
  for (const item of txs.filter(isSpending)) {
    byCategory.set(item.category, (byCategory.get(item.category) ?? 0) + item.amount);
  }
  const catSum = [...byCategory.values()].reduce((sum, value) => sum + value, 0) || 1;
  const categories = [...byCategory.entries()]
    .map(([key, amount]) => ({
      key,
      label: CATEGORY_LABELS[key] ?? key,
      amountPence: scale(amount, granularity, window.dayCount, window.months.length),
      share: amount / catSum,
    }))
    .sort((left, right) => right.amountPence - left.amountPence);

  return {
    incomePence,
    spendingPence,
    leftoverPence,
    incomeDelta: incomePence - priorIncomeScaled,
    spendingDelta: spendingPence - priorSpendScaled,
    leftoverDelta: leftoverPence - priorLeft,
    soFar: window.soFar,
    dayCount: window.dayCount,
    monthCount: window.months.length,
    categories,
  };
}

function rankMerchants(
  transactions: Transaction[],
  limit: number | null,
): { key: string; label: string; amount: number; visits: number; share: number }[] {
  const map = new Map<string, { label: string; amount: number; visits: number }>();
  for (const item of transactions) {
    const key = merchantKey(item.merchant);
    const existing = map.get(key) ?? { label: item.merchant, amount: 0, visits: 0 };
    existing.amount += item.amount;
    existing.visits += 1;
    map.set(key, existing);
  }
  const sum = [...map.values()].reduce((total, item) => total + item.amount, 0) || 1;
  const ranked = [...map.entries()]
    .map(([key, value]) => ({ key, label: value.label, amount: value.amount, visits: value.visits, share: value.amount / sum }))
    .sort((left, right) => right.amount - left.amount);
  return limit == null ? ranked : ranked.slice(0, limit);
}

export function topMerchantsForPeriod(
  ledger: Ledger,
  months: string[],
  accountIds: string[] | null = null,
  limit: number | null = 10,
  asOfISO?: string,
) {
  const txs = txsInMonths(ledger, months, accountIds)
    .filter(isSpending)
    .filter((item) => !asOfISO || item.date <= asOfISO);
  return rankMerchants(txs, limit);
}

export function topEarnersForPeriod(
  ledger: Ledger,
  months: string[],
  accountIds: string[] | null = null,
  limit: number | null = 10,
  asOfISO?: string,
) {
  const txs = txsInMonths(ledger, months, accountIds)
    .filter(isIncome)
    .filter((item) => !asOfISO || item.date <= asOfISO);
  return rankMerchants(txs, limit);
}

export type { Transaction };
