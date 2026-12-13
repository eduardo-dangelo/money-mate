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
  balancePence: number | null;
  monthlyPaymentPence: number | null;
  apr: number | null;
  remainingMonths: number | null;
  dueDate: string | null;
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

  const extraction: AiExtraction = {
    documentType,
    provider: cleanText(record.provider),
    balancePence: poundsToPence(record.balance),
    monthlyPaymentPence: poundsToPence(record.monthlyPayment),
    apr,
    remainingMonths,
    dueDate,
    transactions,
  };
  const hasSignal =
    extraction.transactions.length > 0 ||
    extraction.balancePence !== null ||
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

export async function extractWithAi(input: { text?: string; imageBase64?: string; mimeType?: string }): Promise<AiExtraction | null> {
  const key = process.env.EXPO_PUBLIC_AI_API_KEY;
  if (!key) return null;
  const base = (process.env.EXPO_PUBLIC_AI_BASE_URL ?? 'https://api.openai.com/v1').replace(/\/$/, '');
  const model = process.env.EXPO_PUBLIC_AI_MODEL ?? 'gpt-4o-mini';
  const instruction =
    'Return only JSON with keys documentType, provider, balance, monthlyPayment, apr, remainingMonths, dueDate, transactions. ' +
    'documentType is bank_statement, credit_card, finance_agreement, utility, or unknown. ' +
    'balance and monthlyPayment are numbers in pounds or null. apr is a decimal like 0.249 or null. ' +
    'remainingMonths is an integer or null. dueDate is YYYY-MM-DD or null. ' +
    'transactions is an array of { date, merchant, amount, direction } where amount is pounds and direction is in or out. ' +
    'Do not include account numbers, sort codes, addresses, or full names.';

  const userContent: unknown[] = [{ type: 'text', text: instruction }];
  if (input.text) userContent.push({ type: 'text', text: redactPii(input.text).slice(0, 12000) });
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
        temperature: 0,
        messages: [{ role: 'user', content: userContent }],
      }),
    });
    if (!response.ok) return null;
    const payload = (await response.json()) as { choices?: { message?: { content?: string } }[] };
    const content = payload.choices?.[0]?.message?.content;
    if (!content) return null;
    return validateExtraction(JSON.parse(stripFence(content)));
  } catch {
    return null;
  }
}
