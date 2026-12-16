import type { Ledger } from '../types';
import { analysisWindow, roundHalfUpPence, sumCategory, sumIncome, sumSpending, txsInMonths } from './analysis';
import { buildFuMoney } from './fuMoney';
import { buildSnapshot } from './snapshot';

export type HealthBand = 'thriving' | 'steady' | 'tight' | 'needs_care';

export type HealthSummary = {
  score: number | null;
  band: HealthBand | null;
  savingsRatePct: number;
  positiveMonths: number;
  monthCount: number;
  averageSurplusPence: number;
  runwayMonths: number;
  sentence: string;
  needsIncome: boolean;
};

function clamp01(value: number): number {
  return Math.min(Math.max(value, 0), 1);
}

export function healthBand(score: number): HealthBand {
  if (score >= 75) return 'thriving';
  if (score >= 55) return 'steady';
  if (score >= 35) return 'tight';
  return 'needs_care';
}

export function buildHealth(ledger: Ledger, asOfISO: string): HealthSummary {
  const window = analysisWindow(ledger, asOfISO, 6);
  const monthCount = Math.max(window.months.length, 1);
  const txs = txsInMonths(ledger, window.months);
  const averageIncome = Math.round(sumIncome(txs) / monthCount);
  const averageOut = Math.round(sumSpending(txs) / monthCount);
  const averageSurplus = averageIncome - averageOut;
  const averageEssentials = Math.round(sumCategory(txs, 'essentials') / monthCount);
  const averageAgreements = Math.round(sumCategory(txs, 'agreements') / monthCount);
  const fu = buildFuMoney(ledger, asOfISO);

  if (averageIncome <= 0) {
    return {
      score: null,
      band: null,
      savingsRatePct: 0,
      positiveMonths: 0,
      monthCount,
      averageSurplusPence: averageSurplus,
      runwayMonths: fu.runwayMonths,
      sentence: 'Add a statement with your income to see your account health.',
      needsIncome: true,
    };
  }

  const s = clamp01(averageSurplus <= 0 ? 0 : averageSurplus / averageIncome / 0.15) * 100;
  let positiveMonths = 0;
  for (const month of window.months) {
    if (buildSnapshot(ledger, month, asOfISO).surplus >= 0) positiveMonths += 1;
  }
  const p = (positiveMonths / monthCount) * 100;
  const commitmentsShare = (averageEssentials + averageAgreements) / averageIncome;
  const c = clamp01((1 - commitmentsShare) / 0.5) * 100;
  const f = clamp01(fu.runwayMonths / 6) * 100;
  const score = roundHalfUpPence(0.4 * s + 0.2 * p + 0.2 * c + 0.2 * f);
  const band = healthBand(score);
  const savingsRatePct = Math.round((Math.max(averageSurplus, 0) / averageIncome) * 1000) / 10;

  let sentence = '';
  if (averageSurplus <= 0 && (band === 'tight' || band === 'needs_care')) {
    sentence =
      'More is going out than coming in right now. No judgement — let’s look at one small change in Plan together.';
  } else if (band === 'thriving') {
    sentence = `Brilliant — you’re keeping ${savingsRatePct}% of what comes in and your cushion covers ${fu.runwayMonths.toFixed(1)} months. Keep doing what you’re doing.`;
  } else if (band === 'steady') {
    sentence =
      'Nice work — you’re on steady ground, with money left over in most months. A small extra saving each month would build your cushion faster.';
  } else if (band === 'tight') {
    sentence = `You’re keeping things together — ${positiveMonths} of the last ${monthCount} months left something over, with about £${Math.round(Math.abs(averageSurplus) / 100)} a month spare. A little care with everyday spending would give you more room.`;
  } else {
    sentence =
      'Things are tight right now, and that’s okay — small steps count. Take a look at your Plan for a couple of easy ways to free up room.';
  }

  return {
    score,
    band,
    savingsRatePct,
    positiveMonths,
    monthCount,
    averageSurplusPence: averageSurplus,
    runwayMonths: fu.runwayMonths,
    sentence,
    needsIncome: false,
  };
}
