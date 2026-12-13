import { formatMonthShort, parseISODate } from '../dates';
import type { Ledger } from '../types';

export type Horizon = 3 | 6;

export type CashflowPoint = {
  index: number;
  label: string;
  baselinePence: number;
  tweakedPence: number;
};

export type CashflowProjection = {
  horizon: Horizon;
  activeMonthlySaving: number;
  improvedBy: number;
  targetLabel: string;
  points: CashflowPoint[];
  baselineEnd: number;
  tweakedEnd: number;
};

export function projectCashflow(ledger: Ledger, horizon: Horizon, asOfISO: string): CashflowProjection {
  const activeMonthlySaving = ledger.tweaks
    .filter((tweak) => tweak.isActive)
    .reduce((sum, tweak) => sum + tweak.monthlySaving, 0);
  const start = parseISODate(`${asOfISO.slice(0, 7)}-01`);
  const points: CashflowPoint[] = [];

  for (let index = 0; index <= horizon; index += 1) {
    const baselinePence = ledger.projection.openingBalancePence + index * ledger.projection.structuralNetPence;
    const tweakedPence = baselinePence + index * activeMonthlySaving;
    const label =
      index === 0
        ? 'Now'
        : formatMonthShort(shiftMonth(start, index - 1));
    points.push({ index, label, baselinePence, tweakedPence });
  }

  const end = points[points.length - 1];
  return {
    horizon,
    activeMonthlySaving,
    improvedBy: activeMonthlySaving * horizon,
    targetLabel: end.label,
    points,
    baselineEnd: end.baselinePence,
    tweakedEnd: end.tweakedPence,
  };
}

function shiftMonth(start: Date, offset: number): string {
  const date = new Date(start.getTime());
  date.setUTCMonth(date.getUTCMonth() + offset);
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
}
