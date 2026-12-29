export type ParserSource = 'deterministic' | 'ai' | 'manual';

export type DocumentStatus = 'ready' | 'needs_input';

export type FileKind = 'pdf' | 'csv' | 'image' | 'sample';

export type DocumentType = 'bank_statement' | 'credit_card' | 'car_finance' | 'mortgage' | 'other';

export type Document = {
  id: string;
  filename: string;
  fileType: FileKind;
  documentType: DocumentType;
  parserSource: ParserSource;
  uploadedAt: string;
  status: DocumentStatus;
  summaryLabel: string;
  recordCount: number;
  periodStart: string | null;
  periodEnd: string | null;
  accountId: string | null;
  localUri: string | null;
  readAt: string | null;
};

export type Direction = 'in' | 'out';

export type Category = 'essentials' | 'agreements' | 'everyday' | 'subscriptions' | 'income' | 'transfer';

export type Transaction = {
  id: string;
  documentId: string;
  accountId: string | null;
  date: string;
  merchant: string;
  amount: number;
  direction: Direction;
  category: Category;
  isRecurring: boolean;
  isTransfer: boolean;
  transferPairId: string | null;
};

export type AgreementType = 'car_finance' | 'credit_card' | 'bnpl' | 'loan' | 'utility' | 'mortgage';

export type Agreement = {
  id: string;
  documentId: string;
  provider: string;
  type: AgreementType;
  balance: number;
  monthlyPayment: number;
  apr: number | null;
  monthsLeft: number | null;
  nextDueDate: string;
  priceDeltaMonthly: number | null;
};

export type TweakCategory = 'subscriptions' | 'credit_card' | 'broadband';

export type Tweak = {
  id: string;
  title: string;
  description: string;
  details: string;
  nextStep: string;
  monthlySaving: number;
  category: TweakCategory;
  isActive: boolean;
  sourceIds: string[];
};

export type ProjectionBaseline = {
  openingBalancePence: number;
  structuralNetPence: number;
};

export type Profile = {
  displayName: string;
  paydayDay: number;
  savingsPotPence: number;
};

export type AccountType = 'current' | 'savings' | 'credit_card' | 'loan' | 'investment' | 'mortgage';

export type StatementCycle = {
  start: string;
  end: string;
};

export type Account = {
  id: string;
  name: string;
  provider: string;
  type: AccountType;
  paidFromAccountId: string | null;
  currency: string;
  /** Latest known balance in pence (owed positive for credit/loan). */
  balancePence: number;
  /** Last four digits of the account number, used to match sources to the same account. */
  mask?: string | null;
  /** Documents or connections that created / feed this account. Empty → account is pruned. */
  sourceIds?: string[];
  /** Source-fed account with no statement, derived, or user balance — history is relative only. */
  needsStartingBalance?: boolean;
  /** Statement open/close dates for a credit card, used to explain a repayment. */
  statementCycles?: StatementCycle[];
};

export type BalanceSource = 'statement' | 'derived' | 'user';

export type AccountBalance = {
  id: string;
  accountId: string;
  date: string;
  balance: number;
  source: BalanceSource;
  /** Document or connection that supplied this anchor; anchors are dropped with their source. */
  sourceId?: string | null;
};

export type InvestmentSnapshot = {
  id: string;
  accountId: string;
  date: string;
  invested: number;
  value: number;
};

export type AccountGroup = {
  id: string;
  name: string;
  accountIds: string[];
  createdAt: string;
};

export type ConnectionStatus = 'idle' | 'syncing' | 'connected' | 'error';

export type Connection = {
  id: string;
  provider: string;
  status: ConnectionStatus;
  lastSyncedAt: string | null;
  accountIds: string[];
};

export type BalanceTimelineView = 'overview' | 'by_account';

export type TrendsView = 'charts' | 'table';

export type DataTableView = 'by_account' | 'transactions';

export type Settings = {
  savingsTargetMonthly: number | null;
  savingsTargetSetByUser: boolean;
  balanceTimelineView: BalanceTimelineView;
  showWhatIOwe: boolean;
  trendsView: TrendsView;
  dataTableView: DataTableView;
  averagesCategoriesExpanded: boolean;
};

export type Ledger = {
  version: 1;
  profile: Profile;
  projection: ProjectionBaseline;
  documents: Document[];
  transactions: Transaction[];
  agreements: Agreement[];
  tweaks: Tweak[];
  accounts: Account[];
  accountBalances: AccountBalance[];
  investmentSnapshots: InvestmentSnapshot[];
  accountGroups: AccountGroup[];
  connections: Connection[];
  settings: Settings;
};

export const BANK_CONNECTIONS_ENABLED = false;

export function defaultSettings(): Settings {
  return {
    savingsTargetMonthly: null,
    savingsTargetSetByUser: false,
    balanceTimelineView: 'overview',
    showWhatIOwe: false,
    trendsView: 'charts',
    dataTableView: 'by_account',
    averagesCategoriesExpanded: false,
  };
}

export function emptyLedger(): Ledger {
  return {
    version: 1,
    profile: { displayName: '', paydayDay: 28, savingsPotPence: 0 },
    projection: { openingBalancePence: 0, structuralNetPence: 0 },
    documents: [],
    transactions: [],
    agreements: [],
    tweaks: [],
    accounts: [],
    accountBalances: [],
    investmentSnapshots: [],
    accountGroups: [],
    connections: [],
    settings: defaultSettings(),
  };
}

function migrateAccount(raw: Account & { kind?: string; displayName?: string }): Account {
  const legacyKind = (raw as { kind?: string }).kind;
  let type: AccountType = raw.type ?? 'current';
  if (!raw.type && legacyKind === 'savings') type = 'savings';
  if (!raw.type && legacyKind === 'credit') type = 'credit_card';
  return {
    id: raw.id,
    name: raw.name ?? (raw as { displayName?: string }).displayName ?? raw.provider,
    provider: raw.provider,
    type,
    paidFromAccountId: raw.paidFromAccountId ?? null,
    currency: raw.currency ?? 'GBP',
    balancePence: raw.balancePence ?? 0,
    mask: raw.mask ?? null,
    ...(raw.sourceIds ? { sourceIds: raw.sourceIds } : {}),
    ...(raw.needsStartingBalance !== undefined ? { needsStartingBalance: raw.needsStartingBalance } : {}),
    ...(raw.statementCycles ? { statementCycles: raw.statementCycles } : {}),
  };
}

export function normalizeLedger(ledger: Ledger): Ledger {
  const settings = { ...defaultSettings(), ...(ledger.settings ?? {}) };
  return {
    ...ledger,
    profile: {
      displayName: ledger.profile.displayName ?? '',
      paydayDay: ledger.profile.paydayDay ?? 28,
      savingsPotPence: ledger.profile.savingsPotPence ?? 0,
    },
    accounts: (ledger.accounts ?? []).map((account) => migrateAccount(account as Account & { kind?: string; displayName?: string })),
    accountBalances: ledger.accountBalances ?? [],
    investmentSnapshots: ledger.investmentSnapshots ?? [],
    accountGroups: ledger.accountGroups ?? [],
    connections: ledger.connections ?? [],
    settings,
    documents: (ledger.documents ?? []).map((document) => ({
      ...document,
      documentType: document.documentType ?? 'other',
      periodStart: document.periodStart ?? null,
      periodEnd: document.periodEnd ?? null,
      accountId: document.accountId ?? null,
      localUri: document.localUri ?? null,
      readAt: document.readAt ?? null,
    })),
    transactions: (ledger.transactions ?? []).map((transaction) => ({
      ...transaction,
      accountId: transaction.accountId ?? null,
      isTransfer: transaction.isTransfer ?? transaction.category === 'transfer',
      transferPairId: transaction.transferPairId ?? null,
    })),
  };
}
