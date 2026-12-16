import { monthKey } from '../dates';
import type { Account, Ledger } from '../types';
import { bankAccounts, creditAccounts, investmentAccounts } from './analysis';
import { listMonths } from './snapshot';

export type BalancePoint = {
  period: string;
  label: string;
  totalPence: number;
  bankPence: number;
  netPence: number;
  owedPence: number;
  byAccount: { accountId: string; name: string; balancePence: number }[];
};

function lastDayOfMonth(month: string): string {
  const [y, m] = month.split('-').map(Number);
  const day = new Date(Date.UTC(y!, m!, 0)).getUTCDate();
  return `${month}-${String(day).padStart(2, '0')}`;
}

function balanceOnDate(ledger: Ledger, accountId: string, date: string): number | null {
  const anchors = ledger.accountBalances
    .filter((item) => item.accountId === accountId && item.date <= date)
    .sort((left, right) => right.date.localeCompare(left.date));
  if (anchors[0]) return anchors[0].balance;
  const account = ledger.accounts.find((item) => item.id === accountId);
  return account ? account.balancePence : null;
}

function investmentOnDate(ledger: Ledger, accountId: string, date: string): number {
  const snaps = ledger.investmentSnapshots
    .filter((item) => item.accountId === accountId && item.date <= date)
    .sort((left, right) => right.date.localeCompare(left.date));
  if (snaps[0]) return snaps[0].value;
  const account = ledger.accounts.find((item) => item.id === accountId);
  return account?.balancePence ?? 0;
}

export function buildBalanceSeries(
  ledger: Ledger,
  asOfISO: string,
  granularity: 'day' | 'week' | 'month' | 'year' = 'month',
  options?: { maxMonths?: number | null; fromMonth?: string; toMonth?: string },
): {
  points: BalancePoint[];
  missingBalances: boolean;
} {
  const asOfMonth = monthKey(asOfISO);
  const available = listMonths(ledger).filter((month) => month <= asOfMonth);
  // Newest → oldest in `available`. Always emit oldest → newest, and never invent
  // months before the first real ledger month (no flat carry-forward lead-in).
  const months =
    options?.fromMonth && options?.toMonth
      ? available
          .filter((month) => {
            const end = options.toMonth! <= asOfMonth ? options.toMonth! : asOfMonth;
            return month >= options.fromMonth! && month <= end;
          })
          .slice()
          .reverse()
      : (() => {
          const maxMonths = options?.maxMonths === null ? available.length : (options?.maxMonths ?? 6);
          return available.slice(0, maxMonths).reverse();
        })();
  const banks = bankAccounts(ledger.accounts);
  const investments = investmentAccounts(ledger.accounts);
  const credits = creditAccounts(ledger.accounts);
  let missingBalances = false;

  const periods =
    granularity === 'month' || granularity === 'year'
      ? months.map((month) => ({ period: month, date: lastDayOfMonth(month), label: month.slice(5) }))
      : months.map((month) => ({ period: month, date: lastDayOfMonth(month), label: month.slice(5) }));

  const points: BalancePoint[] = periods.map((item, index) => {
    const byAccount: BalancePoint['byAccount'] = [];
    let bankPence = 0;
    for (const account of banks) {
      const value = balanceOnDate(ledger, account.id, item.date);
      if (value === null) {
        missingBalances = true;
        continue;
      }
      bankPence += Math.max(value, 0);
      byAccount.push({ accountId: account.id, name: account.name, balancePence: value });
    }
    let investmentPence = 0;
    for (const account of investments) {
      const value = investmentOnDate(ledger, account.id, item.date);
      investmentPence += value;
      byAccount.push({ accountId: account.id, name: account.name, balancePence: value });
    }
    let owedPence = 0;
    for (const account of credits) {
      const value = balanceOnDate(ledger, account.id, item.date) ?? account.balancePence;
      owedPence += Math.max(value, 0);
    }
    const totalPence = bankPence + investmentPence;
    const prev = index === 0 ? totalPence : null;
    // Net = month surplus from snapshot if available
    return {
      period: item.period,
      label: item.label,
      totalPence,
      bankPence,
      netPence: 0,
      owedPence,
      byAccount,
      _prev: prev,
    } as BalancePoint & { _prev?: number | null };
  });

  // Fill net from month snapshot surplus via transactions
  for (let index = 0; index < points.length; index += 1) {
    const month = points[index]!.period;
    const monthTxs = ledger.transactions.filter((item) => monthKey(item.date) === month && item.category !== 'transfer' && !item.isTransfer);
    const income = monthTxs.filter((item) => item.direction === 'in' && item.category === 'income').reduce((sum, item) => sum + item.amount, 0);
    const out = monthTxs.filter((item) => item.direction === 'out').reduce((sum, item) => sum + item.amount, 0);
    points[index]!.netPence = income - out;
  }

  return { points, missingBalances };
}

export function accountShade(index: number): string {
  const shades = ['#8B6DF8', '#C4B5FD', '#A78BFA', '#7C6AD9', '#4ADE9B', '#9B8AFB'];
  return shades[index % shades.length]!;
}

export type { Account };
