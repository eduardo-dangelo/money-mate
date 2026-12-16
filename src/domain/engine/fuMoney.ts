import type { Ledger } from '../types';
import { analysisWindow, latestTotalBalances, sumSpending, txsInMonths } from './analysis';

export type FuMoneySummary = {
  totalBalancesPence: number;
  averageMonthlySpendingPence: number;
  runwayMonths: number;
  surplusPence: number;
  averageIncomePence: number;
};

export function buildFuMoney(ledger: Ledger, asOfISO: string): FuMoneySummary {
  const window = analysisWindow(ledger, asOfISO, 6);
  const monthCount = Math.max(window.months.length, 1);
  const txs = txsInMonths(ledger, window.months);
  const averageMonthlySpendingPence = Math.round(sumSpending(txs) / monthCount);
  const { totalPence: totalBalancesPence } = latestTotalBalances(ledger);
  const runwayMonths =
    averageMonthlySpendingPence > 0 ? Math.round((totalBalancesPence / averageMonthlySpendingPence) * 10) / 10 : 0;

  const income = txs.filter((item) => item.direction === 'in' && item.category === 'income').reduce((sum, item) => sum + item.amount, 0);
  const averageIncomePence = Math.round(income / monthCount);
  const surplusPence = averageIncomePence - averageMonthlySpendingPence;

  return {
    totalBalancesPence,
    averageMonthlySpendingPence,
    runwayMonths,
    surplusPence,
    averageIncomePence,
  };
}

/** @deprecated keep for tests that still call unavoidable helpers via re-export */
export { sumSpending as unavoidableSpend } from './analysis';
