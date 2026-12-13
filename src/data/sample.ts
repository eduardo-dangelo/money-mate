import { prepareLedger } from '../domain/engine/prepare';
import { formatGBP, gbp } from '../domain/money';
import type { Agreement, Category, Direction, Document, Ledger, Transaction } from '../domain/types';

const CARD_BALANCE = 192771;
const CARD_APR = 0.249;

type TxInput = {
  id: string;
  documentId: string;
  date: string;
  merchant: string;
  amount: number;
  direction?: Direction;
  category: Category;
};

function tx(input: TxInput): Transaction {
  return {
    id: input.id,
    documentId: input.documentId,
    date: input.date,
    merchant: input.merchant,
    amount: input.amount,
    direction: input.direction ?? 'out',
    category: input.category,
    isRecurring: false,
  };
}

function history(
  idPrefix: string,
  documentId: string,
  merchant: string,
  category: Category,
  amounts: Record<string, number>,
): Transaction[] {
  return Object.entries(amounts).map(([month, amount]) =>
    tx({
      id: `${idPrefix}-${month}`,
      documentId,
      date: `${month}-02`,
      merchant,
      amount,
      category,
    }),
  );
}

function flatHistory(amount: number): Record<string, number> {
  return { '2026-09': amount, '2026-10': amount, '2026-11': amount };
}

function document(id: string, filename: string, fileType: Document['fileType']): Document {
  return {
    id,
    filename,
    fileType,
    parserSource: 'deterministic',
    uploadedAt: '2026-12-12T09:00:00.000Z',
    status: 'ready',
    summaryLabel: '',
    recordCount: 0,
  };
}

function withSummaries(ledger: Ledger): Ledger {
  const documents = ledger.documents.map((doc) => {
    const transactions = ledger.transactions.filter((item) => item.documentId === doc.id);
    const agreements = ledger.agreements.filter((item) => item.documentId === doc.id);
    const balance = agreements.reduce((max, item) => Math.max(max, item.balance), 0);
    const hasIncome = transactions.some((item) => item.direction === 'in');
    if (!hasIncome && balance > 0) {
      return {
        ...doc,
        summaryLabel: `Ready · ${formatGBP(balance)} balance`,
        recordCount: Math.max(transactions.length, 1),
      };
    }
    const count = transactions.length;
    const noun = count === 1 ? 'transaction' : 'transactions';
    return { ...doc, summaryLabel: `Ready · ${count} ${noun}`, recordCount: count };
  });
  return { ...ledger, documents };
}

function baseProfile(displayName = 'Sam'): Ledger['profile'] {
  return { displayName, paydayDay: 28 };
}

function baseProjection(): Ledger['projection'] {
  return { openingBalancePence: gbp(300), structuralNetPence: gbp(-20) };
}

function sharedEssentials(documentId: string, prefix: string): Transaction[] {
  return [
    tx({ id: `${prefix}-rent`, documentId, date: '2026-12-02', merchant: 'Rent', amount: gbp(1100), category: 'essentials' }),
    tx({ id: `${prefix}-virgin`, documentId, date: '2026-12-03', merchant: 'Virgin Media', amount: gbp(47), category: 'essentials' }),
    tx({ id: `${prefix}-tesco`, documentId, date: '2026-12-04', merchant: 'Tesco', amount: gbp(180), category: 'essentials' }),
    tx({ id: `${prefix}-sains`, documentId, date: '2026-12-06', merchant: "Sainsbury's", amount: gbp(73), category: 'essentials' }),
    tx({ id: `${prefix}-tfl`, documentId, date: '2026-12-08', merchant: 'TfL', amount: gbp(90), category: 'essentials' }),
    tx({ id: `${prefix}-water`, documentId, date: '2026-12-05', merchant: 'Thames Water', amount: gbp(50), category: 'essentials' }),
    ...history(`${prefix}-virgin-h`, documentId, 'Virgin Media', 'essentials', { '2026-09': gbp(40), '2026-10': gbp(40), '2026-11': gbp(40) }),
  ];
}

function cardAgreement(documentId: string): Agreement {
  return {
    id: 'agr-card',
    documentId,
    provider: 'Barclaycard',
    type: 'credit_card',
    balance: CARD_BALANCE,
    monthlyPayment: gbp(48),
    apr: CARD_APR,
    monthsLeft: null,
    nextDueDate: '2026-12-20',
    priceDeltaMonthly: null,
  };
}

function horseAgreement(documentId: string): Agreement {
  return {
    id: 'agr-horse',
    documentId,
    provider: 'Black Horse',
    type: 'car_finance',
    balance: gbp(189) * 14,
    monthlyPayment: gbp(189),
    apr: 0.089,
    monthsLeft: 14,
    nextDueDate: '2026-12-16',
    priceDeltaMonthly: null,
  };
}

function octopusAgreement(documentId: string, monthly: number): Agreement {
  return {
    id: 'agr-octopus',
    documentId,
    provider: 'Octopus Energy',
    type: 'utility',
    balance: 0,
    monthlyPayment: monthly,
    apr: null,
    monthsLeft: null,
    nextDueDate: '2026-12-22',
    priceDeltaMonthly: null,
  };
}

export function buildOnTrackLedger(asOfISO: string): Ledger {
  const bank = 'doc-monzo';
  const card = 'doc-barclaycard';
  const transactions: Transaction[] = [
    tx({ id: 'ot-pay', documentId: bank, date: '2026-12-01', merchant: 'Employer payroll', amount: gbp(2480), direction: 'in', category: 'income' }),
    ...sharedEssentials(bank, 'ot'),
    tx({ id: 'ot-horse', documentId: bank, date: '2026-12-16', merchant: 'Black Horse', amount: gbp(189), category: 'agreements' }),
    tx({ id: 'ot-octopus', documentId: bank, date: '2026-12-22', merchant: 'Octopus Energy', amount: gbp(112), category: 'agreements' }),
    tx({ id: 'ot-klarna', documentId: bank, date: '2026-12-04', merchant: 'Klarna', amount: gbp(39), category: 'agreements' }),
    tx({ id: 'ot-card', documentId: card, date: '2026-12-20', merchant: 'Barclaycard', amount: gbp(48), category: 'agreements' }),
    tx({ id: 'ot-gym', documentId: bank, date: '2026-12-01', merchant: 'PureGym', amount: gbp(32), category: 'everyday' }),
    tx({ id: 'ot-adobe', documentId: bank, date: '2026-12-02', merchant: 'Adobe', amount: gbp(28), category: 'everyday' }),
    tx({ id: 'ot-audible', documentId: bank, date: '2026-12-03', merchant: 'Audible', amount: gbp(18), category: 'everyday' }),
    tx({ id: 'ot-pret', documentId: bank, date: '2026-12-07', merchant: 'Pret', amount: gbp(24), category: 'everyday' }),
    tx({ id: 'ot-amazon', documentId: bank, date: '2026-12-09', merchant: 'Amazon', amount: gbp(45), category: 'everyday' }),
    tx({ id: 'ot-uber', documentId: bank, date: '2026-12-11', merchant: 'Uber', amount: gbp(28), category: 'everyday' }),
    tx({ id: 'ot-cinema', documentId: bank, date: '2026-12-13', merchant: 'Cinema', amount: gbp(18), category: 'everyday' }),
    tx({ id: 'ot-deliveroo', documentId: bank, date: '2026-12-15', merchant: 'Deliveroo', amount: gbp(47), category: 'everyday' }),
    ...history('ot-horse-h', bank, 'Black Horse', 'agreements', flatHistory(gbp(189))),
    ...history('ot-octopus-h', bank, 'Octopus Energy', 'agreements', flatHistory(gbp(112))),
    ...history('ot-klarna-h', bank, 'Klarna', 'agreements', flatHistory(gbp(39))),
    ...history('ot-card-h', card, 'Barclaycard', 'agreements', flatHistory(gbp(48))),
    ...history('ot-gym-h', bank, 'PureGym', 'everyday', flatHistory(gbp(32))),
    ...history('ot-adobe-h', bank, 'Adobe', 'everyday', flatHistory(gbp(28))),
    ...history('ot-audible-h', bank, 'Audible', 'everyday', flatHistory(gbp(18))),
  ];

  const raw: Ledger = {
    version: 1,
    profile: baseProfile(),
    projection: baseProjection(),
    documents: [document(bank, 'Monzo_Dec_2026.pdf', 'pdf'), document(card, 'Barclaycard_Statement.pdf', 'pdf')],
    transactions,
    agreements: [horseAgreement(bank), cardAgreement(card), octopusAgreement(bank, gbp(112))],
    tweaks: [],
  };
  return withSummaries(prepareLedger(raw, asOfISO));
}

export function buildTightLedger(asOfISO: string): Ledger {
  const bank = 'doc-monzo';
  const card = 'doc-barclaycard';
  const transactions: Transaction[] = [
    tx({ id: 'tg-pay', documentId: bank, date: '2026-12-01', merchant: 'Employer payroll', amount: gbp(2100), direction: 'in', category: 'income' }),
    ...sharedEssentials(bank, 'tg'),
    tx({ id: 'tg-horse', documentId: bank, date: '2026-12-16', merchant: 'Black Horse', amount: gbp(189), category: 'agreements' }),
    tx({ id: 'tg-octopus', documentId: bank, date: '2026-12-22', merchant: 'Octopus Energy', amount: gbp(140), category: 'agreements' }),
    tx({ id: 'tg-klarna', documentId: bank, date: '2026-12-04', merchant: 'Klarna', amount: gbp(11), category: 'agreements' }),
    tx({ id: 'tg-card', documentId: card, date: '2026-12-20', merchant: 'Barclaycard', amount: gbp(48), category: 'agreements' }),
    tx({ id: 'tg-pret', documentId: bank, date: '2026-12-07', merchant: 'Pret', amount: gbp(32), category: 'everyday' }),
    tx({ id: 'tg-amazon', documentId: bank, date: '2026-12-09', merchant: 'Amazon', amount: gbp(68), category: 'everyday' }),
    tx({ id: 'tg-uber', documentId: bank, date: '2026-12-11', merchant: 'Uber', amount: gbp(41), category: 'everyday' }),
    tx({ id: 'tg-cinema', documentId: bank, date: '2026-12-13', merchant: 'Cinema', amount: gbp(22), category: 'everyday' }),
    tx({ id: 'tg-deliveroo', documentId: bank, date: '2026-12-15', merchant: 'Deliveroo', amount: gbp(74), category: 'everyday' }),
    ...history('tg-horse-h', bank, 'Black Horse', 'agreements', flatHistory(gbp(189))),
    ...history('tg-octopus-h', bank, 'Octopus Energy', 'agreements', flatHistory(gbp(112))),
    ...history('tg-klarna-h', bank, 'Klarna', 'agreements', flatHistory(gbp(11))),
    ...history('tg-card-h', card, 'Barclaycard', 'agreements', flatHistory(gbp(48))),
  ];

  const raw: Ledger = {
    version: 1,
    profile: baseProfile(),
    projection: baseProjection(),
    documents: [document(bank, 'Monzo_Dec_2026.pdf', 'pdf'), document(card, 'Barclaycard_Statement.pdf', 'pdf')],
    transactions,
    agreements: [horseAgreement(bank), cardAgreement(card), octopusAgreement(bank, gbp(140))],
    tweaks: [],
  };
  return withSummaries(prepareLedger(raw, asOfISO));
}
