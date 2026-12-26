import { addDays, parseUkDate } from '../domain/dates';
import type { AccountHint, BalanceAnchorInput } from '../domain/engine/accounts';
import { categoriseMerchant, isEnergy, isSubscription, merchantKey } from '../domain/merchants';
import { parsePoundsToPence } from '../domain/money';
import type { Direction } from '../domain/types';
import { parseBankCsv, type ParsedRow } from './csv';

/** UK Open Banking Account and Transaction API v4.0.1 subset used by the mock converter. */

export type OBCreditDebitCode = 'Credit' | 'Debit';

export type OBActiveOrHistoricCurrencyAndAmount = {
  Amount: string;
  Currency: string;
};

export type OBTransactionCashBalance = {
  CreditDebitIndicator: OBCreditDebitCode;
  Type: 'ITBD';
  Amount: OBActiveOrHistoricCurrencyAndAmount;
};

export type OBMerchantDetails1 = {
  MerchantName?: string;
  MerchantCategoryCode?: string;
};

export type OBTransaction6 = {
  AccountId: string;
  TransactionId?: string;
  CreditDebitIndicator: OBCreditDebitCode;
  Status: 'BOOK';
  BookingDateTime: string;
  TransactionInformation?: string;
  Amount: OBActiveOrHistoricCurrencyAndAmount;
  Balance?: OBTransactionCashBalance;
  MerchantDetails?: OBMerchantDetails1;
  /** Mock flag: repayment already counted on the NatWest current account. */
  InternalTransfer?: boolean;
};

export type OBReadTransaction6 = {
  Data: { Transaction: OBTransaction6[] };
  Links: { Self: string };
  Meta: { TotalPages: number };
};

export type OpenBankingStatement = {
  adapter: string;
  accountId: string;
  account: AccountHint;
  payload: OBReadTransaction6;
};

const CURRENCY = 'GBP';

const CSV_ACCOUNTS: Record<string, AccountHint> = {
  monzo: { provider: 'Monzo', name: null, mask: null, type: 'current' },
  starling: { provider: 'Starling', name: null, mask: null, type: 'current' },
  lloyds: { provider: 'Lloyds', name: null, mask: null, type: 'current' },
  hsbc: { provider: 'HSBC', name: null, mask: null, type: 'current' },
  natwest: { provider: 'NatWest', name: null, mask: null, type: 'current' },
  barclays: { provider: 'Barclays', name: null, mask: null, type: 'current' },
  amex: { provider: 'American Express', name: null, mask: null, type: 'credit_card' },
  barclaycard: { provider: 'Barclaycard', name: null, mask: null, type: 'credit_card' },
};

/** ISO 18245 codes we can infer from the app's merchant keywords. */
const MCC_BY_KEYWORD: { match: string; mcc: string }[] = [
  { match: 'tesco', mcc: '5411' },
  { match: 'sainsbury', mcc: '5411' },
  { match: 'asda', mcc: '5411' },
  { match: 'aldi', mcc: '5411' },
  { match: 'lidl', mcc: '5411' },
  { match: 'morrisons', mcc: '5411' },
  { match: 'waitrose', mcc: '5411' },
  { match: 'uber', mcc: '4121' },
  { match: 'tfl', mcc: '4111' },
  { match: 'transport for london', mcc: '4111' },
  { match: 'netflix', mcc: '4899' },
  { match: 'spotify', mcc: '4899' },
  { match: 'amazon', mcc: '5942' },
];

export function unsignedAmount(pence: number): string {
  const absolute = Math.abs(pence);
  return `${Math.floor(absolute / 100)}.${String(absolute % 100).padStart(2, '0')}`;
}

export function bookingDateTime(dateISO: string): string {
  return `${dateISO}T00:00:00+00:00`;
}

function merchantCategoryCode(merchant: string): string | undefined {
  const key = merchantKey(merchant);
  const known = MCC_BY_KEYWORD.find((item) => key.includes(item.match));
  if (known) return known.mcc;
  if (isEnergy(merchant)) return '4900';
  if (isSubscription(merchant)) return '4899';
  const category = categoriseMerchant(merchant, 'out');
  if (category === 'essentials') return '5411';
  return undefined;
}

function balanceBlock(balancePence: number): OBTransactionCashBalance {
  return {
    CreditDebitIndicator: balancePence < 0 ? 'Debit' : 'Credit',
    Type: 'ITBD',
    Amount: { Amount: unsignedAmount(balancePence), Currency: CURRENCY },
  };
}

export function rowToTransaction(row: ParsedRow, accountId: string): OBTransaction6 {
  const mcc = merchantCategoryCode(row.merchant);
  return {
    AccountId: accountId,
    ...(row.transactionId ? { TransactionId: row.transactionId } : {}),
    CreditDebitIndicator: row.direction === 'in' ? 'Credit' : 'Debit',
    Status: 'BOOK',
    BookingDateTime: bookingDateTime(row.date),
    TransactionInformation: row.description ?? row.merchant,
    Amount: { Amount: unsignedAmount(row.amountPence), Currency: CURRENCY },
    ...(row.balancePence != null ? { Balance: balanceBlock(row.balancePence) } : {}),
    MerchantDetails: {
      MerchantName: row.merchant,
      ...(mcc ? { MerchantCategoryCode: mcc } : {}),
    },
  };
}

export function transactionsPayload(accountId: string, rows: ParsedRow[]): OBReadTransaction6 {
  return {
    Data: { Transaction: rows.map((row) => rowToTransaction(row, accountId)) },
    Links: { Self: `https://mock.openbanking.local/accounts/${accountId}/transactions` },
    Meta: { TotalPages: 1 },
  };
}

function accountHintFor(adapter: string, text: string): AccountHint {
  const known = CSV_ACCOUNTS[adapter];
  if (known) return known;
  const named = /\b(monzo|starling|lloyds|hsbc|natwest|barclays|barclaycard|amex|american express|revolut|santander|halifax|nationwide)\b/i.exec(text);
  const provider = named ? named[1]!.replace(/^./, (char) => char.toUpperCase()) : 'Bank account';
  const type = /american express|amex|barclaycard|credit card/i.test(text) ? 'credit_card' : 'current';
  return { provider, name: null, mask: null, type };
}

function accountIdFor(hint: AccountHint): string {
  return `mock-${hint.provider.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
}

const MONEY = /-?£?\s*\d{1,3}(?:,\d{3})*(?:\.\d{2})|-?£?\s*\d+\.\d{2}/g;
const DATE_AT_START =
  /^(\d{4}-\d{2}-\d{2}|\d{1,2}[\/\-.]\d{1,2}[\/\-.]\d{2,4}|\d{1,2}\s+[A-Za-z]{3,}\s+\d{4})\b/;

/**
 * Best-effort parse of extracted PDF / pasted statement text: one transaction per line that
 * starts with a date and contains at least one money amount. Two trailing amounts are read as
 * amount then running balance.
 */
export function parseStatementLines(text: string): ParsedRow[] {
  const rows: ParsedRow[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    const dateMatch = DATE_AT_START.exec(line);
    if (!dateMatch) continue;
    const date = parseUkDate(dateMatch[1]!);
    if (!date) continue;
    const rest = line.slice(dateMatch[0].length).trim();
    const amounts = [...rest.matchAll(MONEY)].map((match) => match[0]);
    if (amounts.length === 0) continue;
    const amountRaw = amounts.length >= 2 ? amounts[amounts.length - 2]! : amounts[0]!;
    const balanceRaw = amounts.length >= 2 ? amounts[amounts.length - 1]! : null;
    const amount = parsePoundsToPence(amountRaw);
    if (amount === null || amount === 0) continue;
    const merchant = rest
      .replace(MONEY, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (!merchant) continue;
    const balance = balanceRaw ? parsePoundsToPence(balanceRaw) : null;
    // Signed negatives are money out. Unsigned amounts default to money out unless the line reads as a credit.
    const creditHint = /\b(?:cr|credit|salary|refund)\b/i.test(line);
    const direction: Direction = amount < 0 || amountRaw.includes('-') ? 'out' : creditHint ? 'in' : 'out';
    rows.push({
      date,
      merchant,
      amountPence: Math.abs(amount),
      direction,
      ...(balance !== null ? { balancePence: balance } : {}),
      description: merchant,
    });
  }
  return rows;
}

/** Convert CSV or extracted statement text into an Open Banking v4.0.1 transactions payload. */
export function convertStatementText(text: string): OpenBankingStatement | null {
  const csv = parseBankCsv(text);
  const adapter = csv?.adapter ?? 'statement-text';
  const rows = csv?.rows ?? parseStatementLines(text);
  if (rows.length === 0) return null;
  const account = accountHintFor(adapter, text);
  const accountId = accountIdFor(account);
  return {
    adapter,
    accountId,
    account,
    payload: transactionsPayload(accountId, rows),
  };
}

function penceFromAmount(amount: OBActiveOrHistoricCurrencyAndAmount, indicator: OBCreditDebitCode): number {
  const parsed = parsePoundsToPence(amount.Amount);
  if (parsed === null) return 0;
  return indicator === 'Debit' ? -Math.abs(parsed) : Math.abs(parsed);
}

/** Adapter: Open Banking transactions → the same parsed rows the CSV path produces. */
export function openBankingToRows(payload: OBReadTransaction6): ParsedRow[] {
  return payload.Data.Transaction.flatMap((transaction) => {
    const date = parseUkDate(transaction.BookingDateTime);
    const amount = parsePoundsToPence(transaction.Amount.Amount);
    const merchant = transaction.MerchantDetails?.MerchantName?.trim() || transaction.TransactionInformation?.trim() || '';
    if (!date || amount === null || amount === 0 || !merchant) return [];
    const balance =
      transaction.Balance != null
        ? penceFromAmount(transaction.Balance.Amount, transaction.Balance.CreditDebitIndicator)
        : null;
    return [
      {
        date,
        merchant,
        amountPence: Math.abs(amount),
        direction: transaction.CreditDebitIndicator === 'Credit' ? 'in' : 'out',
        ...(balance !== null ? { balancePence: balance } : {}),
        ...(transaction.TransactionInformation && transaction.TransactionInformation !== merchant
          ? { description: transaction.TransactionInformation }
          : {}),
        ...(transaction.TransactionId ? { transactionId: transaction.TransactionId } : {}),
        ...(transaction.InternalTransfer ? { isTransfer: true } : {}),
      },
    ];
  });
}

/** Closing balance anchors from each day's last running balance, plus the opening balance before the first row. */
export function anchorsFromRows(rows: ParsedRow[]): BalanceAnchorInput[] {
  const withBalance = rows.filter((row) => row.balancePence != null);
  if (withBalance.length === 0) return [];
  const chronological = [...withBalance].sort((left, right) => left.date.localeCompare(right.date));
  const first = chronological[0]!;
  const signedFirst = first.direction === 'in' ? first.amountPence : -first.amountPence;
  const opening = first.balancePence! - signedFirst;
  const byDate = new Map<string, number>();
  for (const row of chronological) byDate.set(row.date, row.balancePence!);
  const anchors: BalanceAnchorInput[] = [{ date: addDays(first.date, -1), balancePence: opening }];
  for (const [date, balancePence] of byDate) anchors.push({ date, balancePence });
  return anchors;
}
