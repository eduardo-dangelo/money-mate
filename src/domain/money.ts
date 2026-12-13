const wholePounds = new Intl.NumberFormat('en-GB', {
  style: 'currency',
  currency: 'GBP',
  maximumFractionDigits: 0,
});

const withPence = new Intl.NumberFormat('en-GB', {
  style: 'currency',
  currency: 'GBP',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function formatGBP(pence: number): string {
  const pounds = pence / 100;
  return Number.isInteger(pounds) ? wholePounds.format(pounds) : withPence.format(pounds);
}

export function formatGBPCompact(pence: number): string {
  const pounds = Math.round(pence / 100);
  const sign = pounds < 0 ? '-' : '';
  const abs = Math.abs(pounds);
  if (abs >= 1000) {
    const thousands = abs / 1000;
    const body = Number.isInteger(thousands)
      ? String(thousands)
      : thousands.toFixed(1).replace(/\.0$/, '');
    return `${sign}£${body}k`;
  }
  return `${sign}£${abs.toLocaleString('en-GB')}`;
}

export function parsePoundsToPence(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const wrapped = /^\(.*\)$/.test(trimmed);
  const cleaned = trimmed.replace(/[£,\s]/g, '').replace(/[()]/g, '');
  if (!/^-?\d+(\.\d{1,2})?$/.test(cleaned)) return null;
  const negative = wrapped || cleaned.startsWith('-');
  const [whole, frac = ''] = cleaned.replace('-', '').split('.');
  const pence = Number(whole) * 100 + Number(frac.padEnd(2, '0').slice(0, 2));
  if (!Number.isFinite(pence)) return null;
  return negative ? -pence : pence;
}

/** Monthly interest in pence. APR is a decimal, such as 0.249. */
export function monthlyInterestPence(balancePence: number, apr: number): number {
  const basisPoints = Math.round(apr * 10000);
  return Math.round((balancePence * basisPoints) / 120_000);
}

export function gbp(pounds: number): number {
  return Math.round(pounds * 100);
}
