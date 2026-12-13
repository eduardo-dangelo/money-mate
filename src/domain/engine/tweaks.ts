import { daysBetween } from '../dates';
import { broadbandBenchmark, isSubscription } from '../merchants';
import { formatGBP, monthlyInterestPence } from '../money';
import type { Ledger, Tweak } from '../types';
import type { RecurringSeries } from './recurring';

function joinNames(names: string[]): string {
  if (names.length <= 1) return names[0] ?? '';
  if (names.length === 2) return `${names[0]} & ${names[1]}`;
  return `${names.slice(0, -1).join(', ')} & ${names[names.length - 1]}`;
}

function subscriptionTweak(series: RecurringSeries[], asOfISO: string): Tweak | null {
  const unused = series.filter((item) => {
    if (!isSubscription(item.merchant)) return false;
    return daysBetween(item.earliestDate, asOfISO) >= 60;
  });
  if (unused.length === 0) return null;
  const monthlySaving = unused.reduce((sum, item) => sum + item.latestAmount, 0);
  const names = unused.map((item) => item.merchant);
  const breakdown = unused.map((item) => `${item.merchant} ${formatGBP(item.latestAmount)}`).join(', ');
  return {
    id: 'tweak-subs',
    title: `${unused.length} unused subscription${unused.length === 1 ? '' : 's'}`,
    description: `${joinNames(names)} unused 60+ days.`,
    details: `These charges repeat every month, and nothing else shows up for them in the last 60 days. ${breakdown}. Together that's ${formatGBP(monthlySaving)} a month.`,
    nextStep: 'Cancel any you are not using. The projection drops them straight away.',
    monthlySaving,
    category: 'subscriptions',
    isActive: true,
    sourceIds: unused.flatMap((item) => item.transactionIds),
  };
}

function cardTweaks(ledger: Ledger): Tweak[] {
  return ledger.agreements
    .filter((agreement) => agreement.type === 'credit_card' && agreement.apr !== null && agreement.apr >= 0.15 && agreement.balance > 0)
    .map((agreement) => {
      const apr = agreement.apr ?? 0;
      const monthlySaving = monthlyInterestPence(agreement.balance, apr);
      const aprLabel = `${(apr * 100).toFixed(1)}%`;
      return {
        id: `tweak-apr-${agreement.id}`,
        title: `Move ${agreement.provider} to 0% card`,
        description: `Cuts ${aprLabel} APR interest right away.`,
        details: `${agreement.provider} balance is ${formatGBP(agreement.balance)} at ${aprLabel} APR. Interest on that is about ${formatGBP(monthlySaving)} a month. A 0% transfer card pauses that interest.`,
        nextStep: 'Check a 0% balance-transfer card you qualify for, then move the balance across.',
        monthlySaving,
        category: 'credit_card' as const,
        isActive: true,
        sourceIds: [agreement.id],
      };
    })
    .filter((tweak) => tweak.monthlySaving >= 100);
}

function broadbandTweak(series: RecurringSeries[]): Tweak | null {
  const matches = series
    .map((item) => ({ item, benchmark: broadbandBenchmark(item.merchant) }))
    .filter((entry): entry is { item: RecurringSeries; benchmark: number } => entry.benchmark !== null && entry.item.latestAmount > entry.benchmark);
  if (matches.length === 0) return null;
  const best = matches.sort(
    (left, right) => right.item.latestAmount - right.benchmark - (left.item.latestAmount - left.benchmark),
  )[0];
  const saving = best.item.latestAmount - best.benchmark;
  const rose = best.item.priceDeltaMonthly
    ? ` It rose by ${formatGBP(best.item.priceDeltaMonthly)} from the earlier price.`
    : '';
  const roseShort = best.item.priceDeltaMonthly ? 'rose to' : 'is';
  return {
    id: `tweak-broadband-${best.item.merchantKey.replace(/\s+/g, '-')}`,
    title: 'Switch out-of-contract broadband',
    description: `${best.item.merchant} ${roseShort} ${formatGBP(best.item.latestAmount)}; fibre deals are ${formatGBP(best.benchmark)}.`,
    details: `${best.item.merchant} is ${formatGBP(best.item.latestAmount)} a month. Typical fibre deals are about ${formatGBP(best.benchmark)}, which is ${formatGBP(saving)} less.${rose}`,
    nextStep: 'Ask them to match a current fibre deal, or switch if you are out of contract.',
    monthlySaving: saving,
    category: 'broadband',
    isActive: true,
    sourceIds: best.item.transactionIds,
  };
}

export function generateTweaks(ledger: Ledger, series: RecurringSeries[], asOfISO: string): Tweak[] {
  const tweaks: Tweak[] = [];
  const subscriptions = subscriptionTweak(series, asOfISO);
  if (subscriptions) tweaks.push(subscriptions);
  tweaks.push(...cardTweaks(ledger));
  const broadband = broadbandTweak(series);
  if (broadband) tweaks.push(broadband);
  const previous = new Map(ledger.tweaks.map((tweak) => [tweak.id, tweak.isActive]));
  return tweaks.map((tweak) => ({
    ...tweak,
    isActive: previous.has(tweak.id) ? previous.get(tweak.id)! : true,
  }));
}
