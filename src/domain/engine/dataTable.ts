import { monthKey } from '../dates';
import type { Account, Ledger } from '../types';
import { isIncome, isSpending, txsInMonths } from './analysis';
import { listMonths } from './snapshot';

export type DataTableRow = {
  key: string;
  label: string;
  values: Record<string, number | null>;
};

export type DataTableBlock = {
  accountId: string | null;
  title: string;
  provider: string;
  rows: DataTableRow[];
};

function lastBalance(ledger: Ledger, accountId: string, month: string): number | null {
  const date = `${month}-28`;
  const anchors = ledger.accountBalances
    .filter((item) => item.accountId === accountId && item.date.startsWith(month))
    .sort((left, right) => right.date.localeCompare(left.date));
  if (anchors[0]) return anchors[0].balance;
  const earlier = ledger.accountBalances
    .filter((item) => item.accountId === accountId && item.date <= date)
    .sort((left, right) => right.date.localeCompare(left.date));
  return earlier[0]?.balance ?? null;
}

function daysInMonth(month: string): number {
  const [y, m] = month.split('-').map(Number);
  return new Date(Date.UTC(y!, m!, 0)).getUTCDate();
}

export function buildDataTable(
  ledger: Ledger,
  asOfISO: string,
  options?: { months?: string[] },
): { months: string[]; blocks: DataTableBlock[]; summary: DataTableBlock } {
  const asOfMonth = monthKey(asOfISO);
  const months =
    options?.months && options.months.length > 0
      ? options.months.slice()
      : listMonths(ledger)
          .filter((month) => month <= asOfMonth)
          .slice(0, 6)
          .reverse();
  const banks = ledger.accounts.filter((account) => account.type === 'current' || account.type === 'savings');
  const investments = ledger.accounts.filter((account) => account.type === 'investment');
  const cards = ledger.accounts.filter((account) => account.type === 'credit_card');

  const blocks: DataTableBlock[] = [];

  for (const account of banks) {
    const linked = cards.filter((card) => card.paidFromAccountId === account.id);
    const rows: DataTableRow[] = [
      { key: 'income', label: 'Income', values: {} },
      { key: 'expenses', label: 'Expenses', values: {} },
    ];
    for (const card of linked) {
      rows.push({ key: `card-${card.id}`, label: card.name, values: {} });
    }
    rows.push({ key: 'savings', label: 'Savings', values: {} });
    rows.push({ key: 'balance', label: 'Account Balance', values: {} });
    if (linked.length) rows.push({ key: 'avgDay', label: 'Average Day Spending', values: {} });

    for (const month of months) {
      const txs = txsInMonths(ledger, [month], [account.id]);
      const income = txs.filter(isIncome).reduce((sum, item) => sum + item.amount, 0);
      const expenses = txs.filter(isSpending).reduce((sum, item) => sum + item.amount, 0);
      let cardSpend = 0;
      for (const card of linked) {
        const cardTxs = txsInMonths(ledger, [month], [card.id]);
        const amount = cardTxs.filter((item) => item.direction === 'out').reduce((sum, item) => sum + item.amount, 0);
        rows.find((row) => row.key === `card-${card.id}`)!.values[month] = amount;
        cardSpend += amount;
      }
      rows.find((row) => row.key === 'income')!.values[month] = income;
      rows.find((row) => row.key === 'expenses')!.values[month] = expenses;
      rows.find((row) => row.key === 'savings')!.values[month] = income - expenses - cardSpend;
      rows.find((row) => row.key === 'balance')!.values[month] = lastBalance(ledger, account.id, month);
      const avgDay = rows.find((row) => row.key === 'avgDay');
      if (avgDay) avgDay.values[month] = Math.round((expenses + cardSpend) / daysInMonth(month));
    }
    blocks.push({ accountId: account.id, title: account.name, provider: account.provider, rows });
  }

  for (const card of cards.filter((item) => !item.paidFromAccountId)) {
    const rows: DataTableRow[] = [{ key: 'spend', label: card.name, values: {} }];
    for (const month of months) {
      const txs = txsInMonths(ledger, [month], [card.id]);
      rows[0]!.values[month] = txs.filter((item) => item.direction === 'out').reduce((sum, item) => sum + item.amount, 0);
    }
    blocks.push({ accountId: card.id, title: card.name, provider: card.provider, rows });
  }

  for (const account of investments) {
    const rows: DataTableRow[] = [
      { key: 'invested', label: 'Invested', values: {} },
      { key: 'value', label: 'Value', values: {} },
    ];
    for (const month of months) {
      const snaps = ledger.investmentSnapshots
        .filter((item) => item.accountId === account.id && item.date.startsWith(month))
        .sort((left, right) => right.date.localeCompare(left.date));
      rows[0]!.values[month] = snaps[0]?.invested ?? null;
      rows[1]!.values[month] = snaps[0]?.value ?? null;
    }
    blocks.push({ accountId: account.id, title: account.name, provider: account.provider, rows });
  }

  const summaryRows: DataTableRow[] = [
    { key: 'income', label: 'Income', values: {} },
    { key: 'expenses', label: 'Expenses', values: {} },
    { key: 'cards', label: 'Credit cards', values: {} },
    { key: 'savings', label: 'Savings', values: {} },
    { key: 'bank', label: 'Bank balance', values: {} },
    { key: 'investments', label: 'Investments value', values: {} },
    { key: 'total', label: 'Total', values: {} },
  ];
  for (const month of months) {
    const txs = txsInMonths(ledger, [month], null);
    const income = txs.filter(isIncome).reduce((sum, item) => sum + item.amount, 0);
    const expenses = txs.filter(isSpending).reduce((sum, item) => sum + item.amount, 0);
    const cardSpend = cards.reduce((sum, card) => {
      return sum + txsInMonths(ledger, [month], [card.id]).filter((item) => item.direction === 'out').reduce((inner, item) => inner + item.amount, 0);
    }, 0);
    const bank = banks.reduce((sum, account) => sum + (lastBalance(ledger, account.id, month) ?? 0), 0);
    const investmentsValue = investments.reduce((sum, account) => {
      const snaps = ledger.investmentSnapshots
        .filter((item) => item.accountId === account.id && item.date.startsWith(month))
        .sort((left, right) => right.date.localeCompare(left.date));
      return sum + (snaps[0]?.value ?? 0);
    }, 0);
    summaryRows[0]!.values[month] = income;
    summaryRows[1]!.values[month] = expenses;
    summaryRows[2]!.values[month] = cardSpend;
    summaryRows[3]!.values[month] = income - expenses - cardSpend;
    summaryRows[4]!.values[month] = bank;
    summaryRows[5]!.values[month] = investmentsValue;
    summaryRows[6]!.values[month] = bank + investmentsValue;
  }

  return {
    months,
    blocks,
    summary: { accountId: null, title: 'All accounts', provider: '', rows: summaryRows },
  };
}

export type { Account };
