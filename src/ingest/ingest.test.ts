import { deflate } from 'pako';
import { categoriseMerchant } from '../domain/merchants';
import { validateExtraction } from './ai';
import { parseBankCsv } from './csv';
import { ingestUpload } from './ingest';
import { extractPdfText } from './pdfText';
import { redactPii } from './pii';

const SPEND = { merchant: 'TESCO', amountPence: 1234, direction: 'out' as const, date: '2026-12-01' };

function expectTesco(csv: string, adapter: string) {
  const parsed = parseBankCsv(csv);
  expect(parsed?.adapter).toBe(adapter);
  expect(parsed?.rows[0]).toMatchObject(SPEND);
}

describe('UK bank CSV adapters', () => {
  test('monzo', () => {
    expectTesco(
      `Transaction ID,Date,Time,Type,Name,Emoji,Category,Amount,Currency,Local amount,Local currency,Notes and #tags,Address,Description,Category split,Money Out,Money In
tx_1,01/12/2026,09:00:00,Card payment,TESCO,,Groceries,-12.34,GBP,-12.34,GBP,,,TESCO STORES,,12.34,`,
      'monzo',
    );
  });

  test('starling', () => {
    expectTesco(
      `Date,Counter Party,Reference,Type,Amount (GBP),Balance (GBP)
01/12/2026,TESCO,Card,FASTER PAYMENT,-12.34,100.00`,
      'starling',
    );
  });

  test('lloyds ignores account numbers', () => {
    expectTesco(
      `Transaction Date,Transaction Type,Sort Code,Account Number,Transaction Description,Debit Amount,Credit Amount,Balance
01/12/2026,DEB,20-00-00,12345678,TESCO,12.34,,100.00`,
      'lloyds',
    );
    const parsed = parseBankCsv(
      `Transaction Date,Transaction Type,Sort Code,Account Number,Transaction Description,Debit Amount,Credit Amount,Balance
01/12/2026,DEB,20-00-00,12345678,TESCO,12.34,,100.00`,
    );
    expect(JSON.stringify(parsed?.rows)).not.toContain('12345678');
    expect(JSON.stringify(parsed?.rows)).not.toContain('20-00-00');
  });

  test('hsbc', () => {
    expectTesco(
      `Date,Type,Description,Paid out,Paid in,Balance
01/12/2026,DEB,TESCO,12.34,,100.00`,
      'hsbc',
    );
  });

  test('natwest', () => {
    expectTesco(
      `Date,Type,Description,Value,Balance,Account Name,Account Number
01/12/2026,POS,TESCO,-12.34,100.00,Current,12345678`,
      'natwest',
    );
  });

  test('barclays', () => {
    expectTesco(
      `Number,Date,Account,Amount,Subcategory,Memo
1,01/12/2026,Current,-12.34,Groceries,TESCO`,
      'barclays',
    );
  });

  test('barclaycard', () => {
    expectTesco(
      `Date,Description,Amount,Card Member
01/12/2026,TESCO,-12.34,Sam`,
      'barclaycard',
    );
  });

  test('amex treats a positive charge as money out', () => {
    expectTesco(
      `Date,Description,Amount,Extended Details,Appears On Your Statement As
01/12/2026,TESCO,12.34,Store,TESCO`,
      'amex',
    );
  });

  test('generic columns', () => {
    expectTesco(
      `Booking date,Details,Money
2026-12-01,TESCO,-12.34`,
      'generic',
    );
  });
});

describe('categoriser and privacy', () => {
  test('maps common UK merchants', () => {
    expect(categoriseMerchant('Tesco Extra', 'out')).toBe('essentials');
    expect(categoriseMerchant('Black Horse', 'out')).toBe('agreements');
    expect(categoriseMerchant('Pret', 'out')).toBe('everyday');
    expect(categoriseMerchant('Employer payroll', 'in')).toBe('income');
    expect(categoriseMerchant('Virgin Media', 'out')).toBe('essentials');
  });

  test('redacts identifiers before anything leaves the device', () => {
    const redacted = redactPii(
      'Pay Sam Example 20-00-00 account 12345678 card 4242 4242 4242 4242 postcode SW1A 1AA email sam@example.com NI AB123456C',
    );
    expect(redacted).not.toContain('20-00-00');
    expect(redacted).not.toContain('12345678');
    expect(redacted).not.toContain('4242');
    expect(redacted).not.toContain('SW1A');
    expect(redacted).not.toContain('sam@example.com');
    expect(redacted).not.toContain('AB123456C');
  });

  test('keeps only a safe extraction schema', () => {
    const parsed = validateExtraction({
      documentType: 'credit_card',
      provider: '4242 4242 4242 4242',
      balance: 1420,
      monthlyPayment: 48,
      apr: 0.249,
      remainingMonths: 14,
      dueDate: '20/12/2026',
      transactions: [{ date: '2026-12-01', merchant: 'TESCO', amount: 12.34, direction: 'out' }],
    });
    expect(parsed?.provider).toBeNull();
    expect(parsed?.balancePence).toBe(142000);
    expect(parsed?.transactions[0]).toMatchObject({ merchant: 'TESCO', amountPence: 1234, direction: 'out' });
  });
});

describe('pdf text and the 12 month window', () => {
  test('reads a digital statement and a compressed stream', () => {
    const plain = new TextEncoder().encode('1 0 obj << /Length 24 >> stream\nBT (Hello Mate) Tj ET\nendstream endobj');
    expect(extractPdfText(plain)).toContain('Hello Mate');

    const source = 'BT (Octopus Energy) Tj ET';
    const compressed = deflate(new TextEncoder().encode(source));
    const header = latin1Encode(`4 0 obj << /Length ${compressed.length} /Filter /FlateDecode >> stream\n`);
    const footer = latin1Encode('\nendstream endobj');
    const bytes = new Uint8Array(header.length + compressed.length + footer.length);
    bytes.set(header, 0);
    bytes.set(compressed, header.length);
    bytes.set(footer, header.length + compressed.length);
    expect(extractPdfText(bytes)).toContain('Octopus Energy');
  });

  test('drops transactions older than 12 months', async () => {
    const draft = await ingestUpload(
      {
        filename: 'statement.csv',
        text: `Date,Counter Party,Reference,Type,Amount (GBP),Balance (GBP)
01/01/2024,Old Shop,Card,CARD,-10.00,50.00
01/12/2026,TESCO,Card,CARD,-12.34,100.00`,
      },
      '2026-12-12',
    );
    expect(draft.transactions).toHaveLength(1);
    expect(draft.transactions[0].merchant).toBe('TESCO');
    expect(draft.document.parserSource).toBe('deterministic');
    expect(draft.document.summaryLabel).toBe('Ready · 1 transaction');
  });
});

function latin1Encode(value: string): Uint8Array {
  return Uint8Array.from(value, (char) => char.charCodeAt(0));
}
