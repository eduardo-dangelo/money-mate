import { monthKey } from '../dates';
import type { Ledger } from '../types';
import { isIncome, isSpending, roundHalfUpPounds, txsInMonths } from './analysis';
import { listMonths } from './snapshot';

export type TotalsBarPeriod = {
  period: string;
  label: string;
  incomePence: number;
  expensesPence: number;
  creditCardPence: number;
  netPence: number;
};

export function buildTotalsChart(
  ledger: Ledger,
  asOfISO: string,
  accountIds: string[] | null = null,
): { periods: TotalsBarPeriod[]; hasCreditCards: boolean } {
  const asOfMonth = monthKey(asOfISO);
  const months = listMonths(ledger).filter((month) => month <= asOfMonth).slice(0, 6).reverse();
  const hasCreditCards = ledger.accounts.some((account) => account.type === 'credit_card') || ledger.agreements.some((item) => item.type === 'credit_card');
  const creditAccountIds = new Set(ledger.accounts.filter((account) => account.type === 'credit_card').map((account) => account.id));

  const periods = months.map((month) => {
    const txs = txsInMonths(ledger, [month], accountIds);
    const incomePence = roundHalfUpPounds(txs.filter(isIncome).reduce((sum, item) => sum + item.amount, 0));
    const creditCardPence = roundHalfUpPounds(
      txs
        .filter((item) => item.direction === 'out' && item.accountId && creditAccountIds.has(item.accountId))
        .reduce((sum, item) => sum + item.amount, 0),
    );
    const expensesPence = roundHalfUpPounds(
      txs.filter((item) => isSpending(item) && !(item.accountId && creditAccountIds.has(item.accountId))).reduce((sum, item) => sum + item.amount, 0),
    );
    const netPence = incomePence - expensesPence - creditCardPence;
    return {
      period: month,
      label: month.slice(5),
      incomePence,
      expensesPence,
      creditCardPence,
      netPence,
    };
  });

  return { periods, hasCreditCards };
}
