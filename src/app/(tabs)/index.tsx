import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Reanimated, {
  Easing,
  FadeInDown,
  runOnJS,
  useAnimatedProps,
  useAnimatedReaction,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, ClipPath, Defs, LinearGradient, Line, Mask, Path, Rect, Stop, Text as SvgText } from 'react-native-svg';
import { UploadEmpty } from '../../components/UploadEmpty';
import { AccountSourcesChips } from '../../components/AccountSources';
import { SavingsPlanSection } from '../../components/SavingsPlanSection';
import { SlotMachineNumber } from '../../components/SlotMachineNumber';
import { RevealScrollView, StaggerEnter } from '../../components/StaggerEnter';
import { iconForSpendLabel } from '../../components/spendIcons';
import { AppMark, Card, IconBubble, Money, Sheet } from '../../components/ui';
import { useLedger } from '../../data/LedgerContext';
import { addMonths, formatMonthShort, monthKey } from '../../domain/dates';
import { buildAverages, topMerchantsForPeriod, type Granularity } from '../../domain/engine/averages';
import { buildBalanceSeries } from '../../domain/engine/balanceSeries';
import { buildFuMoney } from '../../domain/engine/fuMoney';
import { buildHealth, type HealthBand } from '../../domain/engine/health';
import { listMonths } from '../../domain/engine/snapshot';
import { buildTotalsForPeriod } from '../../domain/engine/totalsPeriod';
import { formatGBP } from '../../domain/money';
import type { DocumentType, Ledger } from '../../domain/types';
import { fonts } from '../../theme/fonts';
import { colors } from '../../theme/tokens';

const AnimatedPath = Reanimated.createAnimatedComponent(Path);
const AnimatedCircle = Reanimated.createAnimatedComponent(Circle);
const AnimatedRect = Reanimated.createAnimatedComponent(Rect);

function bandLabel(band: HealthBand | null): string {
  if (band === 'thriving') return 'Thriving';
  if (band === 'steady') return 'Steady';
  if (band === 'tight') return 'Tight';
  if (band === 'needs_care') return 'Needs care';
  return '';
}

function bandColor(band: HealthBand | null): string {
  if (band === 'thriving') return colors.mint;
  if (band === 'steady') return colors.lavender;
  return colors.amber;
}

/** Flip to false to show the Account balance sparkline without a Card wrapper. */
const SPARKLINE_IN_CARD = true;

/** Subtle cascade for Where your money goes spender rows (mirrors StaggerEnter). */
const WHERE_SPENDER_ENTER_MS = 400;
const WHERE_SPENDER_STAGGER_MS = 80;
const WHERE_SPENDER_RISE_Y = 12;

/** Liquid grow-in: 0.4 → soft overshoot ~1.05 → settle at 1. */
function scrubPopoverEntering() {
  'worklet';
  return {
    initialValues: {
      opacity: 0.35,
      transform: [{ scale: 0.4 }],
    },
    animations: {
      opacity: withTiming(1, { duration: 160 }),
      transform: [
        {
          scale: withSequence(
            withSpring(1.05, { damping: 14, stiffness: 320, mass: 0.5 }),
            withSpring(1, { damping: 16, stiffness: 260, mass: 0.45 }),
          ),
        },
      ],
    },
  };
}

/** Quick scale-down on release. */
function scrubPopoverExiting() {
  'worklet';
  return {
    initialValues: {
      opacity: 1,
      transform: [{ scale: 1 }],
    },
    animations: {
      opacity: withTiming(0, { duration: 140, easing: Easing.out(Easing.cubic) }),
      transform: [
        {
          scale: withTiming(0.42, { duration: 160, easing: Easing.in(Easing.cubic) }),
        },
      ],
    },
  };
}

type SparklineRange = 'all' | '5y' | '1y' | 'ytd';

function monthsBetween(fromMonth: string, toMonth: string): number {
  const [fromYear, fromMo] = fromMonth.split('-').map(Number);
  const [toYear, toMo] = toMonth.split('-').map(Number);
  return (toYear! - fromYear!) * 12 + (toMo! - fromMo!);
}

function sparklineBounds(
  range: SparklineRange,
  asOfISO: string,
  earliestMonth: string | null,
): { fromMonth: string; toMonth: string } | null {
  const asOfMonth = monthKey(asOfISO);
  if (!earliestMonth) return null;
  if (range === 'all') return { fromMonth: earliestMonth, toMonth: asOfMonth };
  if (range === 'ytd') {
    // Calendar year through as-of; series builder clips to real months only.
    return { fromMonth: `${asOfMonth.slice(0, 4)}-01`, toMonth: asOfMonth };
  }
  if (range === '1y') {
    return { fromMonth: addMonths(asOfISO, -12).slice(0, 7), toMonth: asOfMonth };
  }
  return { fromMonth: addMonths(`${asOfMonth}-01`, -59).slice(0, 7), toMonth: asOfMonth };
}

function historySpansFiveYears(earliestMonth: string | null, latestMonth: string | null): boolean {
  if (!earliestMonth || !latestMonth) return false;
  return monthsBetween(earliestMonth, latestMonth) >= 60;
}

/** Trailing windows that start before the first real month are hidden. */
function sparkRangeIsAvailable(
  range: SparklineRange,
  asOfISO: string,
  earliestMonth: string | null,
  latestMonth: string | null,
  balanceMonths: string[],
): boolean {
  if (!earliestMonth || balanceMonths.length === 0) return false;
  const asOfMonth = monthKey(asOfISO);
  if (range === 'all') return true;
  if (range === 'ytd') return balanceMonths.some((month) => month.startsWith(asOfMonth.slice(0, 4)));
  if (range === '1y') {
    const fromMonth = addMonths(asOfISO, -12).slice(0, 7);
    return fromMonth >= earliestMonth;
  }
  if (range === '5y') {
    if (!historySpansFiveYears(earliestMonth, latestMonth)) return false;
    const fromMonth = addMonths(`${asOfMonth}-01`, -59).slice(0, 7);
    return fromMonth >= earliestMonth;
  }
  return false;
}

function sparkLabelIndexes(points: HomeBalancePoint[], slot: number): Set<number> {
  const indexes = new Set<number>();
  if (points.length === 0) return indexes;
  const minPx = 36;
  let lastMonth = '';
  let lastLabeledIndex = -Infinity;
  for (let index = 0; index < points.length; index += 1) {
    const month = points[index]!.period.slice(0, 7);
    if (month === lastMonth) continue;
    lastMonth = month;
    if ((index - lastLabeledIndex) * Math.max(slot, 1) >= minPx) {
      indexes.add(index);
      lastLabeledIndex = index;
    }
  }
  return indexes;
}

function FuFootSkeleton() {
  const pulse = useSharedValue(0.3);
  useEffect(() => {
    pulse.value = withRepeat(withTiming(1, { duration: 700, easing: Easing.inOut(Easing.quad) }), -1, true);
  }, [pulse]);
  const pulseStyle = useAnimatedStyle(() => ({ opacity: pulse.value }));

  return (
    <Reanimated.View style={pulseStyle}>
      <View style={[styles.skeletonLine, styles.fuFootSkeletonLine]} />
      <View style={[styles.skeletonLine, styles.fuFootSkeletonLineShort]} />
    </Reanimated.View>
  );
}

function FuLinkSkeleton({ width }: { width: number }) {
  const pulse = useSharedValue(0.3);
  useEffect(() => {
    pulse.value = withRepeat(withTiming(1, { duration: 700, easing: Easing.inOut(Easing.quad) }), -1, true);
  }, [pulse]);
  const pulseStyle = useAnimatedStyle(() => ({ opacity: pulse.value }));

  return <Reanimated.View style={[styles.skeletonAnalysis, pulseStyle, { width }]} />;
}

export default function SnapshotScreen() {
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();
  const { ledger, asOfISO } = useLedger();
  const name = ledger.profile.displayName || 'Sam';

  const [granularity, setGranularity] = useState<Granularity>('month');
  /** `null` = current year; `'all'` or a calendar year like `2026`. */
  const [totalsPeriod, setTotalsPeriod] = useState<'all' | string | null>(null);
  const [sparkRange, setSparkRange] = useState<SparklineRange>('ytd');
  const [balanceTip, setBalanceTip] = useState(false);
  const [healthTip, setHealthTip] = useState(false);
  const [fuTip, setFuTip] = useState(false);
  const [averagesTip, setAveragesTip] = useState(false);
  const [totalsTip, setTotalsTip] = useState(false);
  const [whereTip, setWhereTip] = useState(false);
  const healthCardRef = useRef<View>(null);
  const fuSectionRef = useRef<View>(null);
  const balanceChartRef = useRef<View>(null);
  const averagesCardRef = useRef<View>(null);
  const totalsCardRef = useRef<View>(null);
  const whereSectionRef = useRef<View>(null);
  const [savingsSlotPlayId, setSavingsSlotPlayId] = useState(0);
  const healthStartedRef = useRef(false);
  const healthVisibleRef = useRef(false);
  const accountsBlockRef = useRef<View>(null);
  const accountsVisibleRef = useRef(false);
  const [accountsPlayId, setAccountsPlayId] = useState(0);
  const fuStartedRef = useRef(false);
  const balanceDrawStartedRef = useRef(false);
  const averagesStartedRef = useRef(false);
  const totalsStartedRef = useRef(false);
  const fuVisibleRef = useRef(false);
  const averagesVisibleRef = useRef(false);
  const totalsVisibleRef = useRef(false);
  const whereVisibleRef = useRef(false);
  const [healthPlayId, setHealthPlayId] = useState(0);
  const [healthOffscreen, setHealthOffscreen] = useState(false);
  const [fuPlayId, setFuPlayId] = useState(0);
  const [balanceDrawPlayId, setBalanceDrawPlayId] = useState(0);
  const [fuFootReady, setFuFootReady] = useState(false);
  const [healthRecalculating, setHealthRecalculating] = useState(false);
  const [averagesSlotPlayId, setAveragesSlotPlayId] = useState(0);
  const [totalsSlotPlayId, setTotalsSlotPlayId] = useState(0);
  const [wherePlayId, setWherePlayId] = useState(0);
  const fuFootReveal = useSharedValue(0);

  useEffect(() => {
    if (fuPlayId <= 0) {
      setFuFootReady(false);
      fuFootReveal.value = 0;
    }
  }, [fuFootReveal, fuPlayId]);

  useEffect(() => {
    if (!fuFootReady) {
      fuFootReveal.value = 0;
      return;
    }
    fuFootReveal.value = withTiming(1, { duration: 400, easing: Easing.out(Easing.cubic) });
  }, [fuFootReady, fuFootReveal]);

  const fuFootRevealStyle = useAnimatedStyle(() => ({ opacity: fuFootReveal.value }));
  const fuFootSkeletonStyle = useAnimatedStyle(() => ({ opacity: 1 - fuFootReveal.value }));

  const visibleRatioInWindow = useCallback(
    (y: number, height: number) => {
      if (height <= 0) return 0;
      const visibleTop = Math.max(0, y);
      const visibleBottom = Math.min(windowHeight, y + height);
      return Math.max(0, visibleBottom - visibleTop) / height;
    },
    [windowHeight],
  );

  const updateHealthVisibility = useCallback(() => {
    balanceChartRef.current?.measureInWindow((_x, y, _width, height) => {
      const ratio = visibleRatioInWindow(y, height);
      if (ratio >= 0.8 && !balanceDrawStartedRef.current) {
        balanceDrawStartedRef.current = true;
        setBalanceDrawPlayId((current) => current + 1);
      } else if (ratio === 0 && balanceDrawStartedRef.current) {
        balanceDrawStartedRef.current = false;
      }
    });
    accountsBlockRef.current?.measureInWindow((_x, y, _width, height) => {
      const ratio = visibleRatioInWindow(y, height);
      if (ratio > 0 && !accountsVisibleRef.current) {
        accountsVisibleRef.current = true;
        setAccountsPlayId((current) => current + 1);
      } else if (ratio === 0 && accountsVisibleRef.current) {
        accountsVisibleRef.current = false;
      }
    });
    healthCardRef.current?.measureInWindow((_x, y, _width, height) => {
      const ratio = visibleRatioInWindow(y, height);
      if (ratio >= 0.8 && !healthVisibleRef.current) {
        healthVisibleRef.current = true;
        healthStartedRef.current = true;
        setHealthOffscreen(false);
        setHealthPlayId((current) => current + 1);
      } else if (ratio === 0 && healthVisibleRef.current) {
        healthVisibleRef.current = false;
        setHealthOffscreen(true);
      }
    });
    fuSectionRef.current?.measureInWindow((_x, y, _width, height) => {
      const ratio = visibleRatioInWindow(y, height);
      if (ratio >= 0.8 && !fuVisibleRef.current) {
        fuVisibleRef.current = true;
        fuStartedRef.current = true;
        setFuPlayId((current) => current + 1);
      } else if (ratio === 0 && fuVisibleRef.current) {
        fuVisibleRef.current = false;
      }
    });
    averagesCardRef.current?.measureInWindow((_x, y, _width, height) => {
      const ratio = visibleRatioInWindow(y, height);
      if (ratio >= 0.8 && !averagesVisibleRef.current) {
        averagesVisibleRef.current = true;
        averagesStartedRef.current = true;
        setAveragesSlotPlayId((current) => current + 1);
      } else if (ratio === 0 && averagesVisibleRef.current) {
        averagesVisibleRef.current = false;
      }
    });
    totalsCardRef.current?.measureInWindow((_x, y, _width, height) => {
      const ratio = visibleRatioInWindow(y, height);
      if (ratio >= 0.8 && !totalsVisibleRef.current) {
        totalsVisibleRef.current = true;
        totalsStartedRef.current = true;
        setTotalsSlotPlayId((current) => current + 1);
      } else if (ratio === 0 && totalsVisibleRef.current) {
        totalsVisibleRef.current = false;
      }
    });
    whereSectionRef.current?.measureInWindow((_x, y, _width, height) => {
      const ratio = visibleRatioInWindow(y, height);
      if (ratio >= 0.5 && !whereVisibleRef.current) {
        whereVisibleRef.current = true;
        setWherePlayId((current) => current + 1);
      } else if (ratio === 0 && whereVisibleRef.current) {
        whereVisibleRef.current = false;
      }
    });
  }, [visibleRatioInWindow]);

  const startSavingsEntrance = useCallback(() => setSavingsSlotPlayId((current) => current + 1), []);

  useEffect(() => {
    const frame = requestAnimationFrame(updateHealthVisibility);
    return () => cancelAnimationFrame(frame);
  }, [updateHealthVisibility]);

  /** Re-settle averages figures when Day/Week/Month/Year changes — only after the first scroll-in. */
  useEffect(() => {
    if (!averagesStartedRef.current) return;
    setAveragesSlotPlayId((current) => current + 1);
  }, [granularity]);

  const totalsLedgerMonths = useMemo(
    () => listMonths(ledger).filter((month) => month <= monthKey(asOfISO)),
    [asOfISO, ledger],
  );
  const totalsYears = useMemo(() => {
    const years = [...new Set(totalsLedgerMonths.map((month) => month.slice(0, 4)))];
    return years.sort((left, right) => right.localeCompare(left));
  }, [totalsLedgerMonths]);
  const currentTotalsYear =
    totalsYears.find((year) => year === asOfISO.slice(0, 4)) ?? totalsYears[0] ?? asOfISO.slice(0, 4);
  const otherTotalsYears = totalsYears.filter((year) => year !== currentTotalsYear);
  const activeTotalsPeriod =
    totalsPeriod === 'all'
      ? 'all'
      : totalsPeriod && totalsYears.includes(totalsPeriod)
        ? totalsPeriod
        : currentTotalsYear;

  /** Re-settle totals figures when period chips change — only after first scroll-in. */
  useEffect(() => {
    if (!totalsStartedRef.current) return;
    setTotalsSlotPlayId((current) => current + 1);
  }, [activeTotalsPeriod]);

  const health = useMemo(() => buildHealth(ledger, asOfISO), [asOfISO, ledger]);
  const fu = useMemo(() => buildFuMoney(ledger, asOfISO), [asOfISO, ledger]);
  const balanceMonths = useMemo(
    () => listMonths(ledger).filter((month) => month <= monthKey(asOfISO)),
    [asOfISO, ledger],
  );
  const earliestBalanceMonth = balanceMonths[balanceMonths.length - 1] ?? null;
  const latestBalanceMonth = balanceMonths[0] ?? null;
  const availableSparkRanges = (['all', '5y', '1y', 'ytd'] as SparklineRange[]).filter((id) =>
    sparkRangeIsAvailable(id, asOfISO, earliestBalanceMonth, latestBalanceMonth, balanceMonths),
  );
  const activeSparkRange: SparklineRange = availableSparkRanges.includes(sparkRange)
    ? sparkRange
    : (availableSparkRanges.find((id) => id === 'ytd') ?? availableSparkRanges[0] ?? 'all');

  const balanceStrip = useMemo(() => {
    const bounds = sparklineBounds(activeSparkRange, asOfISO, earliestBalanceMonth);
    if (!bounds) return [];
    return buildBalanceSeries(ledger, asOfISO, 'day', bounds).points.map((point) => ({
      period: point.period,
      totalPence: point.totalPence,
      projected: false,
    }));
  }, [activeSparkRange, asOfISO, earliestBalanceMonth, ledger]);
  const averages = useMemo(() => buildAverages(ledger, asOfISO, granularity, null), [asOfISO, granularity, ledger]);
  const totals = useMemo(
    () => buildTotalsForPeriod(ledger, asOfISO, activeTotalsPeriod),
    [activeTotalsPeriod, asOfISO, ledger],
  );
  const topSpenders = useMemo(
    () => topMerchantsForPeriod(ledger, totals.months, null, 3),
    [ledger, totals.months],
  );
  const accountSources = useMemo(() => buildAccountSources(ledger), [ledger]);

  if (ledger.documents.length === 0) {
    return (
      <RevealScrollView contentContainerStyle={[styles.content, { paddingTop: insets.top + 20, paddingBottom: 48 }]}>
        <UploadEmpty />
      </RevealScrollView>
    );
  }

  const score = health.score ?? 0;
  const sparkline =
    balanceStrip.length > 0 ? (
      <View ref={balanceChartRef} collapsable={false} onLayout={updateHealthVisibility}>
        <HomeBalanceTimeline
          asOfISO={asOfISO}
          availableRanges={availableSparkRanges}
          drawPlayId={balanceDrawPlayId}
          onInfo={() => setBalanceTip(true)}
          onRangeChange={setSparkRange}
          points={balanceStrip}
          range={activeSparkRange}
        />
      </View>
    ) : null;
  const accountsBlock = (
    <View ref={accountsBlockRef} collapsable={false} onLayout={updateHealthVisibility}>
      <AccountsSourcesBlock
        onOpenSources={() => router.push('/accounts')}
        playId={accountsPlayId}
        sources={accountSources}
      />
    </View>
  );

  return (
    <RevealScrollView
      contentContainerStyle={[styles.content, { paddingTop: insets.top + 12, paddingBottom: 48 }]}
      onScroll={updateHealthVisibility}
      scrollEventThrottle={64}
    >
      <View style={styles.header}>
        <View style={styles.brand}>
          <AppMark size={28} />
          <Text style={styles.brandText}>Money Mate</Text>
        </View>
      </View>
      <Text style={styles.title}>Hi {name}</Text>
      <Text style={styles.subtitle}>Your money at a glance.</Text>

      {SPARKLINE_IN_CARD ? null : sparkline}

      <StaggerEnter>
        {SPARKLINE_IN_CARD ? (
          <Card>
            {sparkline}
            {accountsBlock}
          </Card>
        ) : (
          <Card>{accountsBlock}</Card>
        )}

        <Card>
          {health.needsIncome ? (
            <>
              <SectionTitle
                icon="heart-outline"
                infoLabel="Account health tip"
                onInfo={() => setHealthTip(true)}
                title="Account health"
              />
              <Text style={styles.body}>{health.sentence}</Text>
            </>
          ) : (
            <>
              <View>
                <View ref={healthCardRef} collapsable={false} onLayout={updateHealthVisibility}>
                  <HealthGauge
                    offscreen={healthOffscreen}
                    actions={
                      <View style={styles.healthActions}>
                        <View style={styles.fuLinkSlot}>
                          <Reanimated.View pointerEvents="none" style={[styles.fuLinkSkeletonLayer, fuFootSkeletonStyle]}>
                            <FuLinkSkeleton width={168} />
                          </Reanimated.View>
                          <Reanimated.View pointerEvents={fuFootReady ? 'auto' : 'none'} style={fuFootRevealStyle}>
                            <Pressable onPress={() => router.push('/health-analysis')} style={styles.planLink}>
                              <Text style={styles.planLinkText}>See your full analysis →</Text>
                            </Pressable>
                          </Reanimated.View>
                        </View>
                        <Pressable
                          accessibilityRole="button"
                          disabled={healthRecalculating}
                          onPress={() => {
                            healthStartedRef.current = true;
                            setHealthRecalculating(true);
                            setHealthPlayId((current) => current + 1);
                          }}
                          style={styles.healthRecalc}
                        >
                          <Text style={styles.healthRecalcText}>Recalculate</Text>
                          {healthRecalculating ? (
                            <ActivityIndicator color={colors.muted} size="small" />
                          ) : (
                            <Ionicons color={colors.muted} name="refresh-outline" size={14} />
                          )}
                        </Pressable>
                      </View>
                    }
                    band={health.band}
                    onSettled={() => setHealthRecalculating(false)}
                    playId={healthPlayId}
                    recalculating={healthRecalculating}
                    score={score}
                    header={
                      <SectionTitle
                        icon="heart-outline"
                        infoLabel="Account health tip"
                        onInfo={() => setHealthTip(true)}
                        title="Account health"
                      />
                    }
                    footer={<Text style={styles.body}>{health.sentence}</Text>}
                  />
                </View>
                <View ref={fuSectionRef} collapsable={false} onLayout={updateHealthVisibility} style={styles.fuBlock}>
                  <SectionTitle
                    icon="shield-outline"
                    infoLabel="FU money tip"
                    onInfo={() => setFuTip(true)}
                    title="FU money"
                  />
                  <SlotMachineNumber
                    decimals={1}
                    durationMs={FU_SLOT_MS}
                    easing={AVERAGES_SLOT_EASE}
                    fontSize={28}
                    onSettled={() => setFuFootReady(true)}
                    playId={fuPlayId}
                    settleSteps={AVERAGES_SLOT_SETTLE_STEPS}
                    spins={0}
                    staggerMs={AVERAGES_SLOT_STAGGER_MS}
                    style={styles.fuHero}
                    suffix="months"
                    value={fu.runwayMonths}
                  />
                  <View>
                    <Reanimated.View pointerEvents="none" style={[styles.fuFootSkeletonLayer, fuFootSkeletonStyle]}>
                      <FuFootSkeleton />
                    </Reanimated.View>
                    <Reanimated.View pointerEvents={fuFootReady ? 'auto' : 'none'} style={fuFootRevealStyle}>
                      <Text style={styles.fuFoot}>
                        {formatGBP(fu.totalBalancesPence)} across all your accounts ÷{' '}
                        {formatGBP(fu.stressAdjustedMonthlySpendingPence)} stress-adjusted monthly spending
                      </Text>
                    </Reanimated.View>
                  </View>
                  <View style={styles.fuLinkSlot}>
                    <Reanimated.View pointerEvents="none" style={[styles.fuLinkSkeletonLayer, fuFootSkeletonStyle]}>
                      <FuLinkSkeleton width={176} />
                    </Reanimated.View>
                    <Reanimated.View pointerEvents={fuFootReady ? 'auto' : 'none'} style={fuFootRevealStyle}>
                      <Pressable onPress={() => router.push('/fu-breakdown')} style={styles.planLink}>
                        <Text style={styles.planLinkText}>See full breakdown →</Text>
                      </Pressable>
                    </Reanimated.View>
                  </View>
                </View>
              </View>
            </>
          )}
        </Card>

        <Card>
          <View ref={averagesCardRef} collapsable={false} onLayout={updateHealthVisibility}>
            <SectionTitle
              icon="stats-chart-outline"
              infoLabel="Averages tip"
              onInfo={() => setAveragesTip(true)}
              title="Averages"
            />
            <View style={styles.filters}>
              {(['day', 'week', 'month', 'year'] as const).map((option) => (
                <Pressable key={option} onPress={() => setGranularity(option)} style={[styles.chip, granularity === option && styles.chipOn]}>
                  <Text style={[styles.chipText, granularity === option && styles.chipTextOn]}>
                    {option === 'day' ? 'Day' : option === 'week' ? 'Week' : option === 'month' ? 'Month' : 'Year'}
                  </Text>
                </Pressable>
              ))}
            </View>
            <View style={styles.avgFigures}>
              <View style={styles.avgPair}>
                <PlainFigure
                  color={colors.mint}
                  delta={averages.incomeDelta}
                  label="Average in"
                  amount={averages.incomePence}
                  period={granularity}
                  slotPlayId={averagesSlotPlayId}
                />
                <PlainFigure
                  color={colors.coral}
                  delta={averages.spendingDelta}
                  label="Average out"
                  amount={averages.spendingPence}
                  period={granularity}
                  slotPlayId={averagesSlotPlayId}
                />
              </View>
            <PlainFigure
              color={colors.sky}
              delta={averages.leftoverDelta}
              label="Average left over"
              amount={averages.leftoverPence}
              period={granularity}
              signed
              size="secondary"
              slotPlayId={averagesSlotPlayId}
            />
            </View>
            <Pressable
              onPress={() => router.push({ pathname: '/averages-breakdown', params: { granularity } })}
              style={[styles.planLink, styles.averagesBreakdownLink]}
            >
              <Text style={styles.planLinkText}>See full breakdown →</Text>
            </Pressable>
          </View>
        </Card>

        <Card>
          <View ref={totalsCardRef} collapsable={false} onLayout={updateHealthVisibility}>
            <SectionTitle
              icon="calculator-outline"
              infoLabel="Totals tip"
              onInfo={() => setTotalsTip(true)}
              title="Totals"
            />
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipScroll}>
              <Pressable
                onPress={() => setTotalsPeriod(currentTotalsYear)}
                style={[styles.chip, activeTotalsPeriod === currentTotalsYear && styles.chipOn]}
              >
                <Text style={[styles.chipText, activeTotalsPeriod === currentTotalsYear && styles.chipTextOn]}>
                  {currentTotalsYear}
                </Text>
              </Pressable>
              <Pressable
                onPress={() => setTotalsPeriod('all')}
                style={[styles.chip, activeTotalsPeriod === 'all' && styles.chipOn]}
              >
                <Text style={[styles.chipText, activeTotalsPeriod === 'all' && styles.chipTextOn]}>All time</Text>
              </Pressable>
              {otherTotalsYears.map((year) => (
                <Pressable
                  key={year}
                  onPress={() => setTotalsPeriod(year)}
                  style={[styles.chip, activeTotalsPeriod === year && styles.chipOn]}
                >
                  <Text style={[styles.chipText, activeTotalsPeriod === year && styles.chipTextOn]}>{year}</Text>
                </Pressable>
              ))}
            </ScrollView>
            <View style={styles.avgFigures}>
              <View style={styles.avgPair}>
                <PlainFigure
                  color={colors.mint}
                  label="Total in"
                  amount={totals.incomePence}
                  slotPlayId={totalsSlotPlayId}
                />
                <PlainFigure
                  color={colors.coral}
                  label="Total out"
                  amount={totals.spendingPence}
                  slotPlayId={totalsSlotPlayId}
                />
              </View>
              <PlainFigure
                color={colors.sky}
                label="Leftover"
                amount={totals.leftoverPence}
                signed
                size="secondary"
                slotPlayId={totalsSlotPlayId}
              />
            </View>
            <Pressable
              onPress={() => router.push({ pathname: '/totals-breakdown', params: { period: activeTotalsPeriod } })}
              style={[styles.planLink, styles.totalsBreakdownLink]}
            >
              <Text style={styles.planLinkText}>See full breakdown →</Text>
            </Pressable>
          </View>

          <View ref={whereSectionRef} collapsable={false} onLayout={updateHealthVisibility} style={styles.fuBlock}>
            <SectionTitle
              icon="pie-chart-outline"
              infoLabel="Where money goes tip"
              onInfo={() => setWhereTip(true)}
              title="Where your money goes"
            />
            {topSpenders.map((item, index) => (
              <Reanimated.View
                key={`${wherePlayId}-${activeTotalsPeriod}-${item.key}`}
                entering={FadeInDown.duration(WHERE_SPENDER_ENTER_MS)
                  .delay(index * WHERE_SPENDER_STAGGER_MS)
                  .withInitialValues({ opacity: 0, translateY: WHERE_SPENDER_RISE_Y })}
              >
                <Pressable
                  onPress={() => router.push(`/merchant/${encodeURIComponent(item.key)}`)}
                  style={[styles.whereSpenderRow, index > 0 && styles.whereSpenderRowDivider]}
                >
                  <IconBubble name={iconForSpendLabel(item.label)} />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.catLabel}>{item.label}</Text>
                    <Text style={styles.catShare}>
                      {item.visits} visits · {Math.round(item.share * 100)}%
                    </Text>
                  </View>
                  <Money amount={item.amount} size={15} />
                </Pressable>
              </Reanimated.View>
            ))}
            <Pressable
              onPress={() =>
                router.push({ pathname: '/where-breakdown', params: { period: activeTotalsPeriod } })
              }
              style={[styles.planLink, styles.whereFullListLink]}
            >
              <Text style={styles.planLinkText}>See full list →</Text>
            </Pressable>
          </View>
        </Card>
      </StaggerEnter>

      <SavingsPlanSection
        currentBalancePence={fu.totalBalancesPence}
        entrancePlayId={savingsSlotPlayId}
        onCalculatorReveal={startSavingsEntrance}
      />

      <Sheet onClose={() => setBalanceTip(false)} visible={balanceTip}>
        <Text style={styles.cardTitle}>Account balance over time</Text>
        <Text style={styles.tipBody}>
          Your total balance across bank accounts and investments, shown as a line over time — like a stock chart for your money.
        </Text>
        <Text style={styles.tipKicker}>Range</Text>
        <Text style={styles.tipBody}>
          All time is every month on file. The year chip covers that calendar year through today, using only real months — never a flat lead-in.
          1Y and 5Y only appear when your history reaches back that far.
        </Text>
        <Text style={styles.tipKicker}>How to read it</Text>
        <Text style={styles.tipBody}>
          Drag across the line to read any month’s balance — the crosshair and figure follow your finger. The solid line is history; the dashed
          stretch is a short look-ahead from your usual monthly change. Release to return to today’s combined total.
        </Text>
      </Sheet>

      <Sheet onClose={() => setHealthTip(false)} visible={healthTip}>
        <Text style={styles.cardTitle}>How account health is worked out</Text>
        <Text style={styles.body}>
          Based on how much you keep each month, how many months end in the black, how much of your income goes on essentials and agreements,
          and how long your FU money would last.
        </Text>
      </Sheet>

      <Sheet onClose={() => setFuTip(false)} visible={fuTip}>
        <Text style={styles.cardTitle}>How FU money is worked out</Text>
        <Text style={styles.body}>
          FU money is your walk-away cushion — how many months your saved balances would cover if income stopped. The more months it covers, the
          more freedom you have to leave a job or say no without panicking about bills.
        </Text>
        <Text style={styles.tipKicker}>The sum</Text>
        <Text style={styles.body}>
          While money is still coming in, we use your normal average spend. Once income stops and the balance is draining, we assume you’d
          naturally spend about 10% less, then divide your bank and investment balances by that stress-adjusted rate.
        </Text>
        <Text style={styles.tipKicker}>What counts</Text>
        <Text style={styles.body}>
          Own-account transfers, moves into savings or investments, and credit-card repayments are left out of spending so the runway isn’t
          skewed. Card purchases still count in the month you spent them. Credit balances don’t add to the cushion.
        </Text>
      </Sheet>

      <Sheet onClose={() => setAveragesTip(false)} visible={averagesTip}>
        <Text style={styles.cardTitle}>How averages are worked out</Text>
        <Text style={styles.tipBody}>
          Overall typical in, out, and left over across all your accounts — so one odd week doesn’t dominate. Whole pounds only.
        </Text>
        <Text style={styles.tipKicker}>Window</Text>
        <Text style={styles.tipBody}>
          Last 6 complete months, or fewer if that’s all you have. Partials excluded. Now: {averages.monthCount} months · {averages.dayCount}{' '}
          days{averages.soFar ? ' so far' : ''}.
        </Text>
        <Text style={styles.tipKicker}>Day · Week · Month · Year</Text>
        <Text style={styles.tipBody}>
          Month = total ÷ months. Day = total ÷ days. Week = day × 7. Year = month × 12.
        </Text>
        <Text style={styles.tipKicker}>What counts</Text>
        <Text style={styles.tipBody}>
          Income as tagged. Out = spending minus own transfers, savings/investment moves, and card repayments. Left = in − out. Arrows compare
          with the previous equal window when history allows.
        </Text>
      </Sheet>

      <Sheet onClose={() => setTotalsTip(false)} visible={totalsTip}>
        <Text style={styles.cardTitle}>How totals are worked out</Text>
        <Text style={styles.tipBody}>
          Sums for the period you pick — total in, total out, and leftover — not averages. Whole pounds only.
        </Text>
        <Text style={styles.tipKicker}>Period</Text>
        <Text style={styles.tipBody}>
          All time covers every month on file. Each year chip sums that calendar year. Years come from the data you’ve added. Now:{' '}
          {activeTotalsPeriod === 'all' ? 'All time' : activeTotalsPeriod} · {totals.monthCount} months · {totals.positiveMonths} left
          something over.
        </Text>
        <Text style={styles.tipKicker}>What counts</Text>
        <Text style={styles.tipBody}>
          Same rules as averages: income as tagged; out excludes own transfers, savings/investment moves, and card repayments. Leftover = in −
          out.
        </Text>
        <Text style={styles.tipKicker}>Accounts</Text>
        <Text style={styles.tipBody}>
          All accounts by default. Turn on account chips to sum only those accounts — you can pick more than one.
        </Text>
      </Sheet>

      <Sheet onClose={() => setWhereTip(false)} visible={whereTip}>
        <Text style={styles.cardTitle}>Where your money goes</Text>
        <Text style={styles.tipBody}>
          A breakdown of what you spent in the period — total spent, share by category, and the places you spent most.
        </Text>
        <Text style={styles.tipKicker}>Period</Text>
        <Text style={styles.tipBody}>
          Uses the same Totals chips above — current year, All time, or an older year. Now:{' '}
          {activeTotalsPeriod === 'all' ? 'All time' : activeTotalsPeriod} · {formatGBP(totals.spendingPence)} spent.
        </Text>
        <Text style={styles.tipKicker}>Top spenders</Text>
        <Text style={styles.tipBody}>
          The three places you spent most in that period, ranked by amount. Tap one for its transactions, or See full list for every merchant.
          Own transfers, savings/investment moves, and card repayments don’t count.
        </Text>
      </Sheet>
    </RevealScrollView>
  );
}

type AccountSourceKind = 'bank' | 'file' | 'manual';

type AccountSourceItem = {
  id: string;
  kind: AccountSourceKind;
  title: string;
  subtitle: string;
  documentId?: string;
};

function documentTypeLabel(type: DocumentType): string {
  if (type === 'bank_statement') return 'Bank statement';
  if (type === 'credit_card') return 'Credit card';
  if (type === 'car_finance') return 'Car finance';
  if (type === 'mortgage') return 'Mortgage';
  return 'File';
}

function buildAccountSources(ledger: Ledger): AccountSourceItem[] {
  const banks: AccountSourceItem[] =
    ledger.connections.length > 0
      ? ledger.connections.map((connection) => ({
          id: connection.id,
          kind: 'bank',
          title: connection.provider,
          subtitle: connection.status === 'connected' ? 'Connected' : 'Bank connection',
        }))
      : [...new Set(ledger.accounts.filter((account) => account.type === 'current' || account.type === 'savings').map((account) => account.provider))].map(
          (provider) => ({
            id: `provider-${provider}`,
            kind: 'bank' as const,
            title: provider,
            subtitle: 'Account',
          }),
        );

  const files: AccountSourceItem[] = ledger.documents
    .filter((document) => document.parserSource !== 'manual')
    .map((document) => ({
      id: document.id,
      kind: 'file' as const,
      title: document.filename,
      subtitle: documentTypeLabel(document.documentType),
      documentId: document.id,
    }));

  const manuals: AccountSourceItem[] = ledger.documents
    .filter((document) => document.parserSource === 'manual')
    .map((document) => ({
      id: document.id,
      kind: 'manual' as const,
      title: document.filename,
      subtitle: 'Manual input',
      documentId: document.id,
    }));

  return [...banks, ...files, ...manuals];
}

function AccountsSourcesBlock({
  onOpenSources,
  playId,
  sources,
}: {
  onOpenSources: () => void;
  playId: number;
  sources: AccountSourceItem[];
}) {
  const preview = sources.slice(0, 6);
  return (
    <View style={styles.accountsBlock}>
      <Text style={styles.accountsTitle}>Accounts & sources</Text>
      {preview.length > 0 ? (
        <AccountSourcesChips onPress={onOpenSources} playId={playId} sources={preview} />
      ) : (
        <Text style={styles.fuFoot}>No banks, files, or manual inputs yet.</Text>
      )}
      <Pressable onPress={onOpenSources} style={styles.planLink}>
        <Text style={styles.planLinkText}>See all →</Text>
      </Pressable>
    </View>
  );
}

type HomeBalancePoint = {
  period: string;
  totalPence: number;
  projected: boolean;
};

function nearestSeriesIndex(xs: number[], x: number): number {
  let best = 0;
  let bestDist = Math.abs(xs[0]! - x);
  for (let i = 1; i < xs.length; i++) {
    const dist = Math.abs(xs[i]! - x);
    if (dist < bestDist) {
      best = i;
      bestDist = dist;
    }
  }
  return best;
}

function HomeBalanceTimeline({
  asOfISO,
  availableRanges,
  drawPlayId,
  onInfo,
  onRangeChange,
  points,
  range,
}: {
  asOfISO: string;
  availableRanges: SparklineRange[];
  drawPlayId: number;
  onInfo: () => void;
  onRangeChange: (range: SparklineRange) => void;
  points: HomeBalancePoint[];
  range: SparklineRange;
}) {
  const yearLabel = monthKey(asOfISO).slice(0, 4);
  const sparkRanges = availableRanges.map((id) => ({
    id,
    label: id === 'all' ? 'All time' : id === '5y' ? '5Y' : id === '1y' ? '1Y' : yearLabel,
  }));
  const [viewport, setViewport] = useState(0);
  const [scrubIndex, setScrubIndex] = useState<number | null>(null);
  const [scrubTouch, setScrubTouch] = useState<{ x: number; y: number } | null>(null);
  const scrubIndexRef = useRef<number | null>(null);
  const height = 184;
  const pad = { top: 22, bottom: 24, left: 10, right: 16 };
  const historyCount = points.filter((point) => !point.projected).length;
  const spanSlots = Math.max(points.length - 1, 1);
  const labelAllowance = 28;
  const chartWidth = Math.max(viewport, 1);
  const slot =
    viewport > 0 ? Math.max(viewport - pad.left - labelAllowance, 1) / spanSlots : 8;
  const labeledIndexes = sparkLabelIndexes(points, slot);
  const rangeKey = `${range}:${points[0]?.period ?? ''}:${points[points.length - 1]?.period ?? ''}`;
  const values = points.map((point) => point.totalPence);
  const dataMax = Math.max(...values);
  const dataMin = Math.min(...values);
  const rawSpan = Math.max(dataMax - dataMin, 1);
  const padY = rawSpan * 0.06;
  const max = dataMax + padY;
  const min = dataMin - padY;
  const span = Math.max(max - min, 1);
  const innerH = height - pad.top - pad.bottom;
  const xAt = (index: number) => pad.left + index * slot;
  const yAt = (pence: number) => pad.top + innerH - ((pence - min) / span) * innerH;
  const pts = points.map((point, index) => ({ x: xAt(index), y: yAt(point.totalPence) }));
  const historyPts = pts.slice(0, historyCount);
  const bridgeIndex = historyCount > 0 ? historyCount - 1 : -1;
  const projectedPts = bridgeIndex >= 0 ? pts.slice(bridgeIndex) : [];
  const ptsRef = useRef(pts);
  ptsRef.current = pts;
  const chartBottom = height - pad.bottom;
  const activeIndex = scrubIndex ?? Math.max(historyCount - 1, 0);
  const activePt = pts[activeIndex];
  const activePoint = points[activeIndex];
  const activeLabelY = activePt ? activePt.y - 10 : 0;
  const scrubbing = scrubIndex !== null;
  const visibleHistoryPts =
    scrubIndex !== null ? historyPts.slice(0, scrubIndex + 1) : historyPts;
  const historyPathLength = useMemo(() => {
    if (viewport <= 0 || historyCount < 2) return 0;
    let length = 0;
    for (let index = 1; index < historyCount; index += 1) {
      const prev = pts[index - 1]!;
      const next = pts[index]!;
      length += Math.hypot(next.x - prev.x, next.y - prev.y);
    }
    // Tiny overshoot — keep visual end close to progress≈1 so handoff isn’t waiting on a fake crawl.
    return length * 1.02;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- intentional geometry keys
  }, [historyCount, max, min, rangeKey, slot, viewport]);

  const projectionPathLength = useMemo(() => {
    if (viewport <= 0 || projectedPts.length < 2) return 0;
    let length = 0;
    for (let index = 1; index < projectedPts.length; index += 1) {
      const prev = projectedPts[index - 1]!;
      const next = projectedPts[index]!;
      length += Math.hypot(next.x - prev.x, next.y - prev.y);
    }
    return length * 1.02;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- intentional geometry keys
  }, [bridgeIndex, max, min, rangeKey, slot, viewport, projectedPts.length]);

  const historyProgress = useSharedValue(0);
  const projectionProgress = useSharedValue(0);
  const chromeOpacity = useSharedValue(0);
  const historyFirstXSV = useSharedValue(0);
  const historyLastXSV = useSharedValue(0);
  const [drawReady, setDrawReady] = useState(false);
  const [balanceSlotPlayId, setBalanceSlotPlayId] = useState(0);
  const [scrubSlotPlayId, setScrubSlotPlayId] = useState(0);
  const [scrubSlotText, setScrubSlotText] = useState('');
  /** After the one open roll finishes, show a static readout for the rest of the drag. */
  const [scrubSlotLive, setScrubSlotLive] = useState(false);
  const pointsRef = useRef(points);
  pointsRef.current = points;
  /** Enter timeline (another ~25% compress; same proportions / easing). */
  const HISTORY_DRAW_MS = 1139;
  const PROJECTION_DRAW_MS = 475;
  const CHROME_FADE_MS = 228;
  const BALANCE_SLOT_MS = 362;
  const BALANCE_SLOT_STAGGER_MS = 10;
  const BALANCE_SLOT_SETTLE_STEPS = 2;
  const BALANCE_SLOT_EASE = Easing.bezier(0.02, 0.0, 0.01, 1);
  /**
   * Scrub popover settle — same ease/stagger/steps as the pin; duration stretched
   * so the larger popover digits read clearly while rolling (noticeably slower than pin).
   */
  const SCRUB_SLOT_MS = 1600;
  const SCRUB_SLOT_STAGGER_MS = BALANCE_SLOT_STAGGER_MS;
  const SCRUB_SLOT_SETTLE_STEPS = BALANCE_SLOT_SETTLE_STEPS;
  const SCRUB_SLOT_EASE = BALANCE_SLOT_EASE;
  /** Projection still starts this far before the history draw end. */
  const PROJECTION_LEAD_MS = 104;
  /** Number fade + settle start this far before the history draw end (t≈0.948s). */
  const NUMBER_LEAD_MS = 191;
  const LINE_EASE = Easing.bezier(0.04, 0.0, 0.02, 1);

  useEffect(() => {
    const first = historyPts[0]?.x ?? 0;
    const last = historyPts[historyCount - 1]?.x ?? first;
    historyFirstXSV.value = first;
    historyLastXSV.value = last;
  }, [historyCount, historyFirstXSV, historyLastXSV, historyPts, rangeKey, slot, viewport]);

  useEffect(() => {
    if (drawPlayId <= 0 || historyPathLength <= 0) {
      historyProgress.value = 0;
      projectionProgress.value = 0;
      chromeOpacity.value = 0;
      setDrawReady(false);
      setBalanceSlotPlayId(0);
      return;
    }
    setDrawReady(false);
    setBalanceSlotPlayId(0);
    historyProgress.value = 0;
    projectionProgress.value = 0;
    chromeOpacity.value = 0;

    const markReady = () => setDrawReady(true);
    const startBalanceSlot = () => setBalanceSlotPlayId((current) => current + 1);
    const hasProjection = projectionPathLength > 0;
    const projectionAt = Math.max(0, HISTORY_DRAW_MS - PROJECTION_LEAD_MS);
    const numberAt = Math.max(0, HISTORY_DRAW_MS - NUMBER_LEAD_MS);

    historyProgress.value = withTiming(1, { duration: HISTORY_DRAW_MS, easing: LINE_EASE }, (finished) => {
      if (finished && !hasProjection) runOnJS(markReady)();
    });

    chromeOpacity.value = withDelay(
      numberAt,
      withTiming(1, { duration: CHROME_FADE_MS, easing: Easing.bezier(0.16, 0.0, 0.0, 1) }),
    );
    const numberTimer = setTimeout(startBalanceSlot, numberAt);
    if (hasProjection) {
      projectionProgress.value = withDelay(
        projectionAt,
        withTiming(1, { duration: PROJECTION_DRAW_MS, easing: Easing.bezier(0.04, 0.0, 0.02, 1) }, (finished) => {
          if (finished) runOnJS(markReady)();
        }),
      );
    }

    return () => clearTimeout(numberTimer);
  }, [chromeOpacity, drawPlayId, historyPathLength, historyProgress, projectionPathLength, projectionProgress, rangeKey]);

  const historyLineProps = useAnimatedProps(() => ({
    strokeDashoffset: historyPathLength * (1 - historyProgress.value),
  }));
  const projectionMaskProps = useAnimatedProps(() => ({
    strokeDashoffset: projectionPathLength * (1 - projectionProgress.value),
  }));
  /** Fill tracks the same historyProgress clock as the line (1.139s / 0.04,0,0.02,1). */
  const areaClipProps = useAnimatedProps(() => {
    const first = historyFirstXSV.value;
    const last = historyLastXSV.value;
    const tipX = first + (last - first) * historyProgress.value;
    return { width: Math.max(tipX + 2, 0) };
  });
  const chromeRevealProps = useAnimatedProps(() => ({
    opacity: chromeOpacity.value,
  }));
  const chromeRevealStyle = useAnimatedStyle(() => ({
    opacity: chromeOpacity.value,
  }));

  const applyScrub = useCallback(
    (x: number, y: number) => {
      const series = ptsRef.current;
      if (series.length === 0) return;
      historyProgress.set(1);
      const next = nearestSeriesIndex(
        series.map((point) => point.x),
        x,
      );
      setScrubTouch({ x, y });
      if (scrubIndexRef.current === next) return;
      scrubIndexRef.current = next;
      setScrubIndex(next);
      const point = pointsRef.current[next];
      if (point) setScrubSlotText(formatGBP(point.totalPence));
    },
    [historyProgress],
  );

  const clearScrub = useCallback(() => {
    const releasedIndex = scrubIndexRef.current;
    scrubIndexRef.current = null;
    if (releasedIndex !== null && historyPathLength > 0) {
      const series = ptsRef.current;
      const clamped = Math.min(releasedIndex, series.length - 1);
      if (clamped < series.length - 1) {
        let partial = 0;
        for (let index = 1; index <= clamped; index += 1) {
          const prev = series[index - 1]!;
          const next = series[index]!;
          partial += Math.hypot(next.x - prev.x, next.y - prev.y);
        }
        historyProgress.set(Math.max(0, Math.min(partial / historyPathLength, 1)));
        historyProgress.set(
          withTiming(1, {
            duration: 350,
            easing: Easing.out(Easing.cubic),
          }),
        );
      }
    }
    setScrubIndex(null);
    setScrubTouch(null);
    setScrubSlotPlayId(0);
    setScrubSlotText('');
    setScrubSlotLive(false);
  }, [historyPathLength, historyProgress]);

  const scrubGesture = useMemo(
    () =>
      Gesture.Pan()
        .activeOffsetX([-6, 6])
        .failOffsetY([-8, 8])
        .runOnJS(true)
        .onBegin((event) => applyScrub(event.x, event.y))
        .onUpdate((event) => applyScrub(event.x, event.y))
        .onFinalize(() => clearScrub()),
    [applyScrub, clearScrub],
  );

  /**
   * One open settle per drag session: fire playId 1 immediately on open (SlotMachineNumber
   * mounts with playId 1 and rolls), then flip to a static live readout so later snaps
   * cannot remount digits and re-trigger the roll.
   */
  useEffect(() => {
    if (!scrubbing) {
      setScrubSlotPlayId(0);
      setScrubSlotLive(false);
      return;
    }
    setScrubSlotLive(false);
    setScrubSlotPlayId(1);
  }, [scrubbing]);

  useEffect(() => {
    scrubIndexRef.current = null;
    setScrubIndex(null);
    setScrubTouch(null);
    setScrubSlotPlayId(0);
    setScrubSlotText('');
    setScrubSlotLive(false);
  }, [rangeKey]);

  return (
    <View style={styles.timeline}>
      <View style={styles.timelineHead}>
        <SectionTitle
          icon="trending-up-outline"
          infoLabel="Account balance tip"
          onInfo={onInfo}
          title="Account balance"
        />
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.sparkRangeRow}>
        {sparkRanges.map((option) => {
          const active = range === option.id;
          return (
            <Pressable
              key={option.id}
              onPress={() => onRangeChange(option.id)}
              style={[styles.chip, active && styles.chipOn]}
            >
              <Text style={[styles.chipText, active && styles.chipTextOn]}>{option.label}</Text>
            </Pressable>
          );
        })}
      </ScrollView>
      <GestureDetector gesture={scrubGesture}>
        <View
          collapsable={false}
          onLayout={(event) => setViewport(event.nativeEvent.layout.width)}
          style={styles.sparkChart}
        >
          <Svg height={height} width={chartWidth}>
            <Defs>
              <LinearGradient id="homeBalanceFill" x1="0" x2="0" y1="0" y2="1">
                <Stop offset="0" stopColor={colors.violet} stopOpacity="0.32" />
                <Stop offset="1" stopColor={colors.violet} stopOpacity="0.04" />
              </LinearGradient>
              {projectedPts.length > 1 && projectionPathLength > 0 ? (
                <Mask
                  height={height}
                  id="homeBalanceProjectionReveal"
                  maskUnits="userSpaceOnUse"
                  width={chartWidth}
                  x={0}
                  y={0}
                >
                  <AnimatedPath
                    animatedProps={projectionMaskProps}
                    d={linePath(projectedPts)}
                    fill="none"
                    stroke="white"
                    strokeDasharray={`${projectionPathLength} ${projectionPathLength}`}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={4}
                  />
                </Mask>
              ) : null}
              {historyPts.length > 1 ? (
                <ClipPath id="homeBalanceAreaClip">
                  <AnimatedRect animatedProps={areaClipProps} height={height} x={0} y={0} />
                </ClipPath>
              ) : null}
            </Defs>
            {points.map((point, index) => {
              if (!labeledIndexes.has(index)) return null;
              const x = xAt(index);
              return (
                <Line
                  key={`guide-${point.period}`}
                  stroke={colors.pearl}
                  strokeOpacity={point.projected ? 0.05 : 0.08}
                  strokeWidth={1}
                  x1={x}
                  x2={x}
                  y1={pad.top}
                  y2={chartBottom}
                />
              );
            })}
            {visibleHistoryPts.length > 1 ? (
              <Path
                clipPath="url(#homeBalanceAreaClip)"
                d={areaPath(visibleHistoryPts, chartBottom)}
                fill="url(#homeBalanceFill)"
              />
            ) : null}
            {visibleHistoryPts.length > 0 ? (
              <AnimatedPath
                animatedProps={historyLineProps}
                d={linePath(visibleHistoryPts)}
                fill="none"
                stroke={colors.violet}
                strokeDasharray={historyPathLength > 0 ? `${historyPathLength} ${historyPathLength}` : undefined}
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={3}
              />
            ) : null}
            {!scrubbing && projectedPts.length > 1 ? (
              <Path
                d={linePath(projectedPts)}
                fill="none"
                mask={projectionPathLength > 0 ? 'url(#homeBalanceProjectionReveal)' : undefined}
                stroke={colors.lavender}
                strokeDasharray="5 5"
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeOpacity={0.45}
                strokeWidth={1.5}
              />
            ) : null}
            {scrubbing && activePt && drawReady ? (
              <Line
                stroke={colors.pearl}
                strokeOpacity={0.18}
                strokeWidth={1}
                x1={activePt.x}
                x2={activePt.x}
                y1={pad.top}
                y2={chartBottom}
              />
            ) : null}
            {activePt ? (
              <AnimatedCircle
                animatedProps={chromeRevealProps}
                cx={activePt.x}
                cy={activePt.y}
                fill={activePoint?.projected ? colors.lavender : colors.violet}
                r={4}
              />
            ) : null}
            {points.map((point, index) => {
              if (!labeledIndexes.has(index)) return null;
              return (
                <SvgText
                  key={`month-${point.period}`}
                  fill={colors.muted}
                  fontFamily={fonts.body}
                  fontSize="9"
                  opacity={point.projected ? 0.7 : 1}
                  textAnchor="middle"
                  x={xAt(index)}
                  y={height - 5}
                >
                  {formatMonthShort(point.period)}
                </SvgText>
              );
            })}
          </Svg>
          {activePt && activePoint && !scrubbing ? (
            <Reanimated.View
              pointerEvents="none"
              style={[
                styles.balanceSlotLabel,
                chromeRevealStyle,
                {
                  left: activePt.x,
                  top: activeLabelY - 14,
                  transform: [{ translateX: -Math.min(formatGBP(activePoint.totalPence).length * 4.2, 48) }],
                },
              ]}
            >
              <SlotMachineNumber
                color={activePoint.totalPence < 0 ? colors.coral : colors.pearl}
                durationMs={BALANCE_SLOT_MS}
                easing={BALANCE_SLOT_EASE}
                fontFamily={fonts.semibold}
                fontSize={13}
                playId={balanceSlotPlayId}
                settleSteps={BALANCE_SLOT_SETTLE_STEPS}
                spins={0}
                staggerMs={BALANCE_SLOT_STAGGER_MS}
                text={formatGBP(activePoint.totalPence)}
              />
            </Reanimated.View>
          ) : null}
          {scrubbing && activePt && activePoint && scrubTouch ? (
            <Reanimated.View
              entering={scrubPopoverEntering}
              exiting={scrubPopoverExiting}
              pointerEvents="none"
              style={[
                styles.scrubPopoverWrap,
                {
                  left: Math.min(
                    Math.max(activePt.x, 56),
                    Math.max(chartWidth - 56, 56),
                  ),
                  // Finger Y — no top clamp, so projection drags can rise above the chart pad.
                  top: scrubTouch.y - 105,
                },
              ]}
            >
              <View style={styles.scrubPopover}>
                {scrubSlotLive || scrubSlotPlayId <= 0 ? (
                  <View style={styles.scrubPopoverValueRow}>
                    <Text
                      style={[
                        styles.scrubPopoverValue,
                        activePoint.totalPence < 0 && { color: colors.coral },
                      ]}
                    >
                      {scrubSlotText || formatGBP(activePoint.totalPence)}
                    </Text>
                    <Text style={styles.scrubPopoverSuffix}>/m</Text>
                  </View>
                ) : (
                  <SlotMachineNumber
                    color={activePoint.totalPence < 0 ? colors.coral : colors.pearl}
                    durationMs={SCRUB_SLOT_MS}
                    easing={SCRUB_SLOT_EASE}
                    fontFamily={fonts.semibold}
                    fontSize={20}
                    onSettled={() => setScrubSlotLive(true)}
                    playId={scrubSlotPlayId}
                    settleSteps={SCRUB_SLOT_SETTLE_STEPS}
                    spins={0}
                    staggerMs={SCRUB_SLOT_STAGGER_MS}
                    suffix="/m"
                    suffixMuted
                    text={scrubSlotText || formatGBP(activePoint.totalPence)}
                  />
                )}
                <Text style={styles.scrubPopoverMeta}>{formatSparklineMonth(activePoint.period)}</Text>
              </View>
              <View style={styles.scrubPopoverCaretWrap}>
                <View style={styles.scrubPopoverCaretBorder} />
                <View style={styles.scrubPopoverCaret} />
              </View>
            </Reanimated.View>
          ) : null}
        </View>
      </GestureDetector>
      <Pressable
        onPress={() => router.push({ pathname: '/balance-breakdown', params: { range } })}
        style={[styles.planLink, styles.balanceBreakdownLink]}
      >
        <Text style={styles.planLinkText}>See full breakdown →</Text>
      </Pressable>
    </View>
  );
}

function formatSparklineMonth(period: string): string {
  if (period.length >= 10) {
    const day = Number(period.slice(8, 10));
    return `${day} ${formatMonthShort(period)}`;
  }
  return `${formatMonthShort(period)} ${period.slice(2, 4)}`;
}

/** Soft cubic curves between points (Catmull–Rom → Bezier). Higher tension = rounder bends. */
function linePath(points: { x: number; y: number }[], tension = 1.15): string {
  if (points.length === 0) return '';
  if (points.length === 1) return `M${points[0]!.x},${points[0]!.y}`;
  if (points.length === 2) {
    return `M${points[0]!.x},${points[0]!.y} L${points[1]!.x},${points[1]!.y}`;
  }

  let d = `M${points[0]!.x},${points[0]!.y}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i === 0 ? 0 : i - 1]!;
    const p1 = points[i]!;
    const p2 = points[i + 1]!;
    const p3 = points[i + 2] ?? p2;
    const cp1x = p1.x + ((p2.x - p0.x) / 6) * tension;
    const cp1y = p1.y + ((p2.y - p0.y) / 6) * tension;
    const cp2x = p2.x - ((p3.x - p1.x) / 6) * tension;
    const cp2y = p2.y - ((p3.y - p1.y) / 6) * tension;
    d += ` C${cp1x},${cp1y} ${cp2x},${cp2y} ${p2.x},${p2.y}`;
  }
  return d;
}

function areaPath(points: { x: number; y: number }[], baseline: number): string {
  if (points.length === 0) return '';
  const line = linePath(points);
  const first = points[0]!;
  const last = points[points.length - 1]!;
  return `${line} L${last.x},${baseline} L${first.x},${baseline} Z`;
}

function SectionTitle({
  icon,
  title,
  onInfo,
  infoLabel,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  onInfo?: () => void;
  infoLabel?: string;
}) {
  return (
    <View style={styles.cardHead}>
      <View style={styles.titleRow}>
        <Ionicons color={colors.lavender} name={icon} size={18} />
        <Text style={styles.sectionTitle}>{title}</Text>
      </View>
      {onInfo ? (
        <Pressable accessibilityLabel={infoLabel} onPress={onInfo}>
          <Ionicons color={colors.muted} name="information-circle-outline" size={20} />
        </Pressable>
      ) : null}
    </View>
  );
}

function periodSuffix(period?: Granularity): string | null {
  if (period === 'day') return '/d';
  if (period === 'week') return '/w';
  if (period === 'month') return '/m';
  if (period === 'year') return '/y';
  return null;
}

const FU_SLOT_MS = 650;
const AVERAGES_SLOT_MS = 650;
const AVERAGES_SLOT_STAGGER_MS = 25;
const AVERAGES_SLOT_SETTLE_STEPS = 2;
const AVERAGES_SLOT_EASE = Easing.bezier(0.02, 0.0, 0.01, 1);

function PlainFigure({
  label,
  amount,
  color,
  delta,
  signed,
  size = 'primary',
  slotPlayId,
  period,
}: {
  label: string;
  amount: number;
  color: string;
  delta?: number;
  signed?: boolean;
  size?: 'primary' | 'secondary';
  slotPlayId?: number;
  period?: Granularity;
}) {
  const prefix = signed ? (amount > 0 ? '+' : amount < 0 ? '−' : '') : '';
  const amountText = `${prefix}${formatGBP(Math.abs(amount))}`;
  const fontSize = size === 'secondary' ? 28 : 36;
  const unit = periodSuffix(period);
  return (
    <View style={styles.plainFigure}>
      <Text style={styles.plainLead}>{label}</Text>
      {slotPlayId !== undefined ? (
        <SlotMachineNumber
          color={color}
          durationMs={AVERAGES_SLOT_MS}
          easing={AVERAGES_SLOT_EASE}
          fontFamily={fonts.hero}
          fontSize={fontSize}
          playId={slotPlayId}
          settleSteps={AVERAGES_SLOT_SETTLE_STEPS}
          spins={0}
          staggerMs={AVERAGES_SLOT_STAGGER_MS}
          suffix={unit ?? undefined}
          suffixMuted={Boolean(unit)}
          text={amountText}
        />
      ) : (
        <View style={styles.plainAmountRow}>
          <Text
            style={[styles.plainAmount, size === 'secondary' && styles.plainAmountSecondary, { color }]}
            numberOfLines={1}
            adjustsFontSizeToFit
          >
            {amountText}
          </Text>
          {unit ? <Text style={styles.plainPeriod}>{unit}</Text> : null}
        </View>
      )}
      {delta !== undefined && delta !== 0 ? (
        <Text style={[styles.delta, delta > 0 ? styles.deltaUp : styles.deltaDown]}>{delta > 0 ? '↑' : '↓'}</Text>
      ) : null}
    </View>
  );
}

function HealthGauge({
  actions,
  band,
  offscreen,
  playId,
  recalculating,
  score,
  header,
  footer,
  onSettled,
}: {
  actions: ReactNode;
  band: HealthBand | null;
  offscreen: boolean;
  playId: number;
  recalculating: boolean;
  score: number;
  header: ReactNode;
  footer: ReactNode;
  onSettled?: () => void;
}) {
  const pieSize = 168;
  const pieStroke = 14;
  const pieRadius = (pieSize - pieStroke) / 2;
  const pieCircumference = 2 * Math.PI * pieRadius;
  /** Thin visible seed so the fill never starts blank. */
  const seed = 0.04;
  const target = Math.max(seed, Math.min(Math.max(score, 0), 100) / 100);
  const progress = useSharedValue(0);
  const revealOpacity = useSharedValue(0);
  const [displayScore, setDisplayScore] = useState(0);
  const [chromeReady, setChromeReady] = useState(false);
  const onSettledRef = useRef(onSettled);
  onSettledRef.current = onSettled;
  const recalculatingRef = useRef(recalculating);
  recalculatingRef.current = recalculating;
  const hasGoneOffscreenRef = useRef(false);

  // Park at 80% while completely offscreen (after first entrance) so re-entry starts there with no flash.
  useEffect(() => {
    if (!offscreen || playId <= 0) return;
    hasGoneOffscreenRef.current = true;
    progress.set(target * 0.8);
  }, [offscreen, playId, progress, target]);

  useEffect(() => {
    if (playId <= 0) {
      progress.set(0);
      setDisplayScore(0);
      revealOpacity.value = 0;
      setChromeReady(false);
      return;
    }
    // Read at play start only — do not re-run when spinner clears (recalculating → false).
    const keepChrome = recalculatingRef.current;
    const isReentry = hasGoneOffscreenRef.current && !keepChrome;
    const notifySettled = () => onSettledRef.current?.();
    const markChromeReady = () => setChromeReady(true);

    if (isReentry) {
      progress.set(target * 0.8);
      revealOpacity.value = 0.72;
      revealOpacity.value = withTiming(1, { duration: 450, easing: Easing.out(Easing.cubic) });
      progress.set(withTiming(
        target,
        { duration: 650, easing: Easing.out(Easing.cubic) },
        () => {
          runOnJS(notifySettled)();
        },
      ));
      return;
    }

    progress.set(0);
    setDisplayScore(0);
    if (!keepChrome) {
      revealOpacity.value = 0;
      setChromeReady(false);
    }
    progress.set(withTiming(
      target,
      {
        duration: 2200,
        // Ease-in-out with a very long decelerating tail so settling near the score dominates.
        easing: Easing.bezier(0.33, 0.0, 0.04, 1),
      },
      (finished) => {
        if (!finished) {
          runOnJS(notifySettled)();
          return;
        }
        if (keepChrome) {
          runOnJS(notifySettled)();
          return;
        }
        revealOpacity.value = withTiming(1, { duration: 400, easing: Easing.out(Easing.cubic) }, (revealFinished) => {
          if (revealFinished) {
            runOnJS(markChromeReady)();
            runOnJS(notifySettled)();
          }
        });
      },
    ));
  }, [playId, progress, revealOpacity, target]);

  const revealStyle = useAnimatedStyle(() => ({ opacity: revealOpacity.value }));
  const skeletonStyle = useAnimatedStyle(() => ({ opacity: 1 - revealOpacity.value }));
  const chromeInteractive = chromeReady || recalculating;

  useAnimatedReaction(
    () => Math.round(progress.value * 100),
    (next, prev) => {
      if (next !== prev) runOnJS(setDisplayScore)(next);
    },
    [progress],
  );

  const ringProps = useAnimatedProps(() => {
    const visualProgress = Math.max(progress.value, seed);
    return { strokeDashoffset: pieCircumference * (1 - visualProgress) };
  });

  return (
    <View>
      {header}

      <View style={styles.healthPieWrap}>
        <Svg height={pieSize} width={pieSize} viewBox={`0 0 ${pieSize} ${pieSize}`}>
          <Defs>
            <LinearGradient id="healthRing" x1="0" x2="1" y1="0" y2="1">
              <Stop offset="0" stopColor={colors.amber} />
              <Stop offset="0.5" stopColor={colors.lavender} />
              <Stop offset="1" stopColor={colors.mint} />
            </LinearGradient>
          </Defs>
          <Circle
            cx={pieSize / 2}
            cy={pieSize / 2}
            fill="none"
            r={pieRadius}
            stroke={colors.inset}
            strokeWidth={pieStroke}
          />
          <AnimatedCircle
            animatedProps={ringProps}
            cx={pieSize / 2}
            cy={pieSize / 2}
            fill="none"
            r={pieRadius}
            stroke="url(#healthRing)"
            strokeDasharray={`${pieCircumference} ${pieCircumference}`}
            strokeLinecap="round"
            strokeWidth={pieStroke}
            transform={`rotate(-90 ${pieSize / 2} ${pieSize / 2})`}
          />
        </Svg>
        <Text style={styles.healthPieScore}>{displayScore}</Text>
      </View>

      <View>
        <Reanimated.View pointerEvents="none" style={[styles.healthSkeletonLayer, skeletonStyle]}>
          <HealthFooterSkeleton />
        </Reanimated.View>
        <Reanimated.View pointerEvents={chromeInteractive ? 'auto' : 'none'} style={revealStyle}>
          <View style={styles.bandRow}>
            <View style={[styles.bandPill, { backgroundColor: `${bandColor(band)}22`, borderColor: bandColor(band) }]}>
              <Text style={[styles.bandText, { color: bandColor(band) }]}>{bandLabel(band)}</Text>
            </View>
            <View style={styles.healthScoreSlot}>
              <Text style={styles.healthStatusScore}>{displayScore}</Text>
              <Text style={styles.gaugeEnds}> · 100</Text>
            </View>
          </View>
          {footer}
          {actions}
        </Reanimated.View>
      </View>
    </View>
  );
}

function HealthFooterSkeleton() {
  const pulse = useSharedValue(0.3);
  useEffect(() => {
    pulse.value = withRepeat(withTiming(1, { duration: 700, easing: Easing.inOut(Easing.quad) }), -1, true);
  }, [pulse]);
  const pulseStyle = useAnimatedStyle(() => ({ opacity: pulse.value }));

  return (
    <Reanimated.View style={pulseStyle}>
      <View style={styles.bandRow}>
        <View style={styles.skeletonPill} />
        <View style={styles.skeletonStatusScore} />
      </View>
      <View style={styles.skeletonLine} />
      <View style={[styles.skeletonLine, styles.skeletonLineMid]} />
      <View style={[styles.skeletonLine, styles.skeletonLineShort]} />
      <View style={[styles.skeletonLine, styles.skeletonLineTail]} />
      <View style={styles.skeletonActions}>
        <View style={styles.skeletonAnalysis} />
        <View style={styles.skeletonRecalc} />
      </View>
    </Reanimated.View>
  );
}

const styles = StyleSheet.create({
  content: { gap: 14, paddingHorizontal: 16 },
  header: { flexDirection: 'row', justifyContent: 'space-between' },
  brand: { alignItems: 'center', flexDirection: 'row', gap: 10 },
  brandText: { color: colors.pearl, fontFamily: fonts.display, fontSize: 18 },
  title: { color: colors.pearl, fontFamily: fonts.hero, fontSize: 32, letterSpacing: -1 },
  subtitle: { color: colors.muted, fontFamily: fonts.body, fontSize: 15, lineHeight: 22, marginTop: -6 },
  timeline: { alignSelf: 'stretch', width: '100%' },
  timelineHead: { marginBottom: -6 },
  sparkRangeRow: { flexDirection: 'row', gap: 8, marginBottom: 8, paddingRight: 4 },
  sparkChart: { alignSelf: 'stretch', marginRight: 4, overflow: 'visible', position: 'relative' },
  balanceSlotLabel: { position: 'absolute', zIndex: 2 },
  scrubPopoverWrap: {
    alignItems: 'center',
    // margin (not transform) so scale enter/exit doesn’t fight centering
    marginLeft: -56,
    position: 'absolute',
    zIndex: 3,
  },
  scrubPopover: {
    alignItems: 'center',
    backgroundColor: colors.card,
    borderColor: colors.hairline,
    borderRadius: 12,
    borderWidth: 1,
    elevation: 8,
    paddingHorizontal: 14,
    paddingVertical: 10,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.35,
    shadowRadius: 10,
  },
  scrubPopoverValueRow: { alignItems: 'baseline', flexDirection: 'row' },
  scrubPopoverValue: {
    color: colors.pearl,
    fontFamily: fonts.semibold,
    fontSize: 20,
    fontVariant: ['tabular-nums'],
    letterSpacing: -0.4,
  },
  scrubPopoverSuffix: {
    color: colors.muted,
    fontFamily: fonts.semibold,
    fontSize: 8,
    marginLeft: 4,
    opacity: 0.55,
  },
  scrubPopoverMeta: {
    color: colors.muted,
    fontFamily: fonts.body,
    fontSize: 11,
    marginTop: 2,
  },
  scrubPopoverCaretWrap: {
    alignItems: 'center',
    height: 8,
    marginTop: -1,
    width: 16,
  },
  scrubPopoverCaretBorder: {
    borderLeftColor: 'transparent',
    borderLeftWidth: 8,
    borderRightColor: 'transparent',
    borderRightWidth: 8,
    borderTopColor: colors.hairline,
    borderTopWidth: 8,
    position: 'absolute',
    top: 0,
  },
  scrubPopoverCaret: {
    borderLeftColor: 'transparent',
    borderLeftWidth: 7,
    borderRightColor: 'transparent',
    borderRightWidth: 7,
    borderTopColor: colors.card,
    borderTopWidth: 7,
    position: 'absolute',
    top: 0,
  },
  cardHead: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', marginBottom: 10 },
  titleRow: { alignItems: 'center', flex: 1, flexDirection: 'row', gap: 8, paddingRight: 8 },
  sectionTitle: { color: colors.pearl, flexShrink: 1, fontFamily: fonts.display, fontSize: 18 },
  cardTitle: { color: colors.pearl, fontFamily: fonts.display, fontSize: 18, marginBottom: 10 },
  body: { color: colors.muted, fontFamily: fonts.body, fontSize: 14, lineHeight: 21, marginTop: 8 },
  healthPieWrap: { alignItems: 'center', justifyContent: 'center', marginBottom: 4, marginTop: 4 },
  healthPieScore: {
    color: colors.pearl,
    fontFamily: fonts.hero,
    fontSize: 40,
    letterSpacing: -1,
    position: 'absolute',
    fontVariant: ['tabular-nums'],
  },
  healthSkeletonLayer: { bottom: 0, left: 0, position: 'absolute', right: 0, top: 0 },
  skeletonPill: { backgroundColor: '#2A2640', borderRadius: 999, height: 28, width: 72 },
  skeletonStatusScore: { backgroundColor: '#2A2640', borderRadius: 4, height: 12, width: 48 },
  skeletonLine: {
    backgroundColor: '#2A2640',
    borderRadius: 6,
    height: 12,
    marginTop: 10,
    width: '100%',
  },
  skeletonLineMid: { marginTop: 8, width: '92%' },
  skeletonLineShort: { marginTop: 8, width: '78%' },
  skeletonLineTail: { marginTop: 8, width: '58%' },
  skeletonActions: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 18,
    paddingTop: 2,
    width: '100%',
  },
  skeletonAnalysis: { backgroundColor: '#2A2640', borderRadius: 6, height: 14, width: 168 },
  skeletonRecalc: { backgroundColor: '#2A2640', borderRadius: 6, height: 14, width: 88 },
  healthScoreSlot: { alignItems: 'baseline', flexDirection: 'row' },
  healthStatusScore: {
    color: colors.muted,
    fontFamily: fonts.medium,
    fontSize: 12,
    fontVariant: ['tabular-nums'],
  },
  bandRow: { alignItems: 'center', flexDirection: 'row', gap: 10, marginTop: 8 },
  bandPill: { borderRadius: 999, borderWidth: 1, paddingHorizontal: 12, paddingVertical: 4 },
  bandText: { fontFamily: fonts.semibold, fontSize: 13 },
  gaugeEnds: { color: colors.muted, fontFamily: fonts.medium, fontSize: 12 },
  healthActions: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 10,
  },
  planLink: { flexShrink: 1, paddingVertical: 2 },
  averagesBreakdownLink: { marginTop: 12 },
  totalsBreakdownLink: { marginTop: 12 },
  balanceBreakdownLink: { marginTop: 10 },
  planLinkText: { color: colors.lavender, fontFamily: fonts.semibold, fontSize: 14 },
  fuLinkSlot: { flexShrink: 1, justifyContent: 'center', minHeight: 18 },
  fuLinkSkeletonLayer: { bottom: 0, justifyContent: 'center', left: 0, position: 'absolute', right: 0, top: 0 },
  healthRecalc: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 6,
    paddingVertical: 2,
  },
  healthRecalcText: { color: colors.muted, fontFamily: fonts.medium, fontSize: 12 },
  fuBlock: { borderTopColor: colors.hairline, borderTopWidth: 1, gap: 6, marginTop: 14, paddingTop: 14 },
  whereFullListLink: { marginTop: 10 },
  whereSpenderRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 12,
    paddingVertical: 12,
  },
  whereSpenderRowDivider: {
    borderTopColor: colors.hairline,
    borderTopWidth: 1,
  },
  accountsBlock: { borderTopColor: colors.hairline, borderTopWidth: 1, gap: 10, marginTop: 14, paddingTop: 14 },
  accountsTitle: { color: colors.pearl, fontFamily: fonts.display, fontSize: 18 },
  fuHero: { marginTop: 0 },
  fuFoot: { color: colors.muted, fontFamily: fonts.body, fontSize: 13, lineHeight: 19 },
  fuFootSkeletonLayer: { left: 0, position: 'absolute', right: 0, top: 6 },
  fuFootSkeletonLine: { marginTop: 0, width: '100%' },
  fuFootSkeletonLineShort: { marginTop: 8, width: '78%' },
  tipKicker: { color: colors.lavender, fontFamily: fonts.semibold, fontSize: 12, marginTop: 2 },
  tipBody: { color: colors.muted, fontFamily: fonts.body, fontSize: 13, lineHeight: 18 },
  filters: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 10 },
  chipScroll: { gap: 8, marginBottom: 12, paddingRight: 8 },
  chip: {
    backgroundColor: colors.card,
    borderColor: colors.hairline,
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  chipOn: { backgroundColor: colors.inset, borderColor: colors.violet },
  chipText: { color: colors.muted, fontFamily: fonts.medium, fontSize: 13 },
  chipTextOn: { color: colors.pearl },
  avgFigures: { gap: 18, marginTop: 4 },
  avgPair: { flexDirection: 'row', gap: 16 },
  plainFigure: { flex: 1, gap: 2 },
  plainLead: { color: colors.muted, fontFamily: fonts.body, fontSize: 14 },
  plainAmountRow: { alignItems: 'baseline', flexDirection: 'row' },
  plainAmount: {
    fontFamily: fonts.hero,
    fontSize: 36,
    fontVariant: ['tabular-nums'],
    letterSpacing: -1,
  },
  plainAmountSecondary: {
    fontSize: 28,
    letterSpacing: -0.8,
  },
  plainPeriod: {
    color: colors.muted,
    fontFamily: fonts.body,
    fontSize: 14,
    marginLeft: 4,
    opacity: 0.55,
  },
  delta: { color: colors.muted, fontFamily: fonts.semibold, fontSize: 14, marginTop: 2 },
  deltaUp: { color: colors.mint },
  deltaDown: { color: colors.coral },
  note: { color: colors.muted, fontFamily: fonts.body, fontSize: 12, lineHeight: 17, marginTop: 10 },
  collapseTitle: { color: colors.pearl, fontFamily: fonts.medium, fontSize: 15 },
  catLabel: { color: colors.pearl, flexShrink: 1, fontFamily: fonts.medium, fontSize: 14, lineHeight: 20 },
  catShare: { color: colors.muted, fontFamily: fonts.body, fontSize: 12, lineHeight: 16 },
  spentLabel: { color: colors.muted, fontFamily: fonts.medium, fontSize: 12, marginBottom: 4 },
  shareRow: { gap: 6, marginTop: 12 },
  shareCopy: { flexDirection: 'row', justifyContent: 'space-between' },
  track: { backgroundColor: colors.track, borderRadius: 99, height: 6, overflow: 'hidden' },
  fill: { backgroundColor: colors.violet, borderRadius: 99, height: 6 },
  merchantRow: {
    alignItems: 'center',
    borderTopColor: colors.hairline,
    borderTopWidth: 1,
    flexDirection: 'row',
    gap: 12,
    paddingVertical: 12,
  },
});
