import { normalizeLedger, type Ledger, type ProjectionBaseline } from '../types';
import { syncSourceAccounts } from './accounts';
import { detectRecurring, seriesForProvider } from './recurring';
import { generateTweaks } from './tweaks';

function derivedProjection(ledger: Ledger): ProjectionBaseline {
  if (ledger.projection.openingBalancePence !== 0 || ledger.projection.structuralNetPence !== 0) {
    return ledger.projection;
  }
  const months = [...new Set(ledger.transactions.map((transaction) => transaction.date.slice(0, 7)))].sort();
  if (months.length === 0) return ledger.projection;
  const nets = months.map((month) => {
    const rows = ledger.transactions.filter((transaction) => transaction.date.startsWith(month));
    const comingIn = rows.filter((transaction) => transaction.direction === 'in').reduce((sum, transaction) => sum + transaction.amount, 0);
    const goingOut = rows.filter((transaction) => transaction.direction === 'out').reduce((sum, transaction) => sum + transaction.amount, 0);
    return comingIn - goingOut;
  });
  const structuralNetPence = Math.round(nets.reduce((sum, net) => sum + net, 0) / nets.length);
  return {
    openingBalancePence: Math.max(0, nets[nets.length - 1]),
    structuralNetPence,
  };
}

export function prepareLedger(ledger: Ledger, asOfISO: string): Ledger {
  ledger = syncSourceAccounts(normalizeLedger(ledger), asOfISO);
  const projection = derivedProjection(ledger);
  const series = detectRecurring(ledger.transactions);
  const recurringIds = new Set(series.flatMap((item) => item.transactionIds));
  const transactions = ledger.transactions.map((transaction) => ({
    ...transaction,
    isRecurring: recurringIds.has(transaction.id),
  }));
  const agreements = ledger.agreements.map((agreement) => {
    const match = seriesForProvider(series, agreement.provider);
    return {
      ...agreement,
      priceDeltaMonthly: match?.priceDeltaMonthly ?? null,
    };
  });
  const next: Ledger = { ...ledger, projection, transactions, agreements };
  return { ...next, tweaks: generateTweaks(next, series, asOfISO) };
}
