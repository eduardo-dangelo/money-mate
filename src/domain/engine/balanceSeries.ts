import { addMonths, monthKey } from '../dates';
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

export type BalanceBreakdownRow = {
  period: string;
  totalPence: number;
  bankPence: number;
  investmentPence: number;
  netPence: number;
  changePence: number | null;
  projected: boolean;
  byAccount: { accountId: string; name: string; balancePence: number }[];
};

/** Chart strip + look-ahead used by Snapshot Account balance — history then 3 projected months. */
export function buildBalanceBreakdown(
  ledger: Ledger,
  asOfISO: string,
  options: { fromMonth: string; toMonth: string },
): {
  rows: BalanceBreakdownRow[];
  historyCount: number;
  currentTotalPence: number;
  currentBankPence: number;
  currentInvestmentPence: number;
  monthlyDeltaPence: number;
  accounts: { id: string; name: string; type: string; balancePence: number }[];
  missingBalances: boolean;
} {
  const { points, missingBalances } = buildBalanceSeries(ledger, asOfISO, 'month', {
    fromMonth: options.fromMonth,
    toMonth: options.toMonth,
  });

  const history: BalanceBreakdownRow[] = points.map((point, index) => {
    const prev = index > 0 ? points[index - 1]!.totalPence : null;
    return {
      period: point.period,
      totalPence: point.totalPence,
      bankPence: point.bankPence,
      investmentPence: point.totalPence - point.bankPence,
      netPence: point.netPence,
      changePence: prev === null ? null : point.totalPence - prev,
      projected: false,
      byAccount: point.byAccount,
    };
  });

  const last = history[history.length - 1];
  const activeSaving = ledger.tweaks.filter((tweak) => tweak.isActive).reduce((sum, tweak) => sum + tweak.monthlySaving, 0);
  const monthlyDeltaPence = ledger.projection.structuralNetPence + activeSaving;
  const projected: BalanceBreakdownRow[] = last
    ? [1, 2, 3].map((offset) => {
        const period = addMonths(`${last.period}-01`, offset).slice(0, 7);
        const totalPence = last.totalPence + monthlyDeltaPence * offset;
        const prevTotal = last.totalPence + monthlyDeltaPence * (offset - 1);
        return {
          period,
          totalPence,
          bankPence: last.bankPence,
          investmentPence: last.investmentPence,
          netPence: monthlyDeltaPence,
          changePence: totalPence - prevTotal,
          projected: true,
          byAccount: [],
        };
      })
    : [];

  const rows = [...history, ...projected];
  const accountType = new Map(ledger.accounts.map((account) => [account.id, account.type]));
  const accounts = (last?.byAccount ?? []).map((item) => ({
    id: item.accountId,
    name: item.name,
    type: accountType.get(item.accountId) ?? 'current',
    balancePence: item.balancePence,
  }));

  return {
    rows,
    historyCount: history.length,
    currentTotalPence: last?.totalPence ?? 0,
    currentBankPence: last?.bankPence ?? 0,
    currentInvestmentPence: last?.investmentPence ?? 0,
    monthlyDeltaPence,
    accounts,
    missingBalances,
  };
}

export type BalancePivotRow = {
  key: string;
  label: string;
  signed?: boolean;
  values: Record<string, number | null>;
};

export type BalancePivotBlock = {
  id: string;
  title: string;
  rows: BalancePivotRow[];
};

/** Trends-style pivot of logged history months (excludes look-ahead). */
export function buildBalancePivotTable(rows: BalanceBreakdownRow[]): {
  months: string[];
  blocks: BalancePivotBlock[];
} {
  const history = rows.filter((row) => !row.projected);
  const months = history.map((row) => row.period);

  const overview: BalancePivotRow[] = [
    { key: 'total', label: 'Combined total', values: {} },
    { key: 'bank', label: 'Bank', values: {} },
    { key: 'investments', label: 'Investments', values: {} },
    { key: 'net', label: 'Net (in − out)', signed: true, values: {} },
    { key: 'change', label: 'Change vs prior', signed: true, values: {} },
  ];

  const accountOrder: { id: string; name: string }[] = [];
  const seen = new Set<string>();
  for (const row of history) {
    for (const account of row.byAccount) {
      if (seen.has(account.accountId)) continue;
      seen.add(account.accountId);
      accountOrder.push({ id: account.accountId, name: account.name });
    }
  }

  for (const row of history) {
    overview[0]!.values[row.period] = row.totalPence;
    overview[1]!.values[row.period] = row.bankPence;
    overview[2]!.values[row.period] = row.investmentPence;
    overview[3]!.values[row.period] = row.netPence;
    overview[4]!.values[row.period] = row.changePence;
  }

  const accountBlocks: BalancePivotBlock[] = accountOrder.map((account) => {
    const values: Record<string, number | null> = {};
    for (const row of history) {
      const match = row.byAccount.find((item) => item.accountId === account.id);
      values[row.period] = match ? match.balancePence : null;
    }
    return {
      id: account.id,
      title: account.name,
      rows: [{ key: 'balance', label: 'Account balance', values }],
    };
  });

  return {
    months,
    blocks: [{ id: 'overview', title: 'Overview', rows: overview }, ...accountBlocks],
  };
}

export function accountShade(index: number): string {
  const shades = ['#8B6DF8', '#C4B5FD', '#A78BFA', '#7C6AD9', '#4ADE9B', '#9B8AFB'];
  return shades[index % shades.length]!;
}

export type { Account };
