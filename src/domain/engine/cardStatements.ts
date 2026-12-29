import { daysBetween } from '../dates';
import type { Account, Ledger, StatementCycle, Transaction } from '../types';

const PAYMENT_MATCH_DAYS = 3;

export type CardStatementDetail = {
  payment: Transaction;
  card: Account | null;
  cycle: StatementCycle | null;
  transactions: Transaction[];
  spendPence: number;
};

function merchantKey(value: string): string {
  return value.toLowerCase();
}

export function isAmexRepayment(transaction: Transaction, ledger: Ledger): boolean {
  if (transaction.direction !== 'out') return false;
  const merchant = merchantKey(transaction.merchant);
  if (!merchant.includes('american exp') && !merchant.includes('american express') && !merchant.includes('amex')) {
    return false;
  }
  const account = ledger.accounts.find((item) => item.id === transaction.accountId);
  return account?.type === 'current' || account?.type === 'savings';
}

function isAmexCard(account: Account): boolean {
  if (account.type !== 'credit_card') return false;
  const label = `${account.provider} ${account.name}`.toLowerCase();
  return label.includes('american express') || label.includes('amex');
}

function statementCyclesForCard(ledger: Ledger, card: Account): StatementCycle[] {
  if (card.statementCycles && card.statementCycles.length > 0) return card.statementCycles;
  return ledger.documents
    .filter(
      (document) =>
        document.accountId === card.id &&
        document.documentType === 'credit_card' &&
        document.periodStart &&
        document.periodEnd,
    )
    .map((document) => ({ start: document.periodStart!, end: document.periodEnd! }))
    .sort((left, right) => left.end.localeCompare(right.end));
}

function cardPaymentCredit(ledger: Ledger, card: Account, payment: Transaction): Transaction | null {
  const matches = ledger.transactions.filter((transaction) => {
    if (transaction.accountId !== card.id) return false;
    if (transaction.direction !== 'in' || !transaction.isTransfer) return false;
    if (transaction.amount !== payment.amount) return false;
    return Math.abs(daysBetween(transaction.date, payment.date)) <= PAYMENT_MATCH_DAYS;
  });
  if (matches.length === 0) return null;
  return (
    matches.sort(
      (left, right) => Math.abs(daysBetween(left.date, payment.date)) - Math.abs(daysBetween(right.date, payment.date)),
    )[0] ?? null
  );
}

function cycleForPayment(cycles: StatementCycle[], paymentDate: string): StatementCycle | null {
  const closed = cycles.filter((cycle) => cycle.end <= paymentDate);
  return closed.at(-1) ?? null;
}

function statementTransactions(ledger: Ledger, card: Account, cycle: StatementCycle): Transaction[] {
  return ledger.transactions
    .filter(
      (transaction) =>
        transaction.accountId === card.id &&
        transaction.date >= cycle.start &&
        transaction.date <= cycle.end &&
        !transaction.isTransfer,
    )
    .sort(
      (left, right) =>
        right.date.localeCompare(left.date) || Math.abs(right.amount) - Math.abs(left.amount) || left.merchant.localeCompare(right.merchant),
    );
}

function statementSpendPence(transactions: Transaction[]): number {
  return transactions.reduce((sum, transaction) => {
    if (transaction.direction === 'out') return sum + transaction.amount;
    return sum - transaction.amount;
  }, 0);
}

/** Resolve the Amex statement a NatWest (or other cash-account) repayment settled. */
export function resolveCardStatement(ledger: Ledger, payment: Transaction): CardStatementDetail | null {
  if (!isAmexRepayment(payment, ledger)) return null;
  const card = ledger.accounts.find(isAmexCard) ?? null;
  if (!card) {
    return { payment, card: null, cycle: null, transactions: [], spendPence: 0 };
  }
  const matchedCredit = cardPaymentCredit(ledger, card, payment);
  const cycle = cycleForPayment(statementCyclesForCard(ledger, card), matchedCredit?.date ?? payment.date);
  if (!cycle) {
    return { payment, card, cycle: null, transactions: [], spendPence: 0 };
  }
  const transactions = statementTransactions(ledger, card, cycle);
  return {
    payment,
    card,
    cycle,
    transactions,
    spendPence: statementSpendPence(transactions),
  };
}
