import { parseUkDate } from '../domain/dates';
import { categoriseMerchant } from '../domain/merchants';
import type { AgreementType, Direction } from '../domain/types';
import { looksLikeIdentifier, redactPii } from './pii';

export type AiTransaction = {
  date: string;
  merchant: string;
  amountPence: number;
  direction: Direction;
};

export type AiExtraction = {
  documentType: 'bank_statement' | 'credit_card' | 'finance_agreement' | 'utility' | 'unknown';
  provider: string | null;
  accountName: string | null;
  accountLast4: string | null;
  balancePence: number | null;
  monthlyPaymentPence: number | null;
  apr: number | null;
  remainingMonths: number | null;
  dueDate: string | null;
  openingBalancePence: number | null;
  openingBalanceDate: string | null;
  closingBalancePence: number | null;
  closingBalanceDate: string | null;
  transactions: AiTransaction[];
};

const DOCUMENT_TYPES = new Set(['bank_statement', 'credit_card', 'finance_agreement', 'utility', 'unknown']);

function poundsToPence(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  return Math.round(value * 100);
}

function cleanText(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed || looksLikeIdentifier(trimmed)) return null;
  return redactPii(trimmed);
}

export function validateExtraction(value: unknown): AiExtraction | null {
  if (!value || typeof value !== 'object') return null;
  const record = value as Record<string, unknown>;
  const documentType = DOCUMENT_TYPES.has(String(record.documentType))
    ? (record.documentType as AiExtraction['documentType'])
    : 'unknown';
  const transactions = Array.isArray(record.transactions)
    ? record.transactions.flatMap((item) => {
        if (!item || typeof item !== 'object') return [];
        const row = item as Record<string, unknown>;
        const date = typeof row.date === 'string' ? parseUkDate(row.date) : null;
        const merchant = cleanText(row.merchant);
        const amountPence = poundsToPence(row.amount);
        const direction: Direction | null = row.direction === 'in' || row.direction === 'out' ? row.direction : null;
        if (!date || !merchant || amountPence === null || amountPence === 0 || !direction) return [];
        return [{ date, merchant, amountPence: Math.abs(amountPence), direction }];
      })
    : [];

  const apr = typeof record.apr === 'number' && record.apr > 0 && record.apr < 1 ? record.apr : null;
  const remainingMonths =
    typeof record.remainingMonths === 'number' && record.remainingMonths > 0
      ? Math.round(record.remainingMonths)
      : null;
  const dueDate = typeof record.dueDate === 'string' ? parseUkDate(record.dueDate) : null;
  const dateField = (value: unknown) => (typeof value === 'string' ? parseUkDate(value) : null);
  const accountLast4 =
    typeof record.accountLast4 === 'string' && /^\d{4}$/.test(record.accountLast4.trim()) ? record.accountLast4.trim() : null;

  const extraction: AiExtraction = {
    documentType,
    provider: cleanText(record.provider),
    accountName: cleanText(record.accountName),
    accountLast4,
    balancePence: poundsToPence(record.balance),
    monthlyPaymentPence: poundsToPence(record.monthlyPayment),
    apr,
    remainingMonths,
    dueDate,
    openingBalancePence: poundsToPence(record.openingBalance),
    openingBalanceDate: dateField(record.openingBalanceDate),
    closingBalancePence: poundsToPence(record.closingBalance),
    closingBalanceDate: dateField(record.closingBalanceDate),
    transactions,
  };
  const hasSignal =
    extraction.transactions.length > 0 ||
    extraction.balancePence !== null ||
    extraction.closingBalancePence !== null ||
    extraction.monthlyPaymentPence !== null;
  return hasSignal ? extraction : null;
}

export function agreementTypeFor(documentType: AiExtraction['documentType']): AgreementType {
  if (documentType === 'credit_card') return 'credit_card';
  if (documentType === 'utility') return 'utility';
  if (documentType === 'finance_agreement') return 'loan';
  return 'loan';
}

export function categoryForExtraction(merchant: string, direction: Direction) {
  return categoriseMerchant(merchant, direction);
}

function stripFence(text: string): string {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  return (fenced?.[1] ?? text).trim();
}

export async function extractWithAi(input: {
  text?: string;
  imageBase64?: string;
  pdfBase64?: string;
  filename?: string;
  mimeType?: string;
}): Promise<AiExtraction | null> {
  const key = process.env.EXPO_PUBLIC_AI_API_KEY;
  if (!key) {
    console.warn('[ingest/ai] EXPO_PUBLIC_AI_API_KEY is not set; skipping AI extraction.');
    return null;
  }
  if (!input.text && !input.imageBase64 && !input.pdfBase64) {
    console.warn('[ingest/ai] No text, image, or PDF data provided; skipping AI extraction.');
    return null;
  }
  const base = (process.env.EXPO_PUBLIC_AI_BASE_URL ?? 'https://api.openai.com/v1').replace(/\/$/, '');
  const model = process.env.EXPO_PUBLIC_AI_MODEL ?? 'gpt-4o-mini';
  const instruction =
    'Return only JSON with keys documentType, provider, accountName, accountLast4, balance, monthlyPayment, apr, remainingMonths, dueDate, ' +
    'openingBalance, openingBalanceDate, closingBalance, closingBalanceDate, transactions. ' +
    'documentType is bank_statement, credit_card, finance_agreement, utility, or unknown. ' +
    'provider is the bank or lender name. accountName is the account product name (e.g. "Current Account", "Savings Pot") or null. ' +
    'accountLast4 is only the last 4 digits of the account or card number as a string, or null. ' +
    'balance is the amount owed on a credit card or finance agreement in pounds, or null for bank statements. ' +
    'monthlyPayment is a number in pounds or null. apr is a decimal like 0.249 or null. ' +
    'remainingMonths is an integer or null. dueDate is YYYY-MM-DD or null. ' +
    'openingBalance and closingBalance are the statement start and end balances in pounds (negative if overdrawn), or null; ' +
    'openingBalanceDate and closingBalanceDate are their YYYY-MM-DD dates or null. ' +
    'transactions is an array of { date, merchant, amount, direction } where amount is pounds and direction is in or out. ' +
    'Do not include full account numbers, sort codes, addresses, or full names.';

  const userContent: unknown[] = [{ type: 'text', text: instruction }];
  if (input.text) userContent.push({ type: 'text', text: redactPii(input.text).slice(0, 12000) });
  if (input.pdfBase64) {
    userContent.push({
      type: 'file',
      file: {
        filename: input.filename ?? 'statement.pdf',
        file_data: `data:application/pdf;base64,${input.pdfBase64}`,
      },
    });
  }
  if (input.imageBase64) {
    const mime = input.mimeType ?? 'image/jpeg';
    userContent.push({ type: 'image_url', image_url: { url: `data:${mime};base64,${input.imageBase64}` } });
  }

  try {
    const response = await fetch(`${base}/chat/completions`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${key}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model,
        messages: [{ role: 'user', content: userContent }],
      }),
    });
    if (!response.ok) {
      const errorBody = await response.text().catch(() => '');
      console.error('[ingest/ai] OpenAI request failed:', response.status, errorBody);
      return null;
    }
    const payload = (await response.json()) as { choices?: { message?: { content?: string } }[] };
    const content = payload.choices?.[0]?.message?.content;
    if (!content) {
      console.warn('[ingest/ai] OpenAI returned empty message content.');
      return null;
    }
    const parsed = validateExtraction(JSON.parse(stripFence(content)));
    if (!parsed) {
      console.warn('[ingest/ai] OpenAI response contained no usable transactions or agreement fields.');
    }
    return parsed;
  } catch (error) {
    console.error('[ingest/ai] AI extraction error:', error);
    return null;
  }
}
