import { addMonths, todayISO } from '../domain/dates';
import { categoriseMerchant } from '../domain/merchants';
import { formatGBP } from '../domain/money';
import type { Agreement, AgreementType, Document, FileKind, Transaction } from '../domain/types';
import { agreementTypeFor, extractWithAi, type AiExtraction } from './ai';
import { parseBankCsv } from './csv';
import { extractPdfText } from './pdfText';
import { redactPii } from './pii';

export type IngestDraft = {
  document: Document;
  transactions: Transaction[];
  agreements: Agreement[];
  needsManual: boolean;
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

function withinWindow(dateISO: string, asOfISO: string): boolean {
  return dateISO >= addMonths(asOfISO, -12) && dateISO <= addMonths(asOfISO, 2);
}

function describe(transactions: Transaction[], agreements: Agreement[], needsManual: boolean): Pick<Document, 'summaryLabel' | 'recordCount' | 'status'> {
  if (needsManual) return { summaryLabel: 'Needs a quick look', recordCount: 0, status: 'needs_input' };
  const balance = agreements.reduce((max, item) => Math.max(max, item.balance), 0);
  const hasIncome = transactions.some((item) => item.direction === 'in');
  if (!hasIncome && balance > 0) {
    return { summaryLabel: `Ready · ${formatGBP(balance)} balance`, recordCount: Math.max(transactions.length, 1), status: 'ready' };
  }
  const count = transactions.length;
  const noun = count === 1 ? 'transaction' : 'transactions';
  return { summaryLabel: `Ready · ${count} ${noun}`, recordCount: count, status: 'ready' };
}

function transactionsFromRows(
  rows: { date: string; merchant: string; amountPence: number; direction: 'in' | 'out' }[],
  documentId: string,
  asOfISO: string,
): Transaction[] {
  return rows
    .filter((row) => withinWindow(row.date, asOfISO))
    .map((row) => ({
      id: createId('tx'),
      documentId,
      date: row.date,
      merchant: row.merchant,
      amount: row.amountPence,
      direction: row.direction,
      category: categoriseMerchant(row.merchant, row.direction),
      isRecurring: false,
    }));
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

export async function ingestUpload(payload: UploadPayload, asOfISO = todayISO()): Promise<IngestDraft> {
  const documentId = createId('doc');
  const kind = fileKind(payload.filename, payload.mimeType);
  let text = payload.text ?? '';
  if (!text && payload.bytes && kind !== 'image') {
    if (kind === 'pdf') text = extractPdfText(payload.bytes) ?? '';
    else text = new TextDecoder().decode(payload.bytes);
  }

  const parsed = text && kind !== 'image' ? parseBankCsv(text) : null;
  if (parsed) {
    const transactions = transactionsFromRows(parsed.rows, documentId, asOfISO);
    const draft = finish(documentId, payload.filename, kind, 'deterministic', transactions, [], false);
    if (transactions.length > 0) return draft;
  }

  const ai = await extractWithAi({
    text: text ? redactPii(text) : undefined,
    imageBase64: payload.imageBase64,
    mimeType: payload.mimeType ?? undefined,
  });
  if (ai) {
    const transactions = transactionsFromRows(ai.transactions, documentId, asOfISO);
    const agreement = agreementFromExtraction(ai, documentId);
    return finish(documentId, payload.filename, kind, 'ai', transactions, agreement ? [agreement] : [], false);
  }

  return finish(documentId, payload.filename, kind, 'manual', [], [], true);
}

function finish(
  id: string,
  filename: string,
  fileType: FileKind,
  parserSource: Document['parserSource'],
  transactions: Transaction[],
  agreements: Agreement[],
  needsManual: boolean,
): IngestDraft {
  const summary = describe(transactions, agreements, needsManual);
  return {
    document: {
      id,
      filename,
      fileType,
      parserSource: needsManual ? 'manual' : parserSource,
      uploadedAt: new Date().toISOString(),
      ...summary,
    },
    transactions,
    agreements,
    needsManual,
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
  const transaction =
    input.monthlyPayment > 0
      ? {
          id: createId('tx'),
          documentId: input.documentId,
          date: input.dueDate,
          merchant: agreement.provider,
          amount: input.monthlyPayment,
          direction: 'out' as const,
          category: categoriseMerchant(agreement.provider, 'out'),
          isRecurring: false,
        }
      : null;
  return { agreement, transaction };
}
