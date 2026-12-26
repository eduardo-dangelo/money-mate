import { addDays, addMonths, todayISO } from '../domain/dates';
import type { AccountHint, BalanceAnchorInput } from '../domain/engine/accounts';
import { categoriseMerchant } from '../domain/merchants';
import { formatGBP } from '../domain/money';
import type { Agreement, AgreementType, Document, DocumentType, FileKind, Transaction } from '../domain/types';
import { saveDocumentBytes, saveDocumentText } from '../data/documentStore';
import { agreementTypeFor, extractWithAi, type AiExtraction } from './ai';
import { anchorsFromRows, convertStatementText, openBankingToRows, type OBReadTransaction6 } from './openBanking';
import { extractPdfText } from './pdfText';
import { redactPii } from './pii';

export type IngestDraft = {
  document: Document;
  transactions: Transaction[];
  agreements: Agreement[];
  needsManual: boolean;
  /** Account this source describes; linked via `linkSource` so every input type shares one model. */
  account: AccountHint | null;
  balanceAnchors: BalanceAnchorInput[];
};

export type UploadPayload = {
  filename: string;
  mimeType?: string | null;
  text?: string;
  bytes?: Uint8Array;
  imageBase64?: string;
};

let idCounter = 0;

export function createId(prefix: string): string {
  idCounter += 1;
  return `${prefix}-${Date.now().toString(36)}-${idCounter.toString(36)}`;
}

function fileKind(filename: string, mimeType?: string | null): FileKind {
  const name = filename.toLowerCase();
  if (name.endsWith('.csv') || mimeType?.includes('csv')) return 'csv';
  if (name.endsWith('.pdf') || mimeType === 'application/pdf') return 'pdf';
  if (mimeType?.startsWith('image/') || /\.(png|jpe?g|heic|webp)$/.test(name)) return 'image';
  return 'pdf';
}

function guessDocumentType(filename: string, agreements: Agreement[]): DocumentType {
  const name = filename.toLowerCase();
  if (name.includes('mortgage')) return 'mortgage';
  if (name.includes('blackhorse') || name.includes('black_horse') || name.includes('finance')) return 'car_finance';
  if (name.includes('card') || name.includes('amex') || name.includes('barclaycard')) return 'credit_card';
  if (agreements.some((item) => item.type === 'mortgage')) return 'mortgage';
  if (agreements.some((item) => item.type === 'car_finance')) return 'car_finance';
  if (agreements.some((item) => item.type === 'credit_card')) return 'credit_card';
  if (name.endsWith('.csv') || name.includes('monzo') || name.includes('revolut') || name.includes('statement')) return 'bank_statement';
  return 'other';
}

function withinWindow(dateISO: string, asOfISO: string): boolean {
  return dateISO >= addMonths(asOfISO, -12) && dateISO <= addMonths(asOfISO, 2);
}

function describe(transactions: Transaction[], agreements: Agreement[], needsManual: boolean): Pick<Document, 'summaryLabel' | 'recordCount' | 'status'> {
  if (needsManual) return { summaryLabel: 'Needs a quick look', recordCount: 0, status: 'needs_input' };
  const balance = agreements.reduce((max, item) => Math.max(max, item.balance), 0);
  const hasIncome = transactions.some((item) => item.direction === 'in' && item.category === 'income');
  if (!hasIncome && balance > 0) {
    return { summaryLabel: `Ready · ${formatGBP(balance)} balance`, recordCount: Math.max(transactions.length, 1), status: 'ready' };
  }
  const count = transactions.length;
  const noun = count === 1 ? 'transaction' : 'transactions';
  return { summaryLabel: `Ready · ${count} ${noun}`, recordCount: count, status: 'ready' };
}

function periodFrom(transactions: Transaction[]): { periodStart: string | null; periodEnd: string | null } {
  if (transactions.length === 0) return { periodStart: null, periodEnd: null };
  const dates = transactions.map((item) => item.date).sort();
  return { periodStart: dates[0] ?? null, periodEnd: dates[dates.length - 1] ?? null };
}

function transactionsFromRows(
  rows: { date: string; merchant: string; amountPence: number; direction: 'in' | 'out'; isTransfer?: boolean }[],
  documentId: string,
  asOfISO: string,
  windowed = true,
): Transaction[] {
  return rows
    .filter((row) => !windowed || withinWindow(row.date, asOfISO))
    .map((row) => {
      const category = row.isTransfer ? 'transfer' : categoriseMerchant(row.merchant, row.direction);
      return {
        id: createId('tx'),
        documentId,
        accountId: null,
        date: row.date,
        merchant: row.merchant,
        amount: row.amountPence,
        direction: row.direction,
        category,
        isRecurring: false,
        isTransfer: row.isTransfer === true || category === 'transfer',
        transferPairId: null,
      };
    });
}

function agreementFromExtraction(extraction: AiExtraction, documentId: string): Agreement | null {
  const monthly = extraction.monthlyPaymentPence ?? 0;
  const balance = extraction.balancePence ?? 0;
  if (monthly <= 0 && balance <= 0) return null;
  return {
    id: createId('agr'),
    documentId,
    provider: extraction.provider ?? 'Agreement',
    type: agreementTypeFor(extraction.documentType),
    balance: Math.max(0, balance),
    monthlyPayment: Math.max(0, monthly),
    apr: extraction.apr,
    monthsLeft: extraction.remainingMonths,
    nextDueDate: extraction.dueDate ?? todayISO(),
    priceDeltaMonthly: null,
  };
}

async function persistOriginal(documentId: string, payload: UploadPayload, kind: FileKind): Promise<string | null> {
  try {
    if (payload.bytes) return await saveDocumentBytes(documentId, payload.filename, payload.bytes);
    if (payload.text) return await saveDocumentText(documentId, payload.filename, payload.text);
    if (payload.imageBase64) {
      const binary = atob(payload.imageBase64);
      const bytes = new Uint8Array(binary.length);
      for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
      return await saveDocumentBytes(documentId, payload.filename, bytes);
    }
  } catch {
    return null;
  }
  void kind;
  return null;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const size = 0x8000;
  for (let index = 0; index < bytes.length; index += size) {
    binary += String.fromCharCode(...bytes.subarray(index, index + size));
  }
  return btoa(binary);
}

/** Open Banking payload → the same draft rows the CSV converter feeds `linkSource`. */
export function ingestOpenBankingPayload(
  payload: OBReadTransaction6,
  sourceId: string,
  account: AccountHint,
  balanceAnchors?: BalanceAnchorInput[],
): { transactions: Transaction[]; account: AccountHint; balanceAnchors: IngestDraft['balanceAnchors'] } {
  const rows = openBankingToRows(payload);
  return {
    account,
    transactions: transactionsFromRows(rows, sourceId, todayISO(), false),
    balanceAnchors: balanceAnchors ?? anchorsFromRows(rows),
  };
}

export async function ingestUpload(payload: UploadPayload, asOfISO = todayISO()): Promise<IngestDraft> {
  const documentId = createId('doc');
  const kind = fileKind(payload.filename, payload.mimeType);
  let text = payload.text ?? '';
  if (!text && payload.bytes && kind !== 'image') {
    if (kind === 'pdf') text = extractPdfText(payload.bytes) ?? '';
    else text = new TextDecoder().decode(payload.bytes);
  }

  const localUri = await persistOriginal(documentId, payload, kind);

  const converted = text && kind !== 'image' ? convertStatementText(text) : null;
  if (converted) {
    const rows = openBankingToRows(converted.payload);
    const transactions = transactionsFromRows(rows, documentId, asOfISO);
    const draft = await finish(documentId, payload.filename, kind, 'deterministic', transactions, [], false, localUri);
    if (transactions.length > 0) {
      // Known CSV adapters keep the same account hint as before; statement text uses the inferred one.
      const account = converted.adapter === 'statement-text' ? converted.account : (CSV_ACCOUNTS[converted.adapter] ?? null);
      return { ...draft, account, balanceAnchors: anchorsFromRows(rows) };
    }
  }

  const pdfBase64 = kind === 'pdf' && !text && payload.bytes ? bytesToBase64(payload.bytes) : undefined;

  const ai = await extractWithAi({
    text: text ? redactPii(text) : undefined,
    imageBase64: payload.imageBase64,
    pdfBase64,
    filename: payload.filename,
    mimeType: payload.mimeType ?? undefined,
  });
  if (ai) {
    const transactions = transactionsFromRows(ai.transactions, documentId, asOfISO);
    const agreement = ai.documentType === 'bank_statement' ? null : agreementFromExtraction(ai, documentId);
    const draft = await finish(documentId, payload.filename, kind, 'ai', transactions, agreement ? [agreement] : [], false, localUri);
    return { ...draft, account: accountFromExtraction(ai), balanceAnchors: anchorsFromExtraction(ai, draft.document) };
  }

  return finish(documentId, payload.filename, kind, 'manual', [], [], true, localUri);
}

const CSV_ACCOUNTS: Record<string, AccountHint> = {
  monzo: { provider: 'Monzo', name: null, mask: null, type: 'current' },
  starling: { provider: 'Starling', name: null, mask: null, type: 'current' },
  lloyds: { provider: 'Lloyds', name: null, mask: null, type: 'current' },
  hsbc: { provider: 'HSBC', name: null, mask: null, type: 'current' },
  natwest: { provider: 'NatWest', name: null, mask: null, type: 'current' },
  barclays: { provider: 'Barclays', name: null, mask: null, type: 'current' },
};

function accountFromExtraction(ai: AiExtraction): AccountHint | null {
  if (ai.documentType !== 'bank_statement') return null;
  const provider = ai.provider ?? 'Bank account';
  const name = ai.accountName ?? provider;
  return { provider, name, mask: ai.accountLast4, type: /saving|\bpot\b|isa/i.test(name) ? 'savings' : 'current' };
}

function anchorsFromExtraction(ai: AiExtraction, document: Document): BalanceAnchorInput[] {
  if (ai.documentType !== 'bank_statement') return [];
  const anchors: BalanceAnchorInput[] = [];
  const openingDate = ai.openingBalanceDate ?? document.periodStart;
  if (ai.openingBalancePence !== null && openingDate) {
    anchors.push({ date: addDays(openingDate, -1), balancePence: ai.openingBalancePence });
  }
  const closingDate = ai.closingBalanceDate ?? document.periodEnd;
  if (ai.closingBalancePence !== null && closingDate) {
    anchors.push({ date: closingDate, balancePence: ai.closingBalancePence });
  }
  return anchors;
}

async function finish(
  id: string,
  filename: string,
  fileType: FileKind,
  parserSource: Document['parserSource'],
  transactions: Transaction[],
  agreements: Agreement[],
  needsManual: boolean,
  localUri: string | null,
): Promise<IngestDraft> {
  const summary = describe(transactions, agreements, needsManual);
  const period = periodFrom(transactions);
  return {
    document: {
      id,
      filename,
      fileType,
      documentType: guessDocumentType(filename, agreements),
      parserSource: needsManual ? 'manual' : parserSource,
      uploadedAt: new Date().toISOString(),
      ...summary,
      ...period,
      accountId: null,
      localUri,
      readAt: null,
    },
    transactions,
    agreements,
    needsManual,
    account: null,
    balanceAnchors: [],
  };
}

export function manualAgreement(input: {
  documentId: string;
  provider: string;
  type: AgreementType;
  monthlyPayment: number;
  balance: number;
  dueDate: string;
  apr: number | null;
}): { agreement: Agreement; transaction: Transaction | null } {
  const agreement: Agreement = {
    id: createId('agr'),
    documentId: input.documentId,
    provider: input.provider.trim(),
    type: input.type,
    balance: input.balance,
    monthlyPayment: input.monthlyPayment,
    apr: input.apr,
    monthsLeft: null,
    nextDueDate: input.dueDate,
    priceDeltaMonthly: null,
  };
  const category = categoriseMerchant(agreement.provider, 'out');
  const transaction =
    input.monthlyPayment > 0
      ? {
          id: createId('tx'),
          documentId: input.documentId,
          accountId: null,
          date: input.dueDate,
          merchant: agreement.provider,
          amount: input.monthlyPayment,
          direction: 'out' as const,
          category,
          isRecurring: false,
          isTransfer: category === 'transfer',
          transferPairId: null,
        }
      : null;
  return { agreement, transaction };
}

export async function rescanDocument(document: Document, asOfISO = todayISO()): Promise<IngestDraft | null> {
  if (!document.localUri) return null;
  const { readDocumentBytes, readDocumentText } = await import('../data/documentStore');
  if (document.fileType === 'csv') {
    const text = await readDocumentText(document.localUri);
    if (!text) return null;
    return ingestUpload({ filename: document.filename, mimeType: 'text/csv', text }, asOfISO);
  }
  if (document.fileType === 'pdf') {
    const bytes = await readDocumentBytes(document.localUri);
    if (!bytes) return null;
    return ingestUpload({ filename: document.filename, mimeType: 'application/pdf', bytes }, asOfISO);
  }
  const bytes = await readDocumentBytes(document.localUri);
  if (!bytes) return null;
  let binary = '';
  for (let index = 0; index < bytes.length; index += 1) binary += String.fromCharCode(bytes[index]!);
  return ingestUpload({ filename: document.filename, mimeType: 'image/jpeg', imageBase64: btoa(binary) }, asOfISO);
}
