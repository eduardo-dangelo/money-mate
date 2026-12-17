import type { Ledger } from '../types';
import { analysisWindow, latestTotalBalances, sumIncome, sumSpending, txsInMonths } from './analysis';
import { buildSnapshot } from './snapshot';

/** After income stops, assume spending falls by this fraction (e.g. 0.1 = 10%). */
export const FU_STRESS_SPEND_REDUCTION = 0.1;

export type FuMoneySummary = {
  totalBalancesPence: number;
  averageMonthlySpendingPence: number;
  /** Average spend × (1 − stress reduction); used once income has stopped. */
  stressAdjustedMonthlySpendingPence: number;
  stressSpendReductionPct: number;
  runwayMonths: number;
  surplusPence: number;
  averageIncomePence: number;
};

export type FuAccountContribution = {
  id: string;
  name: string;
  type: string;
  balancePence: number;
};

export type FuMonthBreakdown = {
  month: string;
  spendingPence: number;
  /** What that month’s spend would be at the stress-adjusted rate (assumption). */
  stressAdjustedSpendingPence: number;
  incomePence: number;
  leftoverPence: number;
};

export type FuBreakdown = FuMoneySummary & {
  windowMonths: string[];
  monthCount: number;
  bankBalancesPence: number;
  investmentBalancesPence: number;
  accounts: FuAccountContribution[];
  monthly: FuMonthBreakdown[];
};

function stressAdjustedSpend(averageMonthlySpendingPence: number): number {
  return Math.round(averageMonthlySpendingPence * (1 - FU_STRESS_SPEND_REDUCTION));
}

/**
 * FU runway after income stops. While money is still coming in, normal average
 * spend applies (balance may not drain). Once income stops and the cushion is
 * drawn down, spend at the stress-adjusted rate (10% below average).
 */
function runwayAfterIncomeStops(totalBalancesPence: number, averageMonthlySpendingPence: number): number {
  const drainSpendPence = stressAdjustedSpend(averageMonthlySpendingPence);
  if (drainSpendPence <= 0) return 0;
  return Math.round((totalBalancesPence / drainSpendPence) * 10) / 10;
}

export function buildFuMoney(ledger: Ledger, asOfISO: string): FuMoneySummary {
  const window = analysisWindow(ledger, asOfISO, 6);
  const monthCount = Math.max(window.months.length, 1);
  const txs = txsInMonths(ledger, window.months);
  const averageMonthlySpendingPence = Math.round(sumSpending(txs) / monthCount);
  const stressAdjustedMonthlySpendingPence = stressAdjustedSpend(averageMonthlySpendingPence);
  const { totalPence: totalBalancesPence } = latestTotalBalances(ledger);
  // Walk-away FU: income has stopped, so the whole runway uses the stress rate.
  const runwayMonths = runwayAfterIncomeStops(totalBalancesPence, averageMonthlySpendingPence);

  const averageIncomePence = Math.round(sumIncome(txs) / monthCount);
  const surplusPence = averageIncomePence - averageMonthlySpendingPence;

  return {
    totalBalancesPence,
    averageMonthlySpendingPence,
    stressAdjustedMonthlySpendingPence,
    stressSpendReductionPct: Math.round(FU_STRESS_SPEND_REDUCTION * 100),
    runwayMonths,
    surplusPence,
    averageIncomePence,
  };
}

function cushionAccounts(ledger: Ledger): FuAccountContribution[] {
  const latestSnap = new Map<string, { date: string; value: number }>();
  for (const snap of ledger.investmentSnapshots ?? []) {
    const current = latestSnap.get(snap.accountId);
    if (!current || snap.date > current.date) latestSnap.set(snap.accountId, { date: snap.date, value: snap.value });
  }
  // Match latestTotalBalances: when any investment snapshots exist, only snap-backed investments count.
  const preferInvestmentSnaps = latestSnap.size > 0;

  const rows: FuAccountContribution[] = [];
  for (const account of ledger.accounts) {
    if (account.type === 'credit_card' || account.type === 'loan') continue;
    if (account.type === 'investment') {
      const snap = latestSnap.get(account.id);
      if (preferInvestmentSnaps) {
        if (!snap) continue;
        rows.push({ id: account.id, name: account.name, type: account.type, balancePence: snap.value });
      } else {
        rows.push({
          id: account.id,
          name: account.name,
          type: account.type,
          balancePence: Math.max(account.balancePence, 0),
        });
      }
      continue;
    }
    if (account.type === 'current' || account.type === 'savings') {
      rows.push({
        id: account.id,
        name: account.name,
        type: account.type,
        balancePence: Math.max(account.balancePence, 0),
      });
    }
  }
  return rows.sort((left, right) => right.balancePence - left.balancePence);
}

export function buildFuBreakdown(ledger: Ledger, asOfISO: string): FuBreakdown {
  const summary = buildFuMoney(ledger, asOfISO);
  const window = analysisWindow(ledger, asOfISO, 6);
  const balances = latestTotalBalances(ledger);
  const monthly = [...window.months].reverse().map((month) => {
    const txs = txsInMonths(ledger, [month]);
    const spendingPence = sumSpending(txs);
    const incomePence = sumIncome(txs);
    const leftoverPence = buildSnapshot(ledger, month, asOfISO).surplus;
    return {
      month,
      spendingPence,
      stressAdjustedSpendingPence: stressAdjustedSpend(spendingPence),
      incomePence,
      leftoverPence,
    };
  });

  return {
    ...summary,
    windowMonths: window.months,
    monthCount: Math.max(window.months.length, 1),
    bankBalancesPence: balances.bankPence,
    investmentBalancesPence: balances.investmentPence,
    accounts: cushionAccounts(ledger),
    monthly,
  };
}

/** @deprecated keep for tests that still call unavoidable helpers via re-export */
export { sumSpending as unavoidableSpend } from './analysis';
