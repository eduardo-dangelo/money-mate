import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Easing } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SlotMachineNumber } from '../components/SlotMachineNumber';
import { Reveal, RevealScrollView } from '../components/StaggerEnter';
import { Money } from '../components/ui';
import { useLedger } from '../data/LedgerContext';
import { formatMonthName } from '../domain/dates';
import { analysisWindow } from '../domain/engine/analysis';
import { buildAverages, type Granularity } from '../domain/engine/averages';
import { formatGBP } from '../domain/money';
import { fonts } from '../theme/fonts';
import { colors } from '../theme/tokens';

const SLOT_MS = 650;
const SLOT_STAGGER_MS = 25;
const SLOT_SETTLE_STEPS = 2;
const SLOT_EASE = Easing.bezier(0.02, 0.0, 0.01, 1);

function parseGranularity(value: string | string[] | undefined): Granularity {
  const raw = Array.isArray(value) ? value[0] : value;
  if (raw === 'day' || raw === 'week' || raw === 'month' || raw === 'year') return raw;
  return 'month';
}

function periodLabel(granularity: Granularity): string {
  if (granularity === 'day') return 'per day';
  if (granularity === 'week') return 'per week';
  if (granularity === 'year') return 'per year';
  return 'per month';
}

function periodUnit(granularity: Granularity): string {
  if (granularity === 'day') return '/d';
  if (granularity === 'week') return '/w';
  if (granularity === 'year') return '/y';
  return '/m';
}

export default function AveragesBreakdownScreen() {
  const insets = useSafeAreaInsets();
  const { ledger, asOfISO } = useLedger();
  const params = useLocalSearchParams<{ granularity?: string }>();
  const granularity = parseGranularity(params.granularity);
  const averages = useMemo(
    () => buildAverages(ledger, asOfISO, granularity, null),
    [asOfISO, granularity, ledger],
  );
  const window = useMemo(() => analysisWindow(ledger, asOfISO, 6), [asOfISO, ledger]);
  const windowLabel =
    window.months.length > 0
      ? `${formatMonthName(window.months[window.months.length - 1]!)} – ${formatMonthName(window.months[0]!)}`
      : 'No months on file yet';
  const [slotPlayId, setSlotPlayId] = useState(0);

  useEffect(() => {
    setSlotPlayId(1);
  }, []);

  const leftoverPrefix =
    averages.leftoverPence > 0 ? '+' : averages.leftoverPence < 0 ? '−' : '';
  const leftoverText = `${leftoverPrefix}${formatGBP(Math.abs(averages.leftoverPence))}`;
  const unit = periodUnit(granularity);
  const maxCategoryAmount = Math.max(...averages.categories.map((category) => category.amountPence), 1);

  return (
    <RevealScrollView contentContainerStyle={[styles.content, { paddingTop: insets.top + 8, paddingBottom: 48 }]}>
      <Pressable onPress={() => router.back()} style={styles.back}>
        <Ionicons color={colors.lavender} name="chevron-back" size={22} />
        <Text style={styles.backText}>Snapshot</Text>
      </Pressable>

      <Text style={styles.title}>Averages breakdown</Text>
      <Text style={styles.subtitle}>
        A plain-English walkthrough of your average in, average out, and average left over — plus every spending category.
      </Text>

      <Reveal style={styles.hero}>
        <Text style={styles.heroOutOf}>Averages {periodLabel(granularity)}</Text>
        <View style={styles.heroFigures}>
          <View style={styles.heroFigure}>
            <Text style={styles.heroLabel}>Average in</Text>
            <SlotMachineNumber
              color={colors.mint}
              durationMs={SLOT_MS}
              easing={SLOT_EASE}
              fontFamily={fonts.hero}
              fontSize={32}
              playId={slotPlayId}
              settleSteps={SLOT_SETTLE_STEPS}
              spins={0}
              staggerMs={SLOT_STAGGER_MS}
              suffix={unit}
              suffixMuted
              text={formatGBP(averages.incomePence)}
            />
          </View>
          <View style={styles.heroFigure}>
            <Text style={styles.heroLabel}>Average out</Text>
            <SlotMachineNumber
              color={colors.coral}
              durationMs={SLOT_MS}
              easing={SLOT_EASE}
              fontFamily={fonts.hero}
              fontSize={32}
              playId={slotPlayId}
              settleSteps={SLOT_SETTLE_STEPS}
              spins={0}
              staggerMs={SLOT_STAGGER_MS}
              suffix={unit}
              suffixMuted
              text={formatGBP(averages.spendingPence)}
            />
          </View>
          <View style={styles.heroFigure}>
            <Text style={styles.heroLabel}>Average left over</Text>
            <SlotMachineNumber
              color={colors.sky}
              durationMs={SLOT_MS}
              easing={SLOT_EASE}
              fontFamily={fonts.hero}
              fontSize={28}
              playId={slotPlayId}
              settleSteps={SLOT_SETTLE_STEPS}
              spins={0}
              staggerMs={SLOT_STAGGER_MS}
              suffix={unit}
              suffixMuted
              text={leftoverText}
            />
          </View>
        </View>
        <Text style={styles.heroSentence}>
          From {averages.monthCount} complete months ({windowLabel}) · {averages.dayCount} days
          {averages.soFar ? ' so far' : ''}.
        </Text>
      </Reveal>

      <Text style={styles.section}>How averages are worked out</Text>
      <Text style={styles.body}>
        We look at the last {averages.monthCount} complete months on file ({windowLabel}). Income is tagged income; out excludes own
        transfers, savings and investment moves, and card repayments. Leftover is average in minus average out. Figures are scaled to the{' '}
        {periodLabel(granularity)} view.
      </Text>
      <Text style={styles.formula}>Average left over = average in − average out</Text>

      <Text style={styles.section}>Numbers we used</Text>
      <View style={styles.statRow}>
        <Text style={styles.statLabel}>Average in</Text>
        <Money amount={averages.incomePence} color={colors.mint} size={15} />
      </View>
      <View style={styles.statRow}>
        <Text style={styles.statLabel}>Average out</Text>
        <Money amount={averages.spendingPence} color={colors.coral} size={15} />
      </View>
      <View style={styles.statRow}>
        <Text style={styles.statLabel}>Average left over</Text>
        <Text style={[styles.statValue, { color: averages.leftoverPence >= 0 ? colors.mint : colors.coral }]}>
          {leftoverPrefix}
          {formatGBP(Math.abs(averages.leftoverPence))}
        </Text>
      </View>
      <View style={styles.statRow}>
        <Text style={styles.statLabel}>Months in window</Text>
        <Text style={styles.statValue}>{averages.monthCount}</Text>
      </View>
      <View style={styles.statRow}>
        <Text style={styles.statLabel}>Days in window</Text>
        <Text style={styles.statValue}>{averages.dayCount}</Text>
      </View>

      <Text style={styles.section}>Spending by category</Text>
      <Text style={styles.body}>
        Every spending category averaged {periodLabel(granularity)}, with its share of average out. Bars are scaled against the largest
        category. Transfers and repayments stay excluded.
      </Text>
      {averages.categories.length === 0 ? (
        <Text style={styles.body}>No spending categories in this window yet.</Text>
      ) : (
        averages.categories.map((item) => {
          const barWidth = Math.round((item.amountPence / maxCategoryAmount) * 100);
          return (
            <View key={item.key} style={styles.categoryRow}>
              <View style={styles.categoryTop}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.statLabel}>{item.label}</Text>
                  <Text style={styles.accountType}>{Math.round(item.share * 100)}% of average out</Text>
                </View>
                <Money amount={item.amountPence} size={15} />
              </View>
              <View style={styles.track}>
                <View style={[styles.fill, { width: `${barWidth}%` }]} />
              </View>
            </View>
          );
        })
      )}
    </RevealScrollView>
  );
}

const styles = StyleSheet.create({
  content: { gap: 10, paddingHorizontal: 16 },
  back: { alignItems: 'center', flexDirection: 'row', gap: 2, marginBottom: 4 },
  backText: { color: colors.lavender, fontFamily: fonts.medium, fontSize: 16 },
  title: { color: colors.pearl, fontFamily: fonts.hero, fontSize: 28, letterSpacing: -0.8 },
  subtitle: { color: colors.muted, fontFamily: fonts.body, fontSize: 14, lineHeight: 20, marginTop: -4 },
  hero: {
    backgroundColor: colors.card,
    borderColor: colors.hairline,
    borderRadius: 18,
    borderWidth: 1,
    gap: 12,
    marginTop: 8,
    padding: 16,
  },
  heroOutOf: { color: colors.muted, fontFamily: fonts.medium, fontSize: 13 },
  heroFigures: { gap: 14 },
  heroFigure: { gap: 4 },
  heroLabel: { color: colors.muted, fontFamily: fonts.body, fontSize: 14 },
  heroSentence: { color: colors.muted, fontFamily: fonts.body, fontSize: 14, lineHeight: 21 },
  section: { color: colors.pearl, fontFamily: fonts.display, fontSize: 18, marginTop: 16 },
  body: { color: colors.muted, fontFamily: fonts.body, fontSize: 14, lineHeight: 21 },
  formula: {
    color: colors.lavender,
    fontFamily: fonts.medium,
    fontSize: 13,
    lineHeight: 19,
    marginBottom: 4,
  },
  statRow: {
    alignItems: 'center',
    borderTopColor: colors.hairline,
    borderTopWidth: 1,
    flexDirection: 'row',
    gap: 12,
    justifyContent: 'space-between',
    paddingVertical: 12,
  },
  statLabel: { color: colors.pearl, flex: 1, fontFamily: fonts.medium, fontSize: 14 },
  statValue: { color: colors.pearl, fontFamily: fonts.semibold, fontSize: 15, fontVariant: ['tabular-nums'] },
  accountType: { color: colors.muted, fontFamily: fonts.body, fontSize: 12, marginTop: 2 },
  categoryRow: {
    borderTopColor: colors.hairline,
    borderTopWidth: 1,
    gap: 8,
    paddingVertical: 12,
  },
  categoryTop: { alignItems: 'center', flexDirection: 'row', gap: 12 },
  track: { backgroundColor: colors.track, borderRadius: 99, height: 6, overflow: 'hidden' },
  fill: { backgroundColor: colors.violet, borderRadius: 99, height: 6 },
});
