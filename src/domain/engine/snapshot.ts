import { daysBetween, formatDayMonth, monthKey, paydayISO } from '../dates';
import { isEnergy } from '../merchants';
import type { Agreement, Ledger } from '../types';

export type ComingUpIcon = 'car' | 'card' | 'energy' | 'bnpl' | 'loan';

export type ComingUpItem = {
  id: string;
  provider: string;
  detail: string;
  amount: number;
  date: string;
  priceDeltaMonthly: number | null;
  icon: ComingUpIcon;
};

export type MonthSnapshot = {
  month: string;
  comingIn: number;
  goingOut: number;
  essentials: number;
  agreements: number;
  everyday: number;
  surplus: number;
  /** Surplus available to spend / save this month. */
  availablePence: number;
  onTrack: boolean;
  payday: string;
  daysUntilPayday: number;
  dailyAllowance: number;
  pacing: number;
  comingUp: ComingUpItem[];
};

function iconFor(agreement: Agreement): ComingUpIcon {
  if (isEnergy(agreement.provider)) return 'energy';
  if (agreement.type === 'car_finance') return 'car';
  if (agreement.type === 'credit_card') return 'card';
  if (agreement.type === 'bnpl') return 'bnpl';
  return 'loan';
}

export function pacingRatio(asOfISO: string, month: string, paydayDay: number): number {
  const start = `${month}-01`;
  const payday = paydayISO(month, paydayDay);
  if (asOfISO <= start) return 0;
  if (asOfISO >= payday) return 1;
  const elapsed = daysBetween(start, asOfISO);
  const span = daysBetween(start, payday);
  if (span <= 0) return 1;
  return elapsed / span;
}

function showComingUp(due: string, month: string, asOfISO: string): boolean {
  if (monthKey(due) !== month) return false;
  if (asOfISO < `${month}-01`) return true;
  if (asOfISO.slice(0, 7) === month) return due >= asOfISO;
  return true;
}

export function listMonths(ledger: Ledger): string[] {
  const months = new Set(ledger.transactions.map((transaction) => transaction.date.slice(0, 7)));
  return [...months].sort((left, right) => right.localeCompare(left));
}

export function buildSnapshot(ledger: Ledger, month: string, asOfISO: string): MonthSnapshot {
  const inMonth = ledger.transactions.filter(
    (transaction) => transaction.date.startsWith(month) && transaction.category !== 'transfer',
  );
  const comingIn = inMonth
    .filter((transaction) => transaction.direction === 'in')
    .reduce((sum, transaction) => sum + transaction.amount, 0);
  const essentials = inMonth
    .filter((transaction) => transaction.direction === 'out' && transaction.category === 'essentials')
    .reduce((sum, transaction) => sum + transaction.amount, 0);
  const agreements = inMonth
    .filter((transaction) => transaction.direction === 'out' && transaction.category === 'agreements')
    .reduce((sum, transaction) => sum + transaction.amount, 0);
  const everyday = inMonth
    .filter(
      (transaction) =>
        transaction.direction === 'out' &&
        (transaction.category === 'everyday' || transaction.category === 'subscriptions'),
    )
    .reduce((sum, transaction) => sum + transaction.amount, 0);
  const goingOut = essentials + agreements + everyday;
  const surplus = comingIn - goingOut;
  const availablePence = surplus;
  const payday = paydayISO(month, ledger.profile.paydayDay);
  const daysUntilPayday = Math.max(1, daysBetween(asOfISO, payday));

  const comingUp = ledger.agreements
    .filter((agreement) => showComingUp(agreement.nextDueDate, month, asOfISO))
    .sort((left, right) => left.nextDueDate.localeCompare(right.nextDueDate) || left.provider.localeCompare(right.provider))
    .map((agreement) => {
      const dateLabel = formatDayMonth(agreement.nextDueDate);
      const detail = agreement.monthsLeft ? `${dateLabel} · ${agreement.monthsLeft} mo left` : dateLabel;
      return {
        id: agreement.id,
        provider: agreement.provider,
        detail,
        amount: agreement.monthlyPayment,
        date: agreement.nextDueDate,
        priceDeltaMonthly: agreement.priceDeltaMonthly,
        icon: iconFor(agreement),
      };
    });

  return {
    month,
    comingIn,
    goingOut,
    essentials,
    agreements,
    everyday,
    surplus,
    availablePence,
    onTrack: surplus >= 0,
    payday,
    daysUntilPayday,
    dailyAllowance: availablePence > 0 ? Math.round(availablePence / daysUntilPayday) : 0,
    pacing: pacingRatio(asOfISO, month, ledger.profile.paydayDay),
    comingUp,
  };
}
