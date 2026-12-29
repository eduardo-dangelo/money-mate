import { addDays, monthKey } from '../dates';
import type { Account, Ledger, Transaction } from '../types';
import { balanceAt } from './accounts';
import {
  analysisWindow,
  bankAccounts,
  investmentAccounts,
  isSpending,
  roundHalfUpPounds,
  txsInMonths,
} from './analysis';
import { listMonths } from './snapshot';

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

function lastDayOfMonth(month: string): string {
  const [year, monthNumber] = month.split('-').map(Number);
  const day = new Date(Date.UTC(year!, monthNumber!, 0)).getUTCDate();
  return `${month}-${String(day).padStart(2, '0')}`;
}

function isPostedCashAccount(account: Account): boolean {
  return account.type === 'current' || account.type === 'savings' || account.type === 'investment';
}

export function postedCashAccountIds(ledger: Ledger, accountIds: string[] | null = null): Set<string> {
  const allowed = accountIds && accountIds.length > 0 ? new Set(accountIds) : null;
  return new Set(
    ledger.accounts
      .filter((account) => isPostedCashAccount(account) && (!allowed || allowed.has(account.id)))
      .map((account) => account.id),
  );
}

export function isPostedCashIn(transaction: Transaction, cashAccountIds: Set<string>): boolean {
  return transaction.direction === 'in' && Boolean(transaction.accountId && cashAccountIds.has(transaction.accountId));
}

export function isPostedCashOut(transaction: Transaction, cashAccountIds: Set<string>): boolean {
  return transaction.direction === 'out' && Boolean(transaction.accountId && cashAccountIds.has(transaction.accountId));
}

function investmentBalanceOnDate(ledger: Ledger, account: Account, date: string): number {
  const snaps = ledger.investmentSnapshots
    .filter((item) => item.accountId === account.id && item.date <= date)
    .sort((left, right) => left.date.localeCompare(right.date));
  return snaps.at(-1)?.value ?? account.balancePence;
}

function postedCashBalanceOnDate(ledger: Ledger, date: string, cashAccountIds: Set<string>): number {
  let total = 0;
  for (const account of bankAccounts(ledger.accounts)) {
    if (!cashAccountIds.has(account.id)) continue;
    total += balanceAt(ledger, account.id, date) ?? 0;
  }
  for (const account of investmentAccounts(ledger.accounts)) {
    if (!cashAccountIds.has(account.id)) continue;
    total += investmentBalanceOnDate(ledger, account, date);
  }
  return total;
}

function postedCashFlows(transactions: Transaction[], cashAccountIds: Set<string>): { incomePence: number; spendingPence: number } {
  let income = 0;
  let spending = 0;
  for (const transaction of transactions) {
    if (isPostedCashIn(transaction, cashAccountIds)) income += transaction.amount;
    else if (isPostedCashOut(transaction, cashAccountIds)) spending += transaction.amount;
  }
  return {
    incomePence: roundHalfUpPounds(income),
    spendingPence: roundHalfUpPounds(spending),
  };
}

function postedCashLeftoverPence(
  ledger: Ledger,
  months: string[],
  asOfISO: string,
  cashAccountIds: Set<string>,
): number {
  if (months.length === 0) return 0;
  const oldest = months.reduce((left, month) => (month < left ? month : left));
  const newest = months.reduce((left, month) => (month > left ? month : left));
  const startDate = `${oldest}-01`;
  const periodEnd = lastDayOfMonth(newest);
  const endDate = periodEnd <= asOfISO ? periodEnd : asOfISO;
  const priorClose = postedCashBalanceOnDate(ledger, addDays(startDate, -1), cashAccountIds);
  const endClose = postedCashBalanceOnDate(ledger, endDate, cashAccountIds);
  return roundHalfUpPounds(endClose - priorClose);
}

function monthPostedLeftoverPence(ledger: Ledger, month: string, asOfISO: string, cashAccountIds: Set<string>): number {
  return postedCashLeftoverPence(ledger, [month], asOfISO, cashAccountIds);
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
  const cashAccountIds = postedCashAccountIds(ledger, accountIds);
  const txs = txsInMonths(ledger, months, accountIds).filter((transaction) => transaction.date <= asOfISO);
  const { incomePence, spendingPence } = postedCashFlows(txs, cashAccountIds);
  let positiveMonths = 0;
  for (const month of months) {
    if (monthPostedLeftoverPence(ledger, month, asOfISO, cashAccountIds) > 0) positiveMonths += 1;
  }
  return {
    incomePence,
    spendingPence,
    leftoverPence: postedCashLeftoverPence(ledger, months, asOfISO, cashAccountIds),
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
  const txs = txsInMonths(ledger, totals.months, null).filter((transaction) => transaction.date <= asOfISO);
  const cashAccountIds = postedCashAccountIds(ledger, null);

  const accounts: TotalsAccountRow[] = ledger.accounts
    .filter((account) => cashAccountIds.has(account.id))
    .map((account) => {
      const accountTxs = txs.filter((item) => item.accountId === account.id);
      const { incomePence, spendingPence } = postedCashFlows(accountTxs, cashAccountIds);
      const oldest = totals.months.reduce((left, month) => (month < left ? month : left), totals.months[0] ?? monthKey(asOfISO));
      const newest = totals.months.reduce((left, month) => (month > left ? month : left), totals.months[0] ?? monthKey(asOfISO));
      const startDate = `${oldest}-01`;
      const periodEnd = lastDayOfMonth(newest);
      const endDate = periodEnd <= asOfISO ? periodEnd : asOfISO;
      const ids = new Set([account.id]);
      const leftoverPence = totals.months.length
        ? roundHalfUpPounds(postedCashBalanceOnDate(ledger, endDate, ids) - postedCashBalanceOnDate(ledger, addDays(startDate, -1), ids))
        : 0;
      return {
        id: account.id,
        name: account.name,
        type: account.type,
        incomePence,
        spendingPence,
        leftoverPence,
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
    const monthTxs = txsInMonths(ledger, [month], null).filter((transaction) => transaction.date <= asOfISO);
    const { incomePence, spendingPence } = postedCashFlows(monthTxs, cashAccountIds);
    return {
      month,
      incomePence,
      spendingPence,
      leftoverPence: monthPostedLeftoverPence(ledger, month, asOfISO, cashAccountIds),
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
