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

export type HealthFactorKey = 'surplus' | 'positive_months' | 'commitments' | 'runway';

export type HealthFactor = {
  key: HealthFactorKey;
  label: string;
  weight: number;
  score: number;
  weighted: number;
  detail: string;
};

export type HealthAccountContribution = {
  id: string;
  name: string;
  type: string;
  balancePence: number;
};

export type HealthMonthTrend = {
  month: string;
  surplusPence: number;
};

export type HealthAnalysis = HealthSummary & {
  windowMonths: string[];
  averageIncomePence: number;
  averageSpendingPence: number;
  averageEssentialsPence: number;
  averageAgreementsPence: number;
  totalBalancesPence: number;
  factors: HealthFactor[];
  accounts: HealthAccountContribution[];
  monthlySurplus: HealthMonthTrend[];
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

function accountContributions(ledger: Ledger): HealthAccountContribution[] {
  const latestSnap = new Map<string, { date: string; value: number }>();
  for (const snap of ledger.investmentSnapshots ?? []) {
    const current = latestSnap.get(snap.accountId);
    if (!current || snap.date > current.date) latestSnap.set(snap.accountId, { date: snap.date, value: snap.value });
  }
  // Match latestTotalBalances: when any investment snapshots exist, only snap-backed investments count.
  const preferInvestmentSnaps = latestSnap.size > 0;

  const rows: HealthAccountContribution[] = [];
  for (const account of ledger.accounts) {
    if (account.type === 'credit_card' || account.type === 'loan') continue;
    if (account.type === 'investment') {
      const snap = latestSnap.get(account.id);
      if (preferInvestmentSnaps) {
        if (!snap) continue;
        rows.push({ id: account.id, name: account.name, type: account.type, balancePence: snap.value });
      } else {
        rows.push({
          id: account.id,
          name: account.name,
          type: account.type,
          balancePence: Math.max(account.balancePence, 0),
        });
      }
      continue;
    }
    if (account.type === 'current' || account.type === 'savings') {
      rows.push({
        id: account.id,
        name: account.name,
        type: account.type,
        balancePence: Math.max(account.balancePence, 0),
      });
    }
  }
  return rows.sort((left, right) => right.balancePence - left.balancePence);
}

export function buildHealthAnalysis(ledger: Ledger, asOfISO: string): HealthAnalysis {
  const window = analysisWindow(ledger, asOfISO, 6);
  const monthCount = Math.max(window.months.length, 1);
  const txs = txsInMonths(ledger, window.months);
  const averageIncomePence = Math.round(sumIncome(txs) / monthCount);
  const averageSpendingPence = Math.round(sumSpending(txs) / monthCount);
  const averageSurplusPence = averageIncomePence - averageSpendingPence;
  const averageEssentialsPence = Math.round(sumCategory(txs, 'essentials') / monthCount);
  const averageAgreementsPence = Math.round(sumCategory(txs, 'agreements') / monthCount);
  const fu = buildFuMoney(ledger, asOfISO);
  const accounts = accountContributions(ledger);
  const monthlySurplus = [...window.months]
    .reverse()
    .map((month) => ({
      month,
      surplusPence: buildSnapshot(ledger, month, asOfISO).surplus,
    }));

  const emptyFactors: HealthFactor[] = [];

  if (averageIncomePence <= 0) {
    return {
      score: null,
      band: null,
      savingsRatePct: 0,
      positiveMonths: 0,
      monthCount,
      averageSurplusPence,
      runwayMonths: fu.runwayMonths,
      sentence: 'Add a statement with your income to see your account health.',
      needsIncome: true,
      windowMonths: window.months,
      averageIncomePence,
      averageSpendingPence,
      averageEssentialsPence,
      averageAgreementsPence,
      totalBalancesPence: fu.totalBalancesPence,
      factors: emptyFactors,
      accounts,
      monthlySurplus,
    };
  }

  const surplusScore = clamp01(averageSurplusPence <= 0 ? 0 : averageSurplusPence / averageIncomePence / 0.15) * 100;
  let positiveMonths = 0;
  for (const month of window.months) {
    if (buildSnapshot(ledger, month, asOfISO).surplus >= 0) positiveMonths += 1;
  }
  const positiveScore = (positiveMonths / monthCount) * 100;
  const commitmentsShare = (averageEssentialsPence + averageAgreementsPence) / averageIncomePence;
  const commitmentsScore = clamp01((1 - commitmentsShare) / 0.5) * 100;
  const runwayScore = clamp01(fu.runwayMonths / 6) * 100;
  const score = roundHalfUpPence(0.4 * surplusScore + 0.2 * positiveScore + 0.2 * commitmentsScore + 0.2 * runwayScore);
  const band = healthBand(score);
  const savingsRatePct = Math.round((Math.max(averageSurplusPence, 0) / averageIncomePence) * 1000) / 10;

  const factors: HealthFactor[] = [
    {
      key: 'surplus',
      label: 'Monthly surplus',
      weight: 0.4,
      score: Math.round(surplusScore),
      weighted: Math.round(0.4 * surplusScore),
      detail: `Average spare after spending is weighed against a 15% savings target. Higher leftover raises this part (40% of the score).`,
    },
    {
      key: 'positive_months',
      label: 'Months in the black',
      weight: 0.2,
      score: Math.round(positiveScore),
      weighted: Math.round(0.2 * positiveScore),
      detail: `${positiveMonths} of the last ${monthCount} months ended with money left over (20% of the score).`,
    },
    {
      key: 'commitments',
      label: 'Essentials & agreements',
      weight: 0.2,
      score: Math.round(commitmentsScore),
      weighted: Math.round(0.2 * commitmentsScore),
      detail: `Share of income going to essentials and agreements. More headroom after those bills lifts this part (20% of the score).`,
    },
    {
      key: 'runway',
      label: 'FU runway',
      weight: 0.2,
      score: Math.round(runwayScore),
      weighted: Math.round(0.2 * runwayScore),
      detail: `Balances ÷ average monthly spending, scored toward a 6-month cushion (20% of the score).`,
    },
  ];

  let sentence = '';
  if (averageSurplusPence <= 0 && (band === 'tight' || band === 'needs_care')) {
    sentence =
      'More is going out than coming in right now. No judgement — let’s look at one small change in Plan together.';
  } else if (band === 'thriving') {
    sentence = `Brilliant — you’re keeping ${savingsRatePct}% of what comes in and your cushion covers ${fu.runwayMonths.toFixed(1)} months. Keep doing what you’re doing.`;
  } else if (band === 'steady') {
    sentence =
      'Nice work — you’re on steady ground, with money left over in most months. A small extra saving each month would build your cushion faster.';
  } else if (band === 'tight') {
    sentence = `You’re keeping things together — ${positiveMonths} of the last ${monthCount} months left something over, with about £${Math.round(Math.abs(averageSurplusPence) / 100)} a month spare. A little care with everyday spending would give you more room.`;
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
    averageSurplusPence,
    runwayMonths: fu.runwayMonths,
    sentence,
    needsIncome: false,
    windowMonths: window.months,
    averageIncomePence,
    averageSpendingPence,
    averageEssentialsPence,
    averageAgreementsPence,
    totalBalancesPence: fu.totalBalancesPence,
    factors,
    accounts,
    monthlySurplus,
  };
}

export function buildHealth(ledger: Ledger, asOfISO: string): HealthSummary {
  const analysis = buildHealthAnalysis(ledger, asOfISO);
  return {
    score: analysis.score,
    band: analysis.band,
    savingsRatePct: analysis.savingsRatePct,
    positiveMonths: analysis.positiveMonths,
    monthCount: analysis.monthCount,
    averageSurplusPence: analysis.averageSurplusPence,
    runwayMonths: analysis.runwayMonths,
    sentence: analysis.sentence,
    needsIncome: analysis.needsIncome,
  };
}
