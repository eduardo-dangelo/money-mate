import { addMonths, formatMonthName, monthKey, daysBetween } from '../dates';

export type SaveLabel = 'Comfortable' | 'Stretch' | 'Tough';

export type SaveSimulation = {
  monthlySavePence: number;
  label: string;
  spendingLimitPence: number;
  weeklyPence: number;
  dailyPence: number;
  versusEverydayPence: number;
  versusSurplusPence: number;
  sixMonthSavePence: number;
  tone: SaveLabel;
};

export type GoalTiming = {
  months: number;
  landingMonth: string;
  landingLabel: string;
};

const WEEK_FACTOR = 4.33;
const DAY_FACTOR = 30.4;

export function spendingLimit(
  averageIncomePence: number,
  averageEssentialsPence: number,
  averageAgreementsPence: number,
  monthlySavePence: number,
): number {
  return Math.max(averageIncomePence - averageEssentialsPence - averageAgreementsPence - monthlySavePence, 0);
}

/** Plan calculator limit = avg income − monthly save (matches Snapshot How can I save / Plan). */
export function simpleSpendingLimit(averageIncomePence: number, monthlySavePence: number): number {
  return Math.max(averageIncomePence - monthlySavePence, 0);
}

export function toneForSave(monthlySavePence: number, averageSurplusPence: number, averageIncomePence: number): SaveLabel {
  if (averageSurplusPence > 0) {
    if (monthlySavePence <= averageSurplusPence * 1.25) return 'Comfortable';
    if (monthlySavePence <= averageSurplusPence * 3.5) return 'Stretch';
    return 'Tough';
  }
  const share = averageIncomePence > 0 ? monthlySavePence / averageIncomePence : 1;
  if (share <= 0.05) return 'Comfortable';
  if (share <= 0.1) return 'Stretch';
  return 'Tough';
}

export function suggestedSavingsTarget(averageSurplusPence: number, averageIncomePence: number, averageEssentialsPence: number): number {
  const max = Math.max(0, averageIncomePence - averageEssentialsPence);
  let raw: number;
  if (averageSurplusPence > 0) {
    raw = Math.round((averageSurplusPence * 1.1) / 1000) * 1000;
    if (raw <= averageSurplusPence) raw = Math.round((averageSurplusPence + 1000) / 1000) * 1000;
  } else {
    raw = Math.round((averageIncomePence * 0.05) / 1000) * 1000;
  }
  return Math.min(Math.max(raw, 0), max);
}

export function saveSimulation(
  averageIncomePence: number,
  averageEssentialsPence: number,
  averageAgreementsPence: number,
  averageEverydayPence: number,
  averageSurplusPence: number,
  monthlySavePence: number,
  label: string,
): SaveSimulation {
  const limit = simpleSpendingLimit(averageIncomePence, monthlySavePence);
  const versusEverydayPence = limit - averageEverydayPence;
  return {
    monthlySavePence,
    label,
    spendingLimitPence: limit,
    weeklyPence: Math.round(limit / WEEK_FACTOR),
    dailyPence: Math.round(limit / DAY_FACTOR),
    versusEverydayPence,
    versusSurplusPence: monthlySavePence - averageSurplusPence,
    sixMonthSavePence: monthlySavePence * 6,
    tone: toneForSave(monthlySavePence, averageSurplusPence, averageIncomePence),
  };
}

export function monthlySaveForDeadline(targetPence: number, savedPence: number, deadlineISO: string, asOfISO: string): number {
  const remaining = Math.max(targetPence - savedPence, 0);
  const days = Math.max(daysBetween(asOfISO, deadlineISO), 1);
  const months = Math.max(days / 30.4, 1 / 30.4);
  return Math.ceil(remaining / months);
}

export function monthsToGoal(targetPence: number, savedPence: number, monthlyPence: number): number {
  if (monthlyPence <= 0) return Number.POSITIVE_INFINITY;
  const remaining = Math.max(targetPence - savedPence, 0);
  if (remaining === 0) return 0;
  return Math.ceil(remaining / monthlyPence);
}

export function goalTiming(targetPence: number, savedPence: number, monthlyPence: number, asOfISO: string): GoalTiming {
  const months = monthsToGoal(targetPence, savedPence, monthlyPence);
  if (!Number.isFinite(months)) {
    return { months: Number.POSITIVE_INFINITY, landingMonth: '', landingLabel: 'When you are ready' };
  }
  if (months === 0) {
    const now = monthKey(asOfISO);
    return { months: 0, landingMonth: now, landingLabel: formatMonthName(now) };
  }
  const landing = addMonths(asOfISO, months).slice(0, 7);
  return { months, landingMonth: landing, landingLabel: formatMonthName(landing) };
}
