import { daysBetween, monthKey } from '../dates';
import type { Account, Ledger, Transaction } from '../types';
import { listMonths } from './snapshot';

export type AnalysisWindow = {
  months: string[];
  complete: boolean;
  dayCount: number;
  label: string;
  soFar: boolean;
};

const REPAYMENT_KEYWORDS = ['payment thank you', 'card payment', 'credit card payment', 'direct debit barclaycard', 'amex payment', 'repayment'];

export function roundHalfUpPounds(pence: number): number {
  const pounds = pence / 100;
  return Math.round(pounds) * 100;
}

export function roundHalfUpPence(value: number): number {
  return Math.round(value);
}

export function isExcludedSpend(transaction: Transaction): boolean {
  if (transaction.category === 'transfer' || transaction.isTransfer) return true;
  const key = transaction.merchant.toLowerCase();
  if (REPAYMENT_KEYWORDS.some((word) => key.includes(word))) return true;
  if (key.includes('etoro') && transaction.direction === 'out') return true;
  if (key.includes('savings pot') || key.includes('to savings')) return true;
  return false;
}

export function isIncome(transaction: Transaction): boolean {
  return transaction.direction === 'in' && transaction.category === 'income' && !transaction.isTransfer;
}

export function isSpending(transaction: Transaction): boolean {
  return transaction.direction === 'out' && !isExcludedSpend(transaction);
}

function monthLooksComplete(ledger: Ledger, month: string): boolean {
  return ledger.transactions.some((item) => item.date.startsWith(month) && Number(item.date.slice(8)) >= 25);
}

export function analysisWindow(ledger: Ledger, asOfISO: string, maxMonths = 6): AnalysisWindow {
  const asOfMonth = monthKey(asOfISO);
  const complete = listMonths(ledger)
    .filter((month) => month <= asOfMonth && monthLooksComplete(ledger, month))
    .slice(0, maxMonths)
    .reverse();
  if (complete.length > 0) {
    const first = `${complete[0]}-01`;
    const lastMonth = complete[complete.length - 1]!;
    const [y, m] = lastMonth.split('-').map(Number);
    const lastDay = new Date(Date.UTC(y!, m!, 0)).getUTCDate();
    const last = `${lastMonth}-${String(lastDay).padStart(2, '0')}`;
    return {
      months: complete,
      complete: true,
      dayCount: Math.max(daysBetween(first, last) + 1, 1),
      label: `${complete[0]}–${complete[complete.length - 1]}`,
      soFar: false,
    };
  }
  const months = listMonths(ledger).filter((month) => month <= asOfMonth).slice(0, maxMonths).reverse();
  const txs = ledger.transactions.map((item) => item.date).sort();
  const first = txs[0] ?? asOfISO;
  const last = txs[txs.length - 1] ?? asOfISO;
  return {
    months,
    complete: false,
    dayCount: Math.max(daysBetween(first, last) + 1, 1),
    label: 'so far',
    soFar: true,
  };
}

export function txsInMonths(ledger: Ledger, months: string[], accountIds: string[] | null = null): Transaction[] {
  const set = new Set(months);
  return ledger.transactions.filter((item) => {
    if (!set.has(monthKey(item.date))) return false;
    if (accountIds && accountIds.length > 0 && item.accountId && !accountIds.includes(item.accountId)) return false;
    if (accountIds && accountIds.length > 0 && !item.accountId) return false;
    return true;
  });
}

export function sumIncome(transactions: Transaction[]): number {
  return transactions.filter(isIncome).reduce((sum, item) => sum + item.amount, 0);
}

export function sumSpending(transactions: Transaction[]): number {
  return transactions.filter(isSpending).reduce((sum, item) => sum + item.amount, 0);
}

export function sumCategory(transactions: Transaction[], category: Transaction['category']): number {
  return transactions.filter((item) => isSpending(item) && item.category === category).reduce((sum, item) => sum + item.amount, 0);
}

export function bankAccounts(accounts: Account[]): Account[] {
  return accounts.filter((account) => account.type === 'current' || account.type === 'savings');
}

export function investmentAccounts(accounts: Account[]): Account[] {
  return accounts.filter((account) => account.type === 'investment');
}

export function creditAccounts(accounts: Account[]): Account[] {
  return accounts.filter((account) => account.type === 'credit_card' || account.type === 'loan');
}

export function latestTotalBalances(ledger: Ledger): { totalPence: number; bankPence: number; investmentPence: number } {
  const bankPence = bankAccounts(ledger.accounts).reduce((sum, account) => sum + Math.max(account.balancePence, 0), 0);
  const investmentPence = investmentAccounts(ledger.accounts).reduce((sum, account) => sum + Math.max(account.balancePence, 0), 0);
  // Prefer investment snapshot values when present
  const byAccount = new Map<string, number>();
  for (const snap of ledger.investmentSnapshots ?? []) {
    const existing = byAccount.get(snap.accountId);
    if (existing === undefined || snap.date >= (ledger.investmentSnapshots.find((item) => item.accountId === snap.accountId && item.value === existing)?.date ?? '')) {
      byAccount.set(snap.accountId, snap.value);
    }
  }
  // Take latest snapshot per account
  const latestSnap = new Map<string, { date: string; value: number }>();
  for (const snap of ledger.investmentSnapshots ?? []) {
    const current = latestSnap.get(snap.accountId);
    if (!current || snap.date > current.date) latestSnap.set(snap.accountId, { date: snap.date, value: snap.value });
  }
  const snapTotal = [...latestSnap.values()].reduce((sum, item) => sum + item.value, 0);
  const investments = snapTotal > 0 ? snapTotal : investmentPence;
  return { totalPence: bankPence + investments, bankPence, investmentPence: investments };
}
