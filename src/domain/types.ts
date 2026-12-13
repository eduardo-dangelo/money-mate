export type ParserSource = 'deterministic' | 'ai' | 'manual';

export type DocumentStatus = 'ready' | 'needs_input';

export type FileKind = 'pdf' | 'csv' | 'image' | 'sample';

export type Document = {
  id: string;
  filename: string;
  fileType: FileKind;
  parserSource: ParserSource;
  uploadedAt: string;
  status: DocumentStatus;
  summaryLabel: string;
  recordCount: number;
};

export type Direction = 'in' | 'out';

export type Category = 'essentials' | 'agreements' | 'everyday' | 'income';

export type Transaction = {
  id: string;
  documentId: string;
  date: string;
  merchant: string;
  amount: number;
  direction: Direction;
  category: Category;
  isRecurring: boolean;
};

export type AgreementType = 'car_finance' | 'credit_card' | 'bnpl' | 'loan' | 'utility';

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
};

export type Ledger = {
  version: 1;
  profile: Profile;
  projection: ProjectionBaseline;
  documents: Document[];
  transactions: Transaction[];
  agreements: Agreement[];
  tweaks: Tweak[];
};

export function emptyLedger(): Ledger {
  return {
    version: 1,
    profile: { displayName: '', paydayDay: 28 },
    projection: { openingBalancePence: 0, structuralNetPence: 0 },
    documents: [],
    transactions: [],
    agreements: [],
    tweaks: [],
  };
}
