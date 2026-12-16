import { prepareLedger } from '../domain/engine/prepare';
import { formatGBP, gbp } from '../domain/money';
import type {
  Account,
  AccountBalance,
  Agreement,
  Category,
  Direction,
  Document,
  DocumentType,
  InvestmentSnapshot,
  Ledger,
  Transaction,
} from '../domain/types';
import { defaultSettings } from '../domain/types';
import { minimalPdf } from './pdfSample';

export type SamplePreset = 'one_bank' | 'several_banks' | 'full';

const MONTHS = ['2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12'] as const;

/** Sam board nets (review 5). */
const NETS: Record<(typeof MONTHS)[number], number> = {
  '2026-07': gbp(270),
  '2026-08': gbp(-160),
  '2026-09': gbp(230),
  '2026-10': gbp(-74),
  '2026-11': gbp(358),
  '2026-12': gbp(312),
};

const INCOME = gbp(2508);

/** Dec closing balances for timeline Total = Bank 3080 + eToro 4085. */
const BANK_CLOSING: Record<(typeof MONTHS)[number], number> = {
  '2026-07': gbp(2414),
  '2026-08': gbp(2254),
  '2026-09': gbp(2484),
  '2026-10': gbp(2410),
  '2026-11': gbp(2768),
  '2026-12': gbp(3080),
};

const TOTAL_CLOSING: Record<(typeof MONTHS)[number], number> = {
  '2026-07': gbp(6224),
  '2026-08': gbp(5999),
  '2026-09': gbp(6374),
  '2026-10': gbp(6250),
  '2026-11': gbp(6778),
  '2026-12': gbp(7165),
};

type TxInput = {
  id: string;
  documentId: string;
  accountId: string | null;
  date: string;
  merchant: string;
  amount: number;
  direction?: Direction;
  category: Category;
  transferPairId?: string | null;
};

function tx(input: TxInput): Transaction {
  const isTransfer = input.category === 'transfer';
  return {
    id: input.id,
    documentId: input.documentId,
    accountId: input.accountId,
    date: input.date,
    merchant: input.merchant,
    amount: input.amount,
    direction: input.direction ?? 'out',
    category: input.category,
    isRecurring: false,
    isTransfer,
    transferPairId: input.transferPairId ?? null,
  };
}

function day(month: string, n: number): string {
  return `${month}-${String(n).padStart(2, '0')}`;
}

function doc(partial: {
  id: string;
  filename: string;
  fileType: Document['fileType'];
  documentType: DocumentType;
  accountId: string | null;
  periodStart: string;
  periodEnd: string;
  uploadedAt: string;
}): Document {
  return {
    ...partial,
    parserSource: 'deterministic',
    status: 'ready',
    summaryLabel: '',
    recordCount: 0,
    localUri: null,
    readAt: null,
  };
}

function withSummaries(ledger: Ledger): Ledger {
  return {
    ...ledger,
    documents: ledger.documents.map((item) => {
      const count = ledger.transactions.filter((row) => row.documentId === item.id).length;
      const agreements = ledger.agreements.filter((row) => row.documentId === item.id);
      const balance = agreements.reduce((max, row) => Math.max(max, row.balance), 0);
      if (balance > 0 && count === 0) {
        return { ...item, summaryLabel: `Ready · ${formatGBP(balance)} balance`, recordCount: 1 };
      }
      return { ...item, summaryLabel: `Ready · ${count} ${count === 1 ? 'transaction' : 'transactions'}`, recordCount: count };
    }),
  };
}

function monthSpendBase(prefix: string, documentId: string, accountId: string, month: string, withMortgage: boolean): Transaction[] {
  // Essentials base £1,487 (+ £320 Aug insurance) → avg £1,540. Agreements £388.
  const insurance = month === '2026-08' ? gbp(320) : 0;
  const giftBump = month === '2026-12' ? gbp(180) : 0;
  const rows: Transaction[] = [
    tx({
      id: `${prefix}-pay`,
      documentId,
      accountId,
      date: day(month, 28),
      merchant: 'Employer payroll',
      amount: INCOME,
      direction: 'in',
      category: 'income',
    }),
    withMortgage
      ? tx({
          id: `${prefix}-mort`,
          documentId,
          accountId,
          date: day(month, 1),
          merchant: 'NatWest Mortgage',
          amount: gbp(850),
          category: 'essentials',
        })
      : tx({
          id: `${prefix}-rent`,
          documentId,
          accountId,
          date: day(month, 2),
          merchant: 'Rent',
          amount: gbp(1100),
          category: 'essentials',
        }),
    tx({ id: `${prefix}-tesco`, documentId, accountId, date: day(month, 4), merchant: 'Tesco', amount: gbp(105), category: 'essentials' }),
    tx({ id: `${prefix}-sains`, documentId, accountId, date: day(month, 18), merchant: "Sainsbury's", amount: gbp(95), category: 'essentials' }),
    tx({ id: `${prefix}-tfl`, documentId, accountId, date: day(month, 8), merchant: 'TfL', amount: gbp(90), category: 'essentials' }),
    tx({ id: `${prefix}-water`, documentId, accountId, date: day(month, 5), merchant: 'Thames Water', amount: gbp(50), category: 'essentials' }),
    tx({ id: `${prefix}-virgin`, documentId, accountId, date: day(month, 3), merchant: 'Virgin Media', amount: gbp(47), category: 'essentials' }),
    tx({
      id: `${prefix}-octopus`,
      documentId,
      accountId,
      date: day(month, 22),
      merchant: 'Octopus Energy',
      amount: gbp(112),
      category: 'agreements',
    }),
    tx({
      id: `${prefix}-horse`,
      documentId,
      accountId,
      date: day(month, 16),
      merchant: 'Black Horse',
      amount: gbp(189),
      category: 'agreements',
    }),
    tx({
      id: `${prefix}-klarna`,
      documentId,
      accountId,
      date: day(month, 15),
      merchant: 'Klarna',
      amount: gbp(39),
      category: 'agreements',
    }),
    tx({
      id: `${prefix}-card`,
      documentId,
      accountId,
      date: day(month, 20),
      merchant: 'Barclaycard',
      amount: gbp(48),
      category: 'agreements',
    }),
    tx({ id: `${prefix}-gym`, documentId, accountId, date: day(month, 1), merchant: 'PureGym', amount: gbp(32), category: 'subscriptions' }),
    tx({ id: `${prefix}-netflix`, documentId, accountId, date: day(month, 6), merchant: 'Netflix', amount: gbp(15), category: 'subscriptions' }),
    tx({
      id: `${prefix}-pret`,
      documentId,
      accountId,
      date: day(month, 7),
      merchant: 'Pret',
      amount: gbp(24) + Math.floor(giftBump / 3),
      category: 'everyday',
    }),
    tx({
      id: `${prefix}-del`,
      documentId,
      accountId,
      date: day(month, 12),
      merchant: 'Deliveroo',
      amount: gbp(28) + Math.floor(giftBump / 3),
      category: 'everyday',
    }),
    tx({ id: `${prefix}-shell`, documentId, accountId, date: day(month, 14), merchant: 'Shell', amount: gbp(55), category: 'everyday' }),
  ];
  if (insurance) {
    rows.push(
      tx({
        id: `${prefix}-ins`,
        documentId,
        accountId,
        date: day(month, 10),
        merchant: 'Aviva Car Insurance',
        amount: insurance,
        category: 'essentials',
      }),
    );
  }
  return rows;
}

function balanceToNet(rows: Transaction[], documentId: string, accountId: string, month: string, targetNet: number): Transaction[] {
  const income = rows.filter((item) => item.category === 'income').reduce((sum, item) => sum + item.amount, 0);
  const out = rows.filter((item) => item.direction === 'out' && item.category !== 'transfer').reduce((sum, item) => sum + item.amount, 0);
  const delta = income - targetNet - out;
  if (delta === 0) return rows;
  if (delta > 0) {
    return [
      ...rows,
      tx({
        id: `${documentId}-flex`,
        documentId,
        accountId,
        date: day(month, 25),
        merchant: 'Amazon',
        amount: delta,
        category: 'everyday',
      }),
    ];
  }
  return rows.map((item) => (item.merchant === 'Deliveroo' ? { ...item, amount: Math.max(item.amount + delta, 100) } : item));
}

function monzoCsv(rows: Transaction[]): string {
  const header = 'Date,Description,Amount,Category';
  const lines = rows.map((item) => {
    const amount = item.direction === 'in' ? (item.amount / 100).toFixed(2) : (-item.amount / 100).toFixed(2);
    return `${item.date},${item.merchant},${amount},${item.category}`;
  });
  return [header, ...lines].join('\n');
}

function account(
  id: string,
  name: string,
  provider: string,
  type: Account['type'],
  balancePence: number,
  paidFromAccountId: string | null = null,
): Account {
  return { id, name, provider, type, paidFromAccountId, currency: 'GBP', balancePence };
}

function buildBalances(accountId: string, series: Record<string, number>): AccountBalance[] {
  return MONTHS.map((month) => ({
    id: `bal-${accountId}-${month}`,
    accountId,
    date: day(month, 28),
    balance: series[month]!,
    source: 'statement' as const,
  }));
}

function buildOneBank(asOfISO: string): { ledger: Ledger; csvByDoc: Record<string, string> } {
  const accountId = 'acc-monzo';
  const documents: Document[] = [];
  const transactions: Transaction[] = [];
  const csvByDoc: Record<string, string> = {};
  for (const month of MONTHS) {
    const id = `doc-monzo-${month}`;
    documents.push(
      doc({
        id,
        filename: `Monzo_${month}.csv`,
        fileType: 'csv',
        documentType: 'bank_statement',
        accountId,
        periodStart: day(month, 1),
        periodEnd: day(month, 28),
        uploadedAt: `${month}-28T09:00:00.000Z`,
      }),
    );
    const rows = balanceToNet(monthSpendBase(`m-${month}`, id, accountId, month, false), id, accountId, month, NETS[month]);
    transactions.push(...rows);
    csvByDoc[id] = monzoCsv(rows);
  }
  const accounts = [
    account(accountId, 'Monzo Current', 'Monzo', 'current', gbp(180)),
    account('acc-monzo-pot', 'Monzo Pot', 'Monzo', 'savings', gbp(400)),
  ];
  const ledger: Ledger = {
    version: 1,
    profile: { displayName: 'Sam', paydayDay: 28, savingsPotPence: gbp(400) },
    projection: { openingBalancePence: gbp(200), structuralNetPence: gbp(-20) },
    documents,
    transactions,
    agreements: [],
    tweaks: [],
    accounts,
    accountBalances: buildBalances(accountId, {
      '2026-07': gbp(500),
      '2026-08': gbp(400),
      '2026-09': gbp(450),
      '2026-10': gbp(380),
      '2026-11': gbp(420),
      '2026-12': gbp(580),
    }),
    investmentSnapshots: [],
    accountGroups: [],
    connections: [],
    settings: defaultSettings(),
  };
  return { ledger: withSummaries(prepareLedger(ledger, asOfISO)), csvByDoc };
}

function buildMulti(asOfISO: string, full: boolean): {
  ledger: Ledger;
  csvByDoc: Record<string, string>;
  pdfByDoc: Record<string, Uint8Array>;
} {
  const documents: Document[] = [];
  const transactions: Transaction[] = [];
  const csvByDoc: Record<string, string> = {};
  const pdfByDoc: Record<string, Uint8Array> = {};
  const withMortgage = full;

  for (const month of MONTHS) {
    const monzoId = `doc-monzo-${month}`;
    const revolutId = `doc-revolut-${month}`;
    const natwestId = `doc-natwest-${month}`;
    documents.push(
      doc({
        id: monzoId,
        filename: `Monzo_${month}.csv`,
        fileType: 'csv',
        documentType: 'bank_statement',
        accountId: 'acc-monzo',
        periodStart: day(month, 1),
        periodEnd: day(month, 28),
        uploadedAt: `${month}-28T09:00:00.000Z`,
      }),
      doc({
        id: revolutId,
        filename: `Revolut_${month}.csv`,
        fileType: 'csv',
        documentType: 'bank_statement',
        accountId: 'acc-revolut',
        periodStart: day(month, 1),
        periodEnd: day(month, 28),
        uploadedAt: `${month}-28T10:00:00.000Z`,
      }),
      doc({
        id: natwestId,
        filename: `NatWest_${month}.csv`,
        fileType: 'csv',
        documentType: 'bank_statement',
        accountId: 'acc-natwest',
        periodStart: day(month, 1),
        periodEnd: day(month, 28),
        uploadedAt: `${month}-28T11:00:00.000Z`,
      }),
    );

    const pair = `tr-${month}`;
    const salary = tx({
      id: `sal-${month}`,
      documentId: monzoId,
      accountId: 'acc-monzo',
      date: day(month, 28),
      merchant: 'Employer payroll',
      amount: INCOME,
      direction: 'in',
      category: 'income',
    });
    const transfers = [
      tx({
        id: `tr-out-r-${month}`,
        documentId: monzoId,
        accountId: 'acc-monzo',
        date: day(month, 3),
        merchant: 'Transfer to Revolut',
        amount: gbp(400),
        category: 'transfer',
        transferPairId: pair,
      }),
      tx({
        id: `tr-in-r-${month}`,
        documentId: revolutId,
        accountId: 'acc-revolut',
        date: day(month, 3),
        merchant: 'Transfer to Revolut',
        amount: gbp(400),
        direction: 'in',
        category: 'transfer',
        transferPairId: pair,
      }),
      tx({
        id: `tr-out-n-${month}`,
        documentId: monzoId,
        accountId: 'acc-monzo',
        date: day(month, 4),
        merchant: 'Transfer to NatWest',
        amount: gbp(1400),
        category: 'transfer',
        transferPairId: `${pair}-n`,
      }),
      tx({
        id: `tr-in-n-${month}`,
        documentId: natwestId,
        accountId: 'acc-natwest',
        date: day(month, 4),
        merchant: 'Transfer to NatWest',
        amount: gbp(1400),
        direction: 'in',
        category: 'transfer',
        transferPairId: `${pair}-n`,
      }),
    ];

    const bills = monthSpendBase(`n-${month}`, natwestId, 'acc-natwest', month, withMortgage).filter(
      (item) => item.category === 'essentials' || item.category === 'agreements',
    );
    const lifestyle = monthSpendBase(`r-${month}`, revolutId, 'acc-revolut', month, false).filter(
      (item) => item.category === 'everyday' || item.category === 'subscriptions',
    );
    const monzoRows = [salary, ...transfers.filter((item) => item.documentId === monzoId)];
    const natwestRows = [...transfers.filter((item) => item.documentId === natwestId), ...bills];
    const revolutOnly = [...transfers.filter((item) => item.documentId === revolutId), ...lifestyle];

    const rebalance = () => {
      const combined = [...monzoRows, ...revolutOnly, ...natwestRows];
      const income = combined.filter((item) => item.category === 'income').reduce((sum, item) => sum + item.amount, 0);
      const out = combined
        .filter((item) => item.direction === 'out' && item.category !== 'transfer')
        .reduce((sum, item) => sum + item.amount, 0);
      const delta = income - NETS[month] - out;
      const flex = revolutOnly.find((item) => item.id === `flex-${month}`);
      if (delta === 0) return;
      if (flex) {
        flex.amount = Math.max(flex.amount + delta, 50);
        return;
      }
      if (delta > 0) {
        revolutOnly.push(
          tx({
            id: `flex-${month}`,
            documentId: revolutId,
            accountId: 'acc-revolut',
            date: day(month, 25),
            merchant: 'Amazon',
            amount: delta,
            category: 'everyday',
          }),
        );
        return;
      }
      // Need less spend: shrink Amazon/Deliveroo
      const amazon = revolutOnly.find((item) => item.merchant === 'Amazon');
      if (amazon && amazon.amount + delta > 50) amazon.amount += delta;
      else {
        const del = revolutOnly.find((item) => item.merchant === 'Deliveroo');
        if (del) del.amount = Math.max(del.amount + delta, 50);
      }
    };
    rebalance();

    transactions.push(...monzoRows, ...revolutOnly, ...natwestRows);
    csvByDoc[monzoId] = monzoCsv(monzoRows);
    csvByDoc[revolutId] = monzoCsv(revolutOnly);
    csvByDoc[natwestId] = monzoCsv(natwestRows);
  }

  const agreements: Agreement[] = [];
  if (full) {
    const cardId = 'doc-barclaycard';
    const amexId = 'doc-amex';
    const horseId = 'doc-blackhorse';
    const mortgageId = 'doc-mortgage';
    documents.push(
      doc({
        id: cardId,
        filename: 'Barclaycard_Statement.pdf',
        fileType: 'pdf',
        documentType: 'credit_card',
        accountId: 'acc-barclaycard',
        periodStart: '2026-12-01',
        periodEnd: '2026-12-28',
        uploadedAt: '2026-12-10T09:00:00.000Z',
      }),
      doc({
        id: amexId,
        filename: 'Amex_Statement.pdf',
        fileType: 'pdf',
        documentType: 'credit_card',
        accountId: 'acc-amex',
        periodStart: '2026-12-01',
        periodEnd: '2026-12-28',
        uploadedAt: '2026-12-10T09:30:00.000Z',
      }),
      doc({
        id: horseId,
        filename: 'BlackHorse_Agreement.pdf',
        fileType: 'pdf',
        documentType: 'car_finance',
        accountId: null,
        periodStart: '2026-01-01',
        periodEnd: '2027-02-01',
        uploadedAt: '2026-12-10T10:00:00.000Z',
      }),
      doc({
        id: mortgageId,
        filename: 'NatWest_Mortgage.pdf',
        fileType: 'pdf',
        documentType: 'mortgage',
        accountId: 'acc-natwest',
        periodStart: '2026-01-01',
        periodEnd: '2026-12-31',
        uploadedAt: '2026-12-10T11:00:00.000Z',
      }),
    );
    agreements.push(
      {
        id: 'agr-card',
        documentId: cardId,
        provider: 'Barclaycard',
        type: 'credit_card',
        balance: 192771,
        monthlyPayment: gbp(48),
        apr: 0.249,
        monthsLeft: null,
        nextDueDate: '2026-12-20',
        priceDeltaMonthly: null,
      },
      {
        id: 'agr-amex',
        documentId: amexId,
        provider: 'American Express',
        type: 'credit_card',
        balance: gbp(640),
        monthlyPayment: gbp(35),
        apr: 0.229,
        monthsLeft: null,
        nextDueDate: '2026-12-21',
        priceDeltaMonthly: null,
      },
      {
        id: 'agr-horse',
        documentId: horseId,
        provider: 'Black Horse',
        type: 'car_finance',
        balance: gbp(189) * 14 + gbp(4500),
        monthlyPayment: gbp(189),
        apr: 0.089,
        monthsLeft: 14,
        nextDueDate: '2026-12-16',
        priceDeltaMonthly: null,
      },
      {
        id: 'agr-mortgage',
        documentId: mortgageId,
        provider: 'NatWest Mortgage',
        type: 'mortgage',
        balance: gbp(186_400),
        monthlyPayment: gbp(850),
        apr: 0.0449,
        monthsLeft: 288,
        nextDueDate: '2027-01-01',
        priceDeltaMonthly: null,
      },
    );
    pdfByDoc[cardId] = minimalPdf('Barclaycard\nBalance 1927.71\nAPR 24.9%\nMinimum payment 48.00');
    pdfByDoc[amexId] = minimalPdf('American Express\nBalance 640.00\nAPR 22.9%\nMinimum payment 35.00');
    pdfByDoc[horseId] = minimalPdf('Black Horse PCP\nMonthly 189.00\nAPR 8.9%\nMonths left 14\nBalloon 4500.00');
    pdfByDoc[mortgageId] = minimalPdf('NatWest Mortgage\nMonthly 850.00\nRate 4.49%\nBalance 186400.00');
  }

  // Split bank closing across monzo/revolut/natwest roughly; savings holds remainder of bank total
  const monzoShare = 0.35;
  const revolutShare = 0.15;
  const natwestShare = 0.2;
  const saveShare = 0.3;
  const accountBalances: AccountBalance[] = [];
  for (const month of MONTHS) {
    const bank = BANK_CLOSING[month]!;
    accountBalances.push(
      { id: `bal-monzo-${month}`, accountId: 'acc-monzo', date: day(month, 28), balance: Math.round(bank * monzoShare), source: 'statement' },
      { id: `bal-revolut-${month}`, accountId: 'acc-revolut', date: day(month, 28), balance: Math.round(bank * revolutShare), source: 'statement' },
      { id: `bal-natwest-${month}`, accountId: 'acc-natwest', date: day(month, 28), balance: Math.round(bank * natwestShare), source: 'statement' },
      { id: `bal-save-${month}`, accountId: 'acc-natwest-save', date: day(month, 28), balance: Math.round(bank * saveShare), source: 'statement' },
    );
  }

  const investmentSnapshots: InvestmentSnapshot[] = MONTHS.map((month) => {
    const total = TOTAL_CLOSING[month]!;
    const bank = BANK_CLOSING[month]!;
    return {
      id: `inv-etoro-${month}`,
      accountId: 'acc-etoro',
      date: day(month, 28),
      invested: Math.round((total - bank) * 0.85),
      value: total - bank,
    };
  });

  const accounts: Account[] = [
    account('acc-monzo', 'Monzo Current', 'Monzo', 'current', Math.round(BANK_CLOSING['2026-12']! * monzoShare)),
    account('acc-revolut', 'Revolut', 'Revolut', 'current', Math.round(BANK_CLOSING['2026-12']! * revolutShare)),
    account('acc-natwest', 'NatWest Current', 'NatWest', 'current', Math.round(BANK_CLOSING['2026-12']! * natwestShare)),
    account('acc-natwest-save', 'NatWest Savings', 'NatWest', 'savings', Math.round(BANK_CLOSING['2026-12']! * saveShare)),
    account('acc-etoro', 'eToro', 'eToro', 'investment', TOTAL_CLOSING['2026-12']! - BANK_CLOSING['2026-12']!),
  ];
  if (full) {
    accounts.push(
      account('acc-barclaycard', 'Barclaycard', 'Barclaycard', 'credit_card', 192771, 'acc-monzo'),
      account('acc-amex', 'Amex', 'American Express', 'credit_card', gbp(640), 'acc-revolut'),
    );
  }

  const ledger: Ledger = {
    version: 1,
    profile: { displayName: 'Sam', paydayDay: 28, savingsPotPence: Math.round(BANK_CLOSING['2026-12']! * saveShare) },
    projection: { openingBalancePence: gbp(300), structuralNetPence: gbp(156) },
    documents,
    transactions,
    agreements,
    tweaks: [],
    accounts,
    accountBalances,
    investmentSnapshots,
    accountGroups: [],
    connections: [],
    settings: defaultSettings(),
  };
  return { ledger: withSummaries(prepareLedger(ledger, asOfISO)), csvByDoc, pdfByDoc };
}

export function buildSampleLedger(preset: SamplePreset, asOfISO: string): Ledger {
  if (preset === 'one_bank') return buildOneBank(asOfISO).ledger;
  return buildMulti(asOfISO, preset === 'full').ledger;
}

export async function loadSamplePreset(preset: SamplePreset, asOfISO: string): Promise<Ledger> {
  const { saveDocumentBytes, saveDocumentText } = await import('./documentStore');
  if (preset === 'one_bank') {
    const { ledger, csvByDoc } = buildOneBank(asOfISO);
    const documents = await Promise.all(
      ledger.documents.map(async (document) => {
        const csv = csvByDoc[document.id];
        if (!csv) return document;
        return { ...document, localUri: await saveDocumentText(document.id, document.filename, csv) };
      }),
    );
    return { ...ledger, documents };
  }
  const { ledger, csvByDoc, pdfByDoc } = buildMulti(asOfISO, preset === 'full');
  const documents = await Promise.all(
    ledger.documents.map(async (document) => {
      if (csvByDoc[document.id]) {
        return { ...document, localUri: await saveDocumentText(document.id, document.filename, csvByDoc[document.id]!) };
      }
      if (pdfByDoc[document.id]) {
        return { ...document, localUri: await saveDocumentBytes(document.id, document.filename, pdfByDoc[document.id]!) };
      }
      return document;
    }),
  );
  return { ...ledger, documents };
}

export const buildBanksLedger = (asOfISO: string) => buildSampleLedger('one_bank', asOfISO);
export const buildFullLedger = (asOfISO: string) => buildSampleLedger('full', asOfISO);
export const buildOnTrackLedger = buildBanksLedger;
export const buildTightLedger = buildFullLedger;

export function expectedMonthNets(): Record<string, number> {
  return { ...NETS };
}
