import { addDays } from '../dates';
import type { Account, AccountBalance, AccountType, Ledger, Transaction } from '../types';

/** What any input source (statement, CSV, manual, bank API) knows about the account it describes. */
export type AccountHint = {
  provider: string;
  name: string | null;
  mask: string | null;
  type: AccountType;
};

/** A known balance at the end of `date` (owed positive for credit/loan accounts). */
export type BalanceAnchorInput = {
  date: string;
  balancePence: number;
};

export type SourceFeed = {
  /** Document or connection id the transactions and anchors came from. */
  sourceId: string;
  account: AccountHint | null;
  anchors: BalanceAnchorInput[];
};

const LIABILITY_TYPES = new Set<AccountType>(['credit_card', 'loan', 'mortgage']);

function normalise(value: string | null | undefined): string {
  return (value ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function slug(value: string): string {
  return normalise(value).replace(/ /g, '-') || 'account';
}

export function matchAccount(accounts: Account[], hint: AccountHint): Account | null {
  const provider = normalise(hint.provider);
  const candidates = accounts.filter(
    (account) =>
      normalise(account.provider) === provider &&
      account.type === hint.type &&
      !(hint.mask && account.mask && account.mask !== hint.mask),
  );
  if (hint.mask) {
    const byMask = candidates.find((account) => account.mask === hint.mask);
    if (byMask) return byMask;
  }
  if (hint.name) {
    const byName = candidates.find((account) => normalise(account.name) === normalise(hint.name));
    if (byName) return byName;
  }
  return candidates.length === 1 ? candidates[0]! : null;
}

function uniqueAccountId(accounts: Account[], base: string): string {
  const taken = new Set(accounts.map((account) => account.id));
  if (!taken.has(base)) return base;
  let suffix = 2;
  while (taken.has(`${base}-${suffix}`)) suffix += 1;
  return `${base}-${suffix}`;
}

/**
 * Attach one source's transactions and balance anchors to a (matched or new) account.
 * Re-running for the same source replaces its previous anchors and account link.
 */
export function linkSource(ledger: Ledger, feed: SourceFeed): Ledger {
  const accountBalances = ledger.accountBalances.filter((item) => item.sourceId !== feed.sourceId);
  let accounts = ledger.accounts.map((account) =>
    account.sourceIds?.includes(feed.sourceId)
      ? { ...account, sourceIds: account.sourceIds.filter((id) => id !== feed.sourceId) }
      : account,
  );
  if (!feed.account) return { ...ledger, accounts, accountBalances };

  const hint = feed.account;
  const existing = matchAccount(accounts, hint);
  let accountId: string;
  if (existing) {
    accountId = existing.id;
    accounts = accounts.map((account) =>
      account.id === accountId
        ? {
            ...account,
            mask: account.mask ?? hint.mask,
            ...(account.sourceIds ? { sourceIds: [...account.sourceIds, feed.sourceId] } : {}),
          }
        : account,
    );
  } else {
    accountId = uniqueAccountId(accounts, `acc-${slug(hint.provider)}-${hint.mask ?? slug(hint.name ?? hint.type)}`);
    accounts = [
      ...accounts,
      {
        id: accountId,
        name: hint.name ?? hint.provider,
        provider: hint.provider,
        type: hint.type,
        paidFromAccountId: null,
        currency: 'GBP',
        balancePence: 0,
        mask: hint.mask,
        sourceIds: [feed.sourceId],
      },
    ];
  }

  const anchors: AccountBalance[] = feed.anchors.map((anchor, index) => ({
    id: `bal-${feed.sourceId}-${index}`,
    accountId,
    date: anchor.date,
    balance: anchor.balancePence,
    source: 'statement',
    sourceId: feed.sourceId,
  }));

  const transactions = ledger.transactions.map((transaction) =>
    transaction.documentId === feed.sourceId && transaction.accountId === null ? { ...transaction, accountId } : transaction,
  );
  const sourceTransactions = transactions.filter((item) => item.documentId === feed.sourceId);
  const opening = derivedOpening(anchors, sourceTransactions, LIABILITY_TYPES.has(hint.type));
  if (opening) {
    anchors.push({ id: `bal-${feed.sourceId}-opening`, accountId, ...opening, source: 'derived', sourceId: feed.sourceId });
  }

  return {
    ...ledger,
    accounts,
    accountBalances: [...accountBalances, ...anchors],
    documents: ledger.documents.map((document) => (document.id === feed.sourceId ? { ...document, accountId } : document)),
    transactions,
  };
}

/**
 * No opening balance from the source: walk the closing balance back through every source
 * transaction (newest → oldest) to where the account stood the day before the first one.
 */
function derivedOpening(
  anchors: AccountBalance[],
  transactions: Transaction[],
  liability: boolean,
): { date: string; balance: number } | null {
  if (transactions.length === 0 || anchors.length === 0) return null;
  const firstDate = transactions.reduce((min, item) => (item.date < min ? item.date : min), transactions[0]!.date);
  if (anchors.some((anchor) => anchor.date < firstDate)) return null;
  const closing = anchors.reduce((latest, anchor) => (anchor.date > latest.date ? anchor : latest));
  const newestFirst = transactions
    .filter((item) => item.date <= closing.date)
    .sort((left, right) => right.date.localeCompare(left.date));
  let balance = closing.balance;
  for (const transaction of newestFirst) balance -= signedAmount(transaction, liability);
  return { date: addDays(firstDate, -1), balance };
}

/** User-supplied absolute balance for an account that has no statement balance; replaces any earlier pin. */
export function pinStartingBalance(ledger: Ledger, accountId: string, balancePence: number): Ledger {
  const linked = ledger.transactions.filter((item) => item.accountId === accountId);
  if (linked.length === 0) return ledger;
  const firstDate = linked.reduce((min, item) => (item.date < min ? item.date : min), linked[0]!.date);
  const pinId = `bal-user-${accountId}`;
  return {
    ...ledger,
    accountBalances: [
      ...ledger.accountBalances.filter((item) => item.id !== pinId),
      { id: pinId, accountId, date: addDays(firstDate, -1), balance: balancePence, source: 'user', sourceId: null },
    ],
  };
}

function signedAmount(transaction: Transaction, liability: boolean): number {
  const signed = transaction.direction === 'in' ? transaction.amount : -transaction.amount;
  return liability ? -signed : signed;
}

/**
 * Balance at the end of `date`: nearest anchor on/before it rolled forward by the account's
 * transactions, else the next anchor rolled back. Source-fed accounts without anchors use the
 * running total of their transactions; other accounts fall back to `balancePence`.
 */
export function balanceAt(ledger: Ledger, accountId: string, date: string): number | null {
  const account = ledger.accounts.find((item) => item.id === accountId);
  if (!account) return null;
  const liability = LIABILITY_TYPES.has(account.type);
  const transactions = ledger.transactions.filter((item) => item.accountId === accountId);
  const netBetween = (afterDate: string | null, upToDate: string) =>
    transactions
      .filter((item) => (afterDate === null || item.date > afterDate) && item.date <= upToDate)
      .reduce((sum, item) => sum + signedAmount(item, liability), 0);

  const anchors = ledger.accountBalances
    .filter((item) => item.accountId === accountId)
    .sort((left, right) => left.date.localeCompare(right.date));
  const before = anchors.filter((item) => item.date <= date).at(-1);
  if (before) return before.balance + netBetween(before.date, date);
  const after = anchors.find((item) => item.date > date);
  if (after) return after.balance - netBetween(date, after.date);
  if (account.sourceIds && transactions.length > 0) return netBetween(null, date);
  return account.balancePence;
}

/**
 * Same rules as `balanceAt`, for dates already sorted oldest → newest.
 * Indexes the account once and walks the dates forward instead of rescanning the ledger per day.
 */
export function balancesOnDates(ledger: Ledger, accountId: string, dates: string[]): (number | null)[] {
  const account = ledger.accounts.find((item) => item.id === accountId);
  if (!account) return dates.map(() => null);
  if (dates.length === 0) return [];

  const liability = LIABILITY_TYPES.has(account.type);
  const transactions = ledger.transactions
    .filter((item) => item.accountId === accountId)
    .sort((left, right) => left.date.localeCompare(right.date));
  const anchors = ledger.accountBalances
    .filter((item) => item.accountId === accountId)
    .sort((left, right) => left.date.localeCompare(right.date));
  const signed = (transaction: Transaction) => signedAmount(transaction, liability);

  let txPtr = 0;
  const skipTxsThrough = (date: string) => {
    while (txPtr < transactions.length && transactions[txPtr]!.date <= date) txPtr += 1;
  };
  const addTxsThrough = (date: string, value: number) => {
    let next = value;
    while (txPtr < transactions.length && transactions[txPtr]!.date <= date) {
      next += signed(transactions[txPtr]!);
      txPtr += 1;
    }
    return next;
  };

  const firstDate = dates[0]!;
  let value: number;
  if (anchors.length > 0) {
    const before = anchors.filter((item) => item.date <= firstDate).at(-1);
    if (before) {
      skipTxsThrough(before.date);
      value = addTxsThrough(firstDate, before.balance);
    } else {
      const after = anchors[0]!;
      value = after.balance;
      for (const transaction of transactions) {
        if (transaction.date > firstDate && transaction.date <= after.date) value -= signed(transaction);
      }
      skipTxsThrough(firstDate);
    }
  } else if (account.sourceIds && transactions.length > 0) {
    value = addTxsThrough(firstDate, 0);
  } else {
    value = account.balancePence;
  }

  const balances = [value];
  let anchorPtr = 0;
  while (anchorPtr < anchors.length && anchors[anchorPtr]!.date <= firstDate) anchorPtr += 1;

  for (let index = 1; index < dates.length; index += 1) {
    const date = dates[index]!;
    const crossedAnchor = anchorPtr < anchors.length && anchors[anchorPtr]!.date <= date;
    if (crossedAnchor) {
      while (anchorPtr < anchors.length && anchors[anchorPtr]!.date <= date) anchorPtr += 1;
      const anchor = anchors[anchorPtr - 1]!;
      txPtr = 0;
      skipTxsThrough(anchor.date);
      value = addTxsThrough(date, anchor.balance);
    } else if (anchors.length > 0 || (account.sourceIds && transactions.length > 0)) {
      value = addTxsThrough(date, value);
    }
    balances.push(value);
  }

  return balances;
}

/**
 * Drop anchors / source-fed accounts whose sources are gone, refresh their latest balance, and flag
 * source-fed accounts with no absolute balance at all (their history is only a relative shape).
 */
export function syncSourceAccounts(ledger: Ledger, asOfISO: string): Ledger {
  const liveSources = new Set([...ledger.documents.map((item) => item.id), ...ledger.connections.map((item) => item.id)]);
  const accounts = ledger.accounts.flatMap((account) => {
    if (!account.sourceIds) return [account];
    const sourceIds = account.sourceIds.filter((id) => liveSources.has(id));
    return sourceIds.length > 0 ? [{ ...account, sourceIds }] : [];
  });
  const liveAccounts = new Set(accounts.map((account) => account.id));
  const accountBalances = ledger.accountBalances.filter(
    (item) =>
      (item.source !== 'user' || liveAccounts.has(item.accountId)) && (!item.sourceId || liveSources.has(item.sourceId)),
  );
  const anchoredAccounts = new Set(accountBalances.map((item) => item.accountId));
  const next: Ledger = { ...ledger, accounts, accountBalances };
  return {
    ...next,
    accounts: accounts.map((account) =>
      account.sourceIds
        ? {
            ...account,
            balancePence: balanceAt(next, account.id, asOfISO) ?? 0,
            needsStartingBalance: !anchoredAccounts.has(account.id),
          }
        : account,
    ),
  };
}
