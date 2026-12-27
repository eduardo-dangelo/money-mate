import { monthKey } from '../dates';
import type { Account, Ledger } from '../types';
import { balancesOnDates } from './accounts';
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

function investmentBalancesOnDates(ledger: Ledger, account: Account, dates: string[]): number[] {
  const snaps = ledger.investmentSnapshots
    .filter((item) => item.accountId === account.id)
    .sort((left, right) => left.date.localeCompare(right.date));
  let snapPtr = 0;
  let latest: number | null = null;
  return dates.map((date) => {
    while (snapPtr < snaps.length && snaps[snapPtr]!.date <= date) {
      latest = snaps[snapPtr]!.value;
      snapPtr += 1;
    }
    return latest ?? account.balancePence;
  });
}

function monthNetByPeriod(ledger: Ledger): Map<string, number> {
  const nets = new Map<string, number>();
  for (const transaction of ledger.transactions) {
    if (transaction.category === 'transfer' || transaction.isTransfer) continue;
    const month = monthKey(transaction.date);
    let net = nets.get(month) ?? 0;
    if (transaction.direction === 'in' && transaction.category === 'income') net += transaction.amount;
    if (transaction.direction === 'out') net -= transaction.amount;
    nets.set(month, net);
  }
  return nets;
}

export function buildBalanceSeries(
  ledger: Ledger,
  asOfISO: string,
  granularity: 'day' | 'week' | 'month' | 'year' = 'month',
  options?: { maxMonths?: number | null; fromMonth?: string; toMonth?: string },
): {
  points: BalancePoint[];
  missingBalances: boolean;
  /**
   * Bank accounts with no absolute balance anchor. Their values are a running total from £0, so
   * points include them only as a relative shape and must not be shown as real balances.
   */
  unanchoredAccountIds: string[];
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
  const unanchoredAccountIds = new Set<string>();

  const periods =
    granularity === 'day'
      ? (() => {
          const monthSet = new Set(months);
          const dates = new Set<string>();
          for (const tx of ledger.transactions) {
            if (monthSet.has(monthKey(tx.date)) && tx.date <= asOfISO) dates.add(tx.date);
          }
          for (const anchor of ledger.accountBalances) {
            if (monthSet.has(monthKey(anchor.date)) && anchor.date <= asOfISO) dates.add(anchor.date);
          }
          if (dates.size > 0 && monthSet.has(monthKey(asOfISO))) dates.add(asOfISO);
          return [...dates]
            .sort()
            .map((date) => ({ period: date, date, label: date.slice(5) }));
        })()
      : months.map((month) => ({ period: month, date: lastDayOfMonth(month), label: month.slice(5) }));

  const dates = periods.map((item) => item.date);
  const bankBalances = banks.map((account) => ({
    account,
    values: balancesOnDates(ledger, account.id, dates),
  }));
  const investmentBalances = investments.map((account) => ({
    account,
    values: investmentBalancesOnDates(ledger, account, dates),
  }));
  const creditBalances = credits.map((account) => ({
    account,
    values: balancesOnDates(ledger, account.id, dates),
  }));
  const monthNets = granularity === 'day' ? null : monthNetByPeriod(ledger);

  const points: BalancePoint[] = periods.map((item, index) => {
    const byAccount: BalancePoint['byAccount'] = [];
    let bankPence = 0;
    for (const { account, values } of bankBalances) {
      if (account.needsStartingBalance) {
        missingBalances = true;
        unanchoredAccountIds.add(account.id);
      }
      const value = values[index] ?? null;
      if (value === null) {
        missingBalances = true;
        continue;
      }
      bankPence += granularity === 'day' ? value : Math.max(value, 0);
      byAccount.push({ accountId: account.id, name: account.name, balancePence: value });
    }
    let investmentPence = 0;
    for (const { account, values } of investmentBalances) {
      const value = values[index] ?? account.balancePence;
      investmentPence += value;
      byAccount.push({ accountId: account.id, name: account.name, balancePence: value });
    }
    let owedPence = 0;
    for (const { account, values } of creditBalances) {
      const value = values[index] ?? account.balancePence;
      owedPence += Math.max(value, 0);
    }
    const totalPence = bankPence + investmentPence;
    return {
      period: item.period,
      label: item.label,
      totalPence,
      bankPence,
      netPence: monthNets?.get(item.period) ?? 0,
      owedPence,
      byAccount,
    };
  });

  return { points, missingBalances, unanchoredAccountIds: [...unanchoredAccountIds] };
}

export function accountShade(index: number): string {
  const shades = ['#8B6DF8', '#C4B5FD', '#A78BFA', '#7C6AD9', '#4ADE9B', '#9B8AFB'];
  return shades[index % shades.length]!;
}

export type { Account };
