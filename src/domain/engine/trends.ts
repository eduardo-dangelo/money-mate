import { monthKey } from '../dates';
import { merchantKey } from '../merchants';
import type { Ledger, Transaction } from '../types';
import { buildSnapshot, listMonths } from './snapshot';

export type TrendsPeriod = 1 | 3 | 6;

export type MonthTrend = {
  month: string;
  comingIn: number;
  goingOut: number;
  leftover: number;
  onTrack: boolean;
  essentials: number;
  agreements: number;
  everyday: number;
  subscriptions: number;
};

export type SpendShare = {
  key: string;
  label: string;
  amount: number;
  share: number;
  visits?: number;
};

export type AveragePoint = {
  key: string;
  label: string;
  amount: number;
  delta: number;
  direction: 'up' | 'down' | 'flat';
};

export type TrendsSummary = {
  months: MonthTrend[];
  totalIn: number;
  totalOut: number;
  totalNet: number;
  averageIn: number;
  averageOut: number;
  averageLeftover: number;
  averageEssentials: number;
  averageAgreements: number;
  averageEveryday: number;
  averageSubscriptions: number;
  averages: AveragePoint[];
  whereItGoes: SpendShare[];
  topMerchants: SpendShare[];
};

function filterTx(ledger: Ledger, months: Set<string>, accountId: string | null): Transaction[] {
  return ledger.transactions.filter((item) => {
    if (!months.has(monthKey(item.date))) return false;
    if (accountId && item.accountId !== accountId) return false;
    return true;
  });
}

function sumCategory(transactions: Transaction[], category: Transaction['category']): number {
  return transactions
    .filter((item) => item.direction === 'out' && item.category === category)
    .reduce((sum, item) => sum + item.amount, 0);
}

function averagePoint(key: string, label: string, current: number, previous: number): AveragePoint {
  const delta = current - previous;
  return {
    key,
    label,
    amount: current,
    delta,
    direction: delta > 0 ? 'up' : delta < 0 ? 'down' : 'flat',
  };
}

export function buildTrends(
  ledger: Ledger,
  asOfISO: string,
  period: TrendsPeriod = 6,
  accountId: string | null = null,
): TrendsSummary {
  const allMonths = listMonths(ledger).filter((month) => month <= monthKey(asOfISO));
  const selected = allMonths.slice(0, period).reverse();
  const prior = allMonths.slice(period, period * 2).reverse();
  const selectedSet = new Set(selected);
  const priorSet = new Set(prior);

  const months: MonthTrend[] = selected.map((month) => {
    const snapshot = buildSnapshot(
      accountId
        ? {
            ...ledger,
            transactions: ledger.transactions.filter((item) => item.accountId === accountId || item.accountId === null),
          }
        : ledger,
      month,
      asOfISO,
    );
    const monthTx = filterTx(ledger, new Set([month]), accountId);
    const subscriptions = sumCategory(monthTx, 'subscriptions');
    const everydayOnly = sumCategory(monthTx, 'everyday');
    return {
      month,
      comingIn: snapshot.comingIn,
      goingOut: snapshot.goingOut,
      leftover: snapshot.surplus,
      onTrack: snapshot.onTrack,
      essentials: snapshot.essentials,
      agreements: snapshot.agreements,
      everyday: everydayOnly,
      subscriptions,
    };
  });

  const count = Math.max(months.length, 1);
  const totalIn = months.reduce((sum, item) => sum + item.comingIn, 0);
  const totalOut = months.reduce((sum, item) => sum + item.goingOut, 0);
  const totalNet = totalIn - totalOut;
  const averageIn = Math.round(totalIn / count);
  const averageOut = Math.round(totalOut / count);
  const averageLeftover = Math.round(totalNet / count);
  const averageEssentials = Math.round(months.reduce((sum, item) => sum + item.essentials, 0) / count);
  const averageAgreements = Math.round(months.reduce((sum, item) => sum + item.agreements, 0) / count);
  const averageEveryday = Math.round(months.reduce((sum, item) => sum + item.everyday, 0) / count);
  const averageSubscriptions = Math.round(months.reduce((sum, item) => sum + item.subscriptions, 0) / count);

  const priorTx = filterTx(ledger, priorSet, accountId);
  const priorCount = Math.max(prior.length, 1);
  const priorIn = Math.round(
    priorTx.filter((item) => item.direction === 'in' && item.category === 'income').reduce((sum, item) => sum + item.amount, 0) /
      priorCount,
  );
  const priorOut = Math.round(
    priorTx
      .filter((item) => item.direction === 'out' && item.category !== 'transfer')
      .reduce((sum, item) => sum + item.amount, 0) / priorCount,
  );
  const priorLeftover = priorIn - priorOut;
  const priorEssentials = Math.round(sumCategory(priorTx, 'essentials') / priorCount);
  const priorAgreements = Math.round(sumCategory(priorTx, 'agreements') / priorCount);
  const priorEveryday = Math.round(sumCategory(priorTx, 'everyday') / priorCount);
  const priorSubscriptions = Math.round(sumCategory(priorTx, 'subscriptions') / priorCount);

  const averages: AveragePoint[] = [
    averagePoint('in', 'Coming in', averageIn, prior.length ? priorIn : averageIn),
    averagePoint('out', 'Going out', averageOut, prior.length ? priorOut : averageOut),
    averagePoint('left', 'Left over', averageLeftover, prior.length ? priorLeftover : averageLeftover),
    averagePoint('essentials', 'Essentials', averageEssentials, prior.length ? priorEssentials : averageEssentials),
    averagePoint('agreements', 'Agreements', averageAgreements, prior.length ? priorAgreements : averageAgreements),
    averagePoint('everyday', 'Everyday', averageEveryday, prior.length ? priorEveryday : averageEveryday),
    averagePoint(
      'subscriptions',
      'Subscriptions',
      averageSubscriptions,
      prior.length ? priorSubscriptions : averageSubscriptions,
    ),
  ];

  const categoryTotals = {
    essentials: months.reduce((sum, item) => sum + item.essentials, 0),
    agreements: months.reduce((sum, item) => sum + item.agreements, 0),
    everyday: months.reduce((sum, item) => sum + item.everyday, 0),
    subscriptions: months.reduce((sum, item) => sum + item.subscriptions, 0),
  };
  const categorySum =
    categoryTotals.essentials + categoryTotals.agreements + categoryTotals.everyday + categoryTotals.subscriptions || 1;
  const whereItGoes: SpendShare[] = [
    { key: 'essentials', label: 'Essentials', amount: categoryTotals.essentials, share: categoryTotals.essentials / categorySum },
    { key: 'agreements', label: 'Agreements', amount: categoryTotals.agreements, share: categoryTotals.agreements / categorySum },
    { key: 'everyday', label: 'Everyday', amount: categoryTotals.everyday, share: categoryTotals.everyday / categorySum },
    {
      key: 'subscriptions',
      label: 'Subscriptions',
      amount: categoryTotals.subscriptions,
      share: categoryTotals.subscriptions / categorySum,
    },
  ];

  const windowTx = filterTx(ledger, selectedSet, accountId).filter(
    (item) => item.direction === 'out' && item.category !== 'transfer',
  );
  const merchantTotals = new Map<string, { label: string; amount: number; visits: number }>();
  for (const transaction of windowTx) {
    const key = merchantKey(transaction.merchant);
    const existing = merchantTotals.get(key) ?? { label: transaction.merchant, amount: 0, visits: 0 };
    existing.amount += transaction.amount;
    existing.visits += 1;
    merchantTotals.set(key, existing);
  }
  const merchantSum = [...merchantTotals.values()].reduce((sum, item) => sum + item.amount, 0) || 1;
  const topMerchants = [...merchantTotals.entries()]
    .map(([key, value]) => ({
      key,
      label: value.label,
      amount: value.amount,
      share: value.amount / merchantSum,
      visits: value.visits,
    }))
    .sort((left, right) => right.amount - left.amount)
    .slice(0, 10);

  return {
    months,
    totalIn,
    totalOut,
    totalNet,
    averageIn,
    averageOut,
    averageLeftover,
    averageEssentials,
    averageAgreements,
    averageEveryday,
    averageSubscriptions,
    averages,
    whereItGoes,
    topMerchants,
  };
}
