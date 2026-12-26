import { parsePoundsToPence } from '../domain/money';
import { parseUkDate } from '../domain/dates';
import type { Direction } from '../domain/types';

export type ParsedRow = {
  date: string;
  merchant: string;
  amountPence: number;
  direction: Direction;
  /** Running balance after the transaction, when the statement has a balance column. */
  balancePence?: number | null;
  /** Raw statement narrative, when it differs from the merchant name. */
  description?: string;
  transactionId?: string;
  /** Card repayment or own-account payment already counted on the paying account. */
  isTransfer?: boolean;
};

type Table = { headers: string[]; rows: string[][] };

function parseCsv(text: string): Table | null {
  const cleaned = text.replace(/^\uFEFF/, '').trim();
  if (!cleaned) return null;
  const records: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let index = 0; index < cleaned.length; index += 1) {
    const char = cleaned[index];
    if (inQuotes) {
      if (char === '"') {
        if (cleaned[index + 1] === '"') {
          cell += '"';
          index += 1;
        } else {
          inQuotes = false;
        }
      } else {
        cell += char;
      }
      continue;
    }
    if (char === '"') {
      inQuotes = true;
    } else if (char === ',') {
      row.push(cell.trim());
      cell = '';
    } else if (char === '\n') {
      row.push(cell.trim());
      if (row.some((value) => value.length > 0)) records.push(row);
      row = [];
      cell = '';
    } else if (char !== '\r') {
      cell += char;
    }
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell.trim());
    if (row.some((value) => value.length > 0)) records.push(row);
  }
  if (records.length < 2) return null;
  return {
    headers: records[0].map((header) => header.trim().toLowerCase().replace(/\s+/g, ' ')),
    rows: records.slice(1),
  };
}

function column(headers: string[], ...needles: string[]): number {
  for (const needle of needles) {
    const exact = headers.indexOf(needle);
    if (exact >= 0) return exact;
  }
  return headers.findIndex((header) => needles.some((needle) => header.includes(needle)));
}

function cell(row: string[], index: number): string {
  if (index < 0) return '';
  return row[index]?.trim() ?? '';
}

function balanceColumn(headers: string[]): number {
  return column(headers, 'balance');
}

/** Adds the running balance / narrative / id that sit alongside a parsed row, when the statement has them. */
function withStatementExtras(parsed: ParsedRow, table: Table, row: string[]): ParsedRow {
  const balance = parsePoundsToPence(cell(row, balanceColumn(table.headers)));
  const description = cell(row, column(table.headers, 'description', 'narrative', 'details'));
  const transactionId = cell(row, table.headers.indexOf('transaction id'));
  return {
    ...parsed,
    ...(balance !== null ? { balancePence: balance } : {}),
    ...(description && description !== parsed.merchant ? { description } : {}),
    ...(transactionId ? { transactionId } : {}),
  };
}

function signedRow(dateRaw: string, merchant: string, amountRaw: string, positiveIsOut = false): ParsedRow | null {
  const date = parseUkDate(dateRaw);
  const parsed = parsePoundsToPence(amountRaw);
  if (!date || parsed === null || parsed === 0 || !merchant.trim()) return null;
  const out = positiveIsOut ? parsed > 0 : parsed < 0;
  return {
    date,
    merchant: merchant.trim(),
    amountPence: Math.abs(parsed),
    direction: out ? 'out' : 'in',
  };
}

function rowFromPence(dateRaw: string, merchant: string, pence: number, direction: Direction): ParsedRow | null {
  const date = parseUkDate(dateRaw);
  if (!date || pence === 0 || !merchant.trim()) return null;
  return { date, merchant: merchant.trim(), amountPence: Math.abs(pence), direction };
}

function splitColumns(dateRaw: string, merchant: string, debitRaw: string, creditRaw: string): ParsedRow | null {
  const debit = parsePoundsToPence(debitRaw);
  const credit = parsePoundsToPence(creditRaw);
  if (debit && debit !== 0) return rowFromPence(dateRaw, merchant, debit, 'out');
  if (credit && credit !== 0) return rowFromPence(dateRaw, merchant, credit, 'in');
  return null;
}

type Adapter = {
  id: string;
  matches: (headers: string[]) => boolean;
  parse: (table: Table) => ParsedRow[];
};

const adapters: Adapter[] = [
  {
    id: 'monzo',
    matches: (headers) =>
      headers.includes('transaction id') ||
      (headers.includes('emoji') && headers.includes('amount')) ||
      (headers.includes('money out') && headers.includes('money in')),
    parse: (table) => {
      const date = column(table.headers, 'date');
      const name = column(table.headers, 'name');
      const description = column(table.headers, 'description');
      const amount = column(table.headers, 'amount');
      const moneyOut = table.headers.indexOf('money out');
      const moneyIn = table.headers.indexOf('money in');
      return table.rows.flatMap((row) => {
        const merchant = cell(row, name) || cell(row, description);
        if (moneyOut >= 0 || moneyIn >= 0) {
          const split = splitColumns(cell(row, date), merchant, cell(row, moneyOut), cell(row, moneyIn));
          if (split) return [withStatementExtras(split, table, row)];
        }
        const parsed = signedRow(cell(row, date), merchant, cell(row, amount));
        return parsed ? [withStatementExtras(parsed, table, row)] : [];
      });
    },
  },
  {
    id: 'starling',
    matches: (headers) => headers.some((header) => header.includes('counter party')) && headers.some((header) => header.includes('amount (gbp)')),
    parse: (table) => {
      const date = column(table.headers, 'date');
      const name = column(table.headers, 'counter party');
      const amount = column(table.headers, 'amount (gbp)');
      return table.rows.flatMap((row) => {
        const parsed = signedRow(cell(row, date), cell(row, name), cell(row, amount));
        return parsed ? [withStatementExtras(parsed, table, row)] : [];
      });
    },
  },
  {
    id: 'lloyds',
    matches: (headers) => headers.includes('transaction date') && headers.includes('debit amount') && headers.includes('credit amount'),
    parse: (table) => {
      const date = column(table.headers, 'transaction date');
      const name = column(table.headers, 'transaction description');
      const debit = column(table.headers, 'debit amount');
      const credit = column(table.headers, 'credit amount');
      return table.rows.flatMap((row) => {
        const parsed = splitColumns(cell(row, date), cell(row, name), cell(row, debit), cell(row, credit));
        return parsed ? [withStatementExtras(parsed, table, row)] : [];
      });
    },
  },
  {
    id: 'hsbc',
    matches: (headers) => headers.includes('paid out') && headers.includes('paid in'),
    parse: (table) => {
      const date = column(table.headers, 'date');
      const name = column(table.headers, 'description');
      const debit = column(table.headers, 'paid out');
      const credit = column(table.headers, 'paid in');
      return table.rows.flatMap((row) => {
        const parsed = splitColumns(cell(row, date), cell(row, name), cell(row, debit), cell(row, credit));
        return parsed ? [withStatementExtras(parsed, table, row)] : [];
      });
    },
  },
  {
    id: 'natwest',
    matches: (headers) => headers.includes('account name') && headers.includes('value'),
    parse: (table) => {
      const date = column(table.headers, 'date');
      const name = column(table.headers, 'description');
      const amount = column(table.headers, 'value');
      return table.rows.flatMap((row) => {
        const parsed = signedRow(cell(row, date), cell(row, name), cell(row, amount));
        return parsed ? [withStatementExtras(parsed, table, row)] : [];
      });
    },
  },
  {
    id: 'barclays',
    matches: (headers) => headers.includes('subcategory') && headers.includes('memo'),
    parse: (table) => {
      const date = column(table.headers, 'date');
      const name = column(table.headers, 'memo');
      const amount = column(table.headers, 'amount');
      return table.rows.flatMap((row) => {
        const parsed = signedRow(cell(row, date), cell(row, name), cell(row, amount));
        return parsed ? [withStatementExtras(parsed, table, row)] : [];
      });
    },
  },
  {
    id: 'amex',
    matches: (headers) => headers.some((header) => header.includes('extended details') || header.includes('appears on your statement')),
    parse: (table) => {
      const date = column(table.headers, 'date');
      const name = column(table.headers, 'description');
      const amount = column(table.headers, 'amount');
      return table.rows.flatMap((row) => {
        const parsed = signedRow(cell(row, date), cell(row, name), cell(row, amount), true);
        return parsed ? [withStatementExtras(parsed, table, row)] : [];
      });
    },
  },
  {
    id: 'barclaycard',
    matches: (headers) => headers.some((header) => header.includes('card member') || header.includes('card number')),
    parse: (table) => {
      const date = column(table.headers, 'date');
      const name = column(table.headers, 'description');
      const amount = column(table.headers, 'amount');
      return table.rows.flatMap((row) => {
        const parsed = signedRow(cell(row, date), cell(row, name), cell(row, amount));
        return parsed ? [withStatementExtras(parsed, table, row)] : [];
      });
    },
  },
];

function genericParse(table: Table): ParsedRow[] {
  const date = column(table.headers, 'date', 'posted');
  const name = column(table.headers, 'description', 'details', 'narrative', 'merchant', 'memo', 'name');
  const amount = column(table.headers, 'amount', 'money', 'value');
  const debit = column(table.headers, 'debit', 'money out', 'paid out');
  const credit = column(table.headers, 'credit', 'money in', 'paid in');
  if (date < 0 || name < 0) return [];
  return table.rows.flatMap((row) => {
    if (debit >= 0 || credit >= 0) {
      const split = splitColumns(cell(row, date), cell(row, name), cell(row, debit), cell(row, credit));
      if (split) return [withStatementExtras(split, table, row)];
    }
    const parsed = signedRow(cell(row, date), cell(row, name), cell(row, amount));
    return parsed ? [withStatementExtras(parsed, table, row)] : [];
  });
}

export function parseBankCsv(text: string): { adapter: string; rows: ParsedRow[] } | null {
  const table = parseCsv(text);
  if (!table) return null;
  const adapter = adapters.find((item) => item.matches(table.headers));
  if (adapter) {
    const rows = adapter.parse(table);
    return rows.length > 0 ? { adapter: adapter.id, rows } : null;
  }
  const rows = genericParse(table);
  return rows.length > 0 ? { adapter: 'generic', rows } : null;
}
