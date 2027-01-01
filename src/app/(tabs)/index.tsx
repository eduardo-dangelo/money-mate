import { Ionicons } from '@expo/vector-icons';
import { BlurView } from 'expo-blur';
import { router } from 'expo-router';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  ActivityIndicator,
  FlatList,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
  type GestureResponderEvent,
  type StyleProp,
  type TextStyle,
} from 'react-native';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Reanimated, {
  Easing,
  FadeInDown,
  LinearTransition,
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
  type SharedValue,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, ClipPath, Defs, LinearGradient, Line, Mask, Path, Rect, Stop, Text as SvgText } from 'react-native-svg';
import { AccountsScreen } from '../accounts';
import { UploadEmpty } from '../../components/UploadEmpty';
import { AccountSourceIcon, AccountSourcesChips } from '../../components/AccountSources';
import { SavingsPlanSection } from '../../components/SavingsPlanSection';
import { SlotMachineNumber } from '../../components/SlotMachineNumber';
import { StartingBalancePrompt } from '../../components/StartingBalancePrompt';
import { cardEntering, RevealScrollView, StaggerEnter } from '../../components/StaggerEnter';
import { iconForGroupedCategory, iconForSpendLabel } from '../../components/spendIcons';
import { AppMark, Card, HighlightPressable, IconBubble, Money, Sheet, titleIconButtonStyle } from '../../components/ui';
import { useLedger } from '../../data/LedgerContext';
import { formatDayMonth, formatMonthShort, monthKey } from '../../domain/dates';
import { isIncome, isSpending, roundHalfUpPounds, sumSpending, txsInMonths } from '../../domain/engine/analysis';
import { resolveCardStatement, type CardStatementDetail } from '../../domain/engine/cardStatements';
import { buildAverages, topEarnersForPeriod, topMerchantsForPeriod, type Granularity } from '../../domain/engine/averages';
import { buildBalanceSeries } from '../../domain/engine/balanceSeries';
import { buildFuMoney } from '../../domain/engine/fuMoney';
import { buildHealth, type HealthBand } from '../../domain/engine/health';
import { listMonths } from '../../domain/engine/snapshot';
import {
  buildPeriodTotals,
  buildTotalsForPeriod,
  isPostedCashIn,
  isPostedCashOut,
  postedCashAccountIds,
} from '../../domain/engine/totalsPeriod';
import { merchantKey } from '../../domain/merchants';
import { formatGBP } from '../../domain/money';
import type { DocumentType, Ledger, Transaction } from '../../domain/types';
import { fonts } from '../../theme/fonts';
import { colors } from '../../theme/tokens';

const AnimatedPath = Reanimated.createAnimatedComponent(Path);
const AnimatedCircle = Reanimated.createAnimatedComponent(Circle);
const AnimatedLine = Reanimated.createAnimatedComponent(Line);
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

type SparklineRange = 'month' | 'quarter' | 'year';

type HomeBalanceStrip = { points: HomeBalancePoint[]; unanchoredAccountId: string | null };

const balanceStripCaches = new WeakMap<object, { asOfISO: string; strips: Map<string, HomeBalanceStrip> }>();

function balanceStripCache(ledger: object, asOfISO: string): Map<string, HomeBalanceStrip> {
  const existing = balanceStripCaches.get(ledger);
  if (existing && existing.asOfISO === asOfISO) return existing.strips;
  const strips = new Map<string, HomeBalanceStrip>();
  balanceStripCaches.set(ledger, { asOfISO, strips });
  return strips;
}

function sparkQuarterNumber(anchorMonth: string): number {
  return Math.floor((Number(anchorMonth.slice(5, 7)) - 1) / 3) + 1;
}

function sparkQuarterKey(anchorMonth: string): string {
  return `${anchorMonth.slice(0, 4)}-Q${sparkQuarterNumber(anchorMonth)}`;
}

function sparkPeriodMatches(range: SparklineRange, optionAnchor: string, anchorMonth: string): boolean {
  if (range === 'month') return optionAnchor === anchorMonth;
  if (range === 'quarter') return sparkQuarterKey(optionAnchor) === sparkQuarterKey(anchorMonth);
  return optionAnchor.slice(0, 4) === anchorMonth.slice(0, 4);
}

function sparkRangeNoun(range: SparklineRange): string {
  if (range === 'month') return 'month';
  if (range === 'quarter') return 'quarter';
  return 'year';
}

/** Monthly = one calendar month; Quarterly = the anchor's calendar quarter; Yearly = Jan–Dec of the anchor's year (series clips to as-of). */
function sparklineBounds(
  range: SparklineRange,
  anchorMonth: string,
  earliestMonth: string | null,
): { fromMonth: string; toMonth: string } | null {
  if (!earliestMonth) return null;
  if (range === 'month') return { fromMonth: anchorMonth, toMonth: anchorMonth };
  const year = anchorMonth.slice(0, 4);
  if (range === 'quarter') {
    const startMonth = (sparkQuarterNumber(anchorMonth) - 1) * 3 + 1;
    return {
      fromMonth: `${year}-${String(startMonth).padStart(2, '0')}`,
      toMonth: `${year}-${String(startMonth + 2).padStart(2, '0')}`,
    };
  }
  return { fromMonth: `${year}-01`, toMonth: `${year}-12` };
}

/** Selectable periods that have transaction data (newest first). */
function sparkPeriodOptions(
  range: SparklineRange,
  dataMonthsDesc: string[],
): { anchorMonth: string; label: string }[] {
  if (range === 'month') {
    return dataMonthsDesc.map((month) => ({ anchorMonth: month, label: sparkWindowLabel('month', month) }));
  }
  const seen = new Set<string>();
  const options: { anchorMonth: string; label: string }[] = [];
  for (const month of dataMonthsDesc) {
    const key = range === 'quarter' ? sparkQuarterKey(month) : month.slice(0, 4);
    if (seen.has(key)) continue;
    seen.add(key);
    options.push({ anchorMonth: month, label: sparkWindowLabel(range, month) });
  }
  return options;
}

function sparkWindowLabel(range: SparklineRange, anchorMonth: string): string {
  const year = anchorMonth.slice(0, 4);
  if (range === 'month') return `${formatMonthShort(anchorMonth)} ${year}`;
  if (range === 'quarter') return `Q${sparkQuarterNumber(anchorMonth)} ${year}`;
  return year;
}

function sparkLabelIndexes(points: HomeBalancePoint[], slot: number, range: SparklineRange): Set<number> {
  const indexes = new Set<number>();
  if (points.length === 0) return indexes;
  const minPx = 36;
  let lastMonth = '';
  let lastLabeledIndex = -Infinity;
  for (let index = 0; index < points.length; index += 1) {
    const month = points[index]!.period.slice(0, 7);
    if (range !== 'month' && month === lastMonth) continue;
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
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const { ledger, asOfISO } = useLedger();
  const name = ledger.profile.displayName || 'Sam';

  const [granularity, setGranularity] = useState<Granularity>('month');
  /** `null` = current year; `'all'` or a calendar year like `2026`. */
  const [totalsPeriod, setTotalsPeriod] = useState<'all' | string | null>(null);
  const [sparkRange, setSparkRange] = useState<SparklineRange>('year');
  const [sparkAnchorMonth, setSparkAnchorMonth] = useState(() => monthKey(asOfISO));
  const [chartPreviewAnchor, setChartPreviewAnchor] = useState<string | null>(null);
  const [healthTip, setHealthTip] = useState(false);
  const [fuTip, setFuTip] = useState(false);
  const [averagesTip, setAveragesTip] = useState(false);
  const [totalsTip, setTotalsTip] = useState(false);
  const [whereTip, setWhereTip] = useState(false);
  const [chartPeriodTotalsTip, setChartPeriodTotalsTip] = useState(false);
  const [chartPeriodTotalsDetail, setChartPeriodTotalsDetail] = useState<'in' | 'out' | null>(null);
  const [chartPeriodTotalsExpandedGroups, setChartPeriodTotalsExpandedGroups] = useState<Record<string, boolean>>({});
  const [chartPeriodTotalsExpandedCategories, setChartPeriodTotalsExpandedCategories] = useState<Record<string, boolean>>(
    {},
  );
  const [chartPeriodTotalsStatementPaymentId, setChartPeriodTotalsStatementPaymentId] = useState<string | null>(null);
  const chartPeriodTotalsCategoryListRef = useRef<FlatList<ChartPeriodTotalsListRow>>(null);
  const chartPeriodTotalsPrevCategoryKey = useRef<string | null>(null);
  const [chartPeriodWhereTip, setChartPeriodWhereTip] = useState(false);
  const [chartPeriodTopView, setChartPeriodTopView] = useState<'spend' | 'earn'>('earn');
  const [chartPeriodTopFullListOpen, setChartPeriodTopFullListOpen] = useState(false);
  const [chartPeriodTopDrillKey, setChartPeriodTopDrillKey] = useState<string | null>(null);
  const [chartPeriodTopBarWidth, setChartPeriodTopBarWidth] = useState(0);
  const [accountsOpen, setAccountsOpen] = useState(false);
  const [hiddenAccountSourceIds, setHiddenAccountSourceIds] = useState<string[]>([]);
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
  const chartPeriodTotalsRef = useRef<View>(null);
  const chartPeriodTotalsVisibleRef = useRef(false);
  const chartPeriodTotalsStartedRef = useRef(false);
  const [chartPeriodTotalsSlotPlayId, setChartPeriodTotalsSlotPlayId] = useState(0);
  const chartPeriodWhereRef = useRef<View>(null);
  const chartPeriodWhereVisibleRef = useRef(false);
  const chartPeriodWhereStartedRef = useRef(false);
  const [chartPeriodWherePlayId, setChartPeriodWherePlayId] = useState(0);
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
    if (fuPlayId <= 0 || !fuFootReady) {
      fuFootReveal.value = 0;
      return;
    }
    fuFootReveal.value = withTiming(1, { duration: 400, easing: Easing.out(Easing.cubic) });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- shared values are stable
  }, [fuFootReady, fuPlayId]);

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
    chartPeriodTotalsRef.current?.measureInWindow((_x, y, _width, height) => {
      const ratio = visibleRatioInWindow(y, height);
      if (ratio >= 0.8 && !chartPeriodTotalsVisibleRef.current) {
        chartPeriodTotalsVisibleRef.current = true;
        chartPeriodTotalsStartedRef.current = true;
        setChartPeriodTotalsSlotPlayId((current) => current + 1);
      } else if (ratio === 0 && chartPeriodTotalsVisibleRef.current) {
        chartPeriodTotalsVisibleRef.current = false;
      }
    });
    chartPeriodWhereRef.current?.measureInWindow((_x, y, _width, height) => {
      const ratio = visibleRatioInWindow(y, height);
      if (ratio >= 0.5 && !chartPeriodWhereVisibleRef.current) {
        chartPeriodWhereVisibleRef.current = true;
        chartPeriodWhereStartedRef.current = true;
        setChartPeriodWherePlayId((current) => current + 1);
      } else if (ratio === 0 && chartPeriodWhereVisibleRef.current) {
        chartPeriodWhereVisibleRef.current = false;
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
  const anchorMonth = balanceMonths.includes(sparkAnchorMonth)
    ? sparkAnchorMonth
    : (latestBalanceMonth ?? monthKey(asOfISO));
  const displayAnchorMonth = chartPreviewAnchor ?? anchorMonth;
  const sparkOptions = useMemo(
    () => sparkPeriodOptions(sparkRange, balanceMonths),
    [balanceMonths, sparkRange],
  );

  const hiddenBalanceAccountIds = useMemo(
    () => accountIdsHiddenBySources(ledger, hiddenAccountSourceIds),
    [hiddenAccountSourceIds, ledger],
  );
  const balanceLedger = useMemo(() => {
    if (hiddenBalanceAccountIds.size === 0) return ledger;
    return {
      ...ledger,
      accounts: ledger.accounts.filter((account) => !hiddenBalanceAccountIds.has(account.id)),
    };
  }, [hiddenBalanceAccountIds, ledger]);
  const visibleLedger = useMemo(() => {
    if (hiddenAccountSourceIds.length === 0) return ledger;
    const hiddenSources = new Set(hiddenAccountSourceIds);
    return {
      ...ledger,
      accounts: ledger.accounts.filter((account) => !hiddenBalanceAccountIds.has(account.id)),
      connections: ledger.connections.filter((connection) => !hiddenSources.has(connection.id)),
      documents: ledger.documents.filter((document) => !hiddenSources.has(document.id)),
      transactions: ledger.transactions.filter((transaction) => {
        if (transaction.accountId && hiddenBalanceAccountIds.has(transaction.accountId)) return false;
        if (hiddenSources.has(transaction.documentId)) return false;
        return true;
      }),
    };
  }, [hiddenAccountSourceIds, hiddenBalanceAccountIds, ledger]);
  const hiddenAccountSourceKey = hiddenAccountSourceIds.slice().sort().join(',');
  const stripCache = balanceStripCache(balanceLedger, asOfISO);
  const stripKey = (periodAnchor: string) => `${sparkRange}:${periodAnchor}`;
  const balanceStripFor = (periodAnchor: string) => {
    const key = stripKey(periodAnchor);
    const cached = stripCache.get(key);
    if (cached) return cached;
    const bounds = sparklineBounds(sparkRange, periodAnchor, earliestBalanceMonth);
    const built = !bounds
      ? { points: [] as HomeBalancePoint[], unanchoredAccountId: null as string | null }
      : (() => {
          const series = buildBalanceSeries(balanceLedger, asOfISO, 'day', bounds);
          return {
            points: series.points.map((point) => ({
              period: point.period,
              totalPence: point.totalPence,
              projected: false,
            })),
            unanchoredAccountId: series.unanchoredAccountIds[0] ?? null,
          };
        })();
    stripCache.set(key, built);
    return built;
  };
  const balanceStrip = useMemo(
    () => balanceStripFor(anchorMonth),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- strip builder closes over the same inputs
    [anchorMonth, asOfISO, balanceLedger, earliestBalanceMonth, sparkRange],
  );
  const sparkOptionIndex = Math.max(
    sparkOptions.findIndex((option) => sparkPeriodMatches(sparkRange, option.anchorMonth, anchorMonth)),
    0,
  );
  const newerOption = sparkOptions[sparkOptionIndex - 1];
  const olderOption = sparkOptions[sparkOptionIndex + 1];
  const newerStrip = useMemo(() => {
    if (!newerOption) return null;
    const cached = stripCache.get(`${sparkRange}:${newerOption.anchorMonth}`);
    return cached ?? null;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- neighbor strips are filled after the land paint
  }, [anchorMonth, newerOption, sparkRange, stripCache]);
  const olderStrip = useMemo(() => {
    if (!olderOption) return null;
    const cached = stripCache.get(`${sparkRange}:${olderOption.anchorMonth}`);
    return cached ?? null;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- neighbor strips are filled after the land paint
  }, [anchorMonth, olderOption, sparkRange, stripCache]);
  const [readyNeighbors, setReadyNeighbors] = useState<{
    newer: HomeBalanceStrip | null;
    older: HomeBalanceStrip | null;
    token: string;
  }>({ newer: null, older: null, token: '' });
  const neighborToken = `${sparkRange}:${anchorMonth}:${asOfISO}:${hiddenAccountSourceKey}`;
  const visibleNewerStrip = newerStrip ?? (readyNeighbors.token === neighborToken ? readyNeighbors.newer : null);
  const visibleOlderStrip = olderStrip ?? (readyNeighbors.token === neighborToken ? readyNeighbors.older : null);
  useEffect(() => {
    const newer = newerOption ? balanceStripFor(newerOption.anchorMonth) : null;
    const older = olderOption ? balanceStripFor(olderOption.anchorMonth) : null;
    queueMicrotask(() => {
      setReadyNeighbors({ newer, older, token: neighborToken });
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- neighbor fill closes over the same strip inputs
  }, [anchorMonth, asOfISO, balanceLedger, earliestBalanceMonth, neighborToken, newerOption, olderOption, sparkRange]);
  const averages = useMemo(() => buildAverages(ledger, asOfISO, granularity, null), [asOfISO, granularity, ledger]);
  const totals = useMemo(
    () => buildTotalsForPeriod(ledger, asOfISO, activeTotalsPeriod),
    [activeTotalsPeriod, asOfISO, ledger],
  );
  const chartPeriodTotals = useMemo(() => {
    const bounds = sparklineBounds(sparkRange, displayAnchorMonth, earliestBalanceMonth);
    if (!bounds) return null;
    return buildPeriodTotals(visibleLedger, asOfISO, 'custom', null, `${bounds.fromMonth}-01`, `${bounds.toMonth}-28`);
  }, [asOfISO, displayAnchorMonth, earliestBalanceMonth, sparkRange, visibleLedger]);
  const chartPeriodTotalsDetailLists = useMemo(() => {
    const empty = { in: [] as ChartPeriodTotalsGroup[], out: [] as ChartPeriodTotalsGroup[] };
    if (!chartPeriodTotals) return empty;
    const cashAccountIds = postedCashAccountIds(visibleLedger);
    const income: Transaction[] = [];
    const spending: Transaction[] = [];
    for (const tx of txsInMonths(visibleLedger, chartPeriodTotals.months)) {
      if (tx.date > asOfISO) continue;
      if (isPostedCashIn(tx, cashAccountIds)) income.push(tx);
      else if (isPostedCashOut(tx, cashAccountIds)) spending.push(tx);
    }
    return {
      in: groupTotalsDetailTxs(income, visibleLedger),
      out: groupTotalsDetailTxs(spending, visibleLedger),
    };
  }, [asOfISO, chartPeriodTotals, visibleLedger]);
  const chartPeriodTotalsDetailGroups = chartPeriodTotalsDetail
    ? chartPeriodTotalsDetailLists[chartPeriodTotalsDetail]
    : [];
  const chartPeriodTotalsDetailTxCount = chartPeriodTotalsDetailGroups.reduce(
    (count, group) => count + group.transactions.length,
    0,
  );
  const closeChartPeriodTotalsDetail = () => {
    setChartPeriodTotalsDetail(null);
    setChartPeriodTotalsExpandedGroups({});
    setChartPeriodTotalsExpandedCategories({});
    setChartPeriodTotalsStatementPaymentId(null);
  };
  const selectChartPeriodFromModal = useCallback((nextAnchor: string) => {
    setChartPreviewAnchor(null);
    setSparkAnchorMonth(nextAnchor);
    setChartPeriodTotalsExpandedGroups({});
    setChartPeriodTotalsExpandedCategories({});
    setChartPeriodTotalsStatementPaymentId(null);
    setChartPeriodTopDrillKey(null);
  }, []);
  const selectChartRangeFromModal = useCallback((nextRange: SparklineRange) => {
    setChartPreviewAnchor(null);
    setSparkRange(nextRange);
    setChartPeriodTotalsExpandedGroups({});
    setChartPeriodTotalsExpandedCategories({});
    setChartPeriodTotalsStatementPaymentId(null);
    setChartPeriodTopDrillKey(null);
  }, []);
  const showChartPeriodTotalsDetail = useCallback(
    (side: 'in' | 'out') => {
      if (chartPeriodTotalsDetail === side) return;
      setChartPeriodTotalsExpandedGroups({});
      setChartPeriodTotalsExpandedCategories({});
      setChartPeriodTotalsStatementPaymentId(null);
      setChartPeriodTotalsDetail(side);
    },
    [chartPeriodTotalsDetail],
  );
  const chartPeriodTotalsExpandedGroup =
    chartPeriodTotalsDetailGroups.find((group) => chartPeriodTotalsExpandedGroups[group.id]) ?? null;
  const chartPeriodTotalsExpandedCount = chartPeriodTotalsExpandedGroup ? 1 : 0;
  const chartPeriodTotalsAnyExpanded = chartPeriodTotalsExpandedCount > 0;
  const collapseChartPeriodTotalsGroup = () => {
    setChartPeriodTotalsExpandedGroups({});
    setChartPeriodTotalsExpandedCategories({});
    setChartPeriodTotalsStatementPaymentId(null);
  };
  const chartPeriodTotalsExpandedCategoryKey =
    Object.keys(chartPeriodTotalsExpandedCategories).find((key) => chartPeriodTotalsExpandedCategories[key]) ?? null;
  const chartPeriodTotalsExpandedCategory =
    chartPeriodTotalsExpandedGroup && chartPeriodTotalsExpandedCategoryKey
      ? (chartPeriodTotalsExpandedGroup.categories.find(
          (category) => chartPeriodTotalsExpandedCategoryKey === `${chartPeriodTotalsExpandedGroup.id}:${category.id}`,
        ) ?? null)
      : null;
  const collapseChartPeriodTotalsCategory = () => {
    setChartPeriodTotalsExpandedCategories({});
    setChartPeriodTotalsStatementPaymentId(null);
  };
  const collapseChartPeriodTotalsStatement = () => {
    setChartPeriodTotalsStatementPaymentId(null);
  };
  const chartPeriodTotalsStatementPayment =
    chartPeriodTotalsStatementPaymentId
      ? (ledger.transactions.find((transaction) => transaction.id === chartPeriodTotalsStatementPaymentId) ?? null)
      : null;
  const chartPeriodTotalsStatement = chartPeriodTotalsStatementPayment
    ? resolveCardStatement(ledger, chartPeriodTotalsStatementPayment)
    : null;
  const chartPeriodTotalsVisibleHeaderCount = chartPeriodTotalsAnyExpanded
    ? 0
    : chartPeriodTotalsDetailGroups.length;
  const chartPeriodTotalsListMax = Math.max(
    96,
    Math.floor(
      (Math.round(windowHeight * 0.7) - 198 - chartPeriodTotalsVisibleHeaderCount * 52) /
        Math.max(1, chartPeriodTotalsExpandedCount),
    ),
  );
  useEffect(() => {
    const previousKey = chartPeriodTotalsPrevCategoryKey.current;
    chartPeriodTotalsPrevCategoryKey.current = chartPeriodTotalsExpandedCategoryKey;
    if (!previousKey || !chartPeriodTotalsExpandedCategoryKey || previousKey === chartPeriodTotalsExpandedCategoryKey) {
      return;
    }
    if (!chartPeriodTotalsExpandedGroup) return;
    const prefix = `${chartPeriodTotalsExpandedGroup.id}:`;
    const categoryId = chartPeriodTotalsExpandedCategoryKey.startsWith(prefix)
      ? chartPeriodTotalsExpandedCategoryKey.slice(prefix.length)
      : null;
    if (!categoryId) return;
    const rows = totalsDetailRowsForGroup(chartPeriodTotalsExpandedGroup, chartPeriodTotalsExpandedCategories);
    const index = rows.findIndex((row) => row.kind === 'category' && row.category.id === categoryId);
    const scrollIndex = index >= 0 ? index : 0;
    if (rows.length === 0) return;
    requestAnimationFrame(() => {
      chartPeriodTotalsCategoryListRef.current?.scrollToIndex({ animated: true, index: scrollIndex, viewPosition: 0 });
    });
  }, [chartPeriodTotalsExpandedCategories, chartPeriodTotalsExpandedCategoryKey, chartPeriodTotalsExpandedGroup]);

  /** Re-settle chart-period totals when M/Q/Y or the displayed period changes — only after first scroll-in. */
  useEffect(() => {
    if (!chartPeriodTotalsStartedRef.current) return;
    setChartPeriodTotalsSlotPlayId((current) => current + 1);
  }, [displayAnchorMonth, sparkRange]);

  /** Replay chart-period top rows when the displayed period changes — only after first scroll-in. View switches remount via the row key. */
  useEffect(() => {
    if (!chartPeriodWhereStartedRef.current) return;
    setChartPeriodWherePlayId((current) => current + 1);
  }, [displayAnchorMonth, sparkRange]);
  const topSpenders = useMemo(
    () => topMerchantsForPeriod(ledger, totals.months, null, 3),
    [ledger, totals.months],
  );
  const totalsSpendingPence = useMemo(
    () => roundHalfUpPounds(sumSpending(txsInMonths(ledger, totals.months))),
    [ledger, totals.months],
  );
  const chartPeriodSpendingPence = useMemo(() => {
    if (!chartPeriodTotals) return 0;
    return roundHalfUpPounds(
      sumSpending(txsInMonths(visibleLedger, chartPeriodTotals.months).filter((item) => item.date <= asOfISO)),
    );
  }, [asOfISO, chartPeriodTotals, visibleLedger]);
  const chartPeriodEarningPence = useMemo(() => {
    if (!chartPeriodTotals) return 0;
    return roundHalfUpPounds(
      txsInMonths(visibleLedger, chartPeriodTotals.months)
        .filter((item) => item.date <= asOfISO && isIncome(item))
        .reduce((sum, item) => sum + item.amount, 0),
    );
  }, [asOfISO, chartPeriodTotals, visibleLedger]);
  const chartPeriodTopSpenders = useMemo(() => {
    if (!chartPeriodTotals) return [];
    return topMerchantsForPeriod(visibleLedger, chartPeriodTotals.months, null, 3, asOfISO);
  }, [asOfISO, chartPeriodTotals, visibleLedger]);
  const chartPeriodTopEarners = useMemo(() => {
    if (!chartPeriodTotals) return [];
    return topEarnersForPeriod(visibleLedger, chartPeriodTotals.months, null, 3, asOfISO);
  }, [asOfISO, chartPeriodTotals, visibleLedger]);
  const chartPeriodTopRows = chartPeriodTopView === 'earn' ? chartPeriodTopEarners : chartPeriodTopSpenders;
  const chartPeriodTopFullList = useMemo(() => {
    if (!chartPeriodTotals) return [];
    return chartPeriodTopView === 'earn'
      ? topEarnersForPeriod(visibleLedger, chartPeriodTotals.months, null, null, asOfISO)
      : topMerchantsForPeriod(visibleLedger, chartPeriodTotals.months, null, null, asOfISO);
  }, [asOfISO, chartPeriodTopView, chartPeriodTotals, visibleLedger]);
  const chartPeriodTopDrillItem =
    chartPeriodTopFullList.find((item) => item.key === chartPeriodTopDrillKey) ?? null;
  const chartPeriodTopTxByKey = useMemo(() => {
    const spend = new Map<string, Transaction[]>();
    const earn = new Map<string, Transaction[]>();
    if (!chartPeriodTotals) return { spend, earn };
    const sortTxs = (left: Transaction, right: Transaction) =>
      Math.abs(right.amount) - Math.abs(left.amount) ||
      right.date.localeCompare(left.date) ||
      left.merchant.localeCompare(right.merchant);
    for (const item of txsInMonths(visibleLedger, chartPeriodTotals.months)) {
      if (item.date > asOfISO) continue;
      const key = merchantKey(item.merchant);
      if (isSpending(item)) {
        const list = spend.get(key);
        if (list) list.push(item);
        else spend.set(key, [item]);
      } else if (isIncome(item)) {
        const list = earn.get(key);
        if (list) list.push(item);
        else earn.set(key, [item]);
      }
    }
    for (const list of spend.values()) list.sort(sortTxs);
    for (const list of earn.values()) list.sort(sortTxs);
    return { spend, earn };
  }, [asOfISO, chartPeriodTotals, visibleLedger]);
  const chartPeriodTopDrillTxs = chartPeriodTopDrillKey
    ? ((chartPeriodTopView === 'earn' ? chartPeriodTopTxByKey.earn : chartPeriodTopTxByKey.spend).get(
        chartPeriodTopDrillKey,
      ) ?? [])
    : [];
  const chartPeriodTopDrillGroupTotal = chartPeriodTopDrillItem?.amount || 1;
  const chartPeriodTopFullListTxCount = chartPeriodTopFullList.reduce((sum, item) => sum + item.visits, 0);
  const chartPeriodTopDrillListMax = Math.max(96, Math.round(windowHeight * 0.7) - 220);
  const closeChartPeriodTopFullList = () => {
    setChartPeriodTopFullListOpen(false);
    if (Platform.OS !== 'ios') setChartPeriodTopDrillKey(null);
  };
  const resetChartPeriodTopFullListAfterClose = () => {
    if (!chartPeriodTopFullListOpen) setChartPeriodTopDrillKey(null);
  };
  const openChartPeriodTopFullList = (drillKey: string | null = null) => {
    setChartPeriodTopDrillKey(drillKey);
    setChartPeriodTopFullListOpen(true);
  };
  const collapseChartPeriodTopDrill = () => {
    setChartPeriodTopDrillKey(null);
  };
  const accountSources = useMemo(() => buildAccountSources(ledger), [ledger]);

  const transactionsByDate = useMemo(
    () => groupTransactionsByDate(ledger.transactions),
    [ledger.transactions],
  );
  const chartPeriodTotalsCardWidth = Math.min(windowWidth - 48, 420);
  const selectChartPeriodTotalsDetailAtX = useCallback(
    (x: number) => {
      showChartPeriodTotalsDetail(x < chartPeriodTotalsCardWidth / 2 ? 'out' : 'in');
    },
    [chartPeriodTotalsCardWidth, showChartPeriodTotalsDetail],
  );
  const cycleChartPeriodTotalsDetail = useCallback(() => {
    if (chartPeriodTotalsDetail === 'in') showChartPeriodTotalsDetail('out');
    else if (chartPeriodTotalsDetail === 'out') showChartPeriodTotalsDetail('in');
  }, [chartPeriodTotalsDetail, showChartPeriodTotalsDetail]);
  const chartPeriodTotalsDotsGesture = useMemo(
    () =>
      Gesture.Pan()
        .activeOffsetX([-16, 16])
        .failOffsetY([-18, 18])
        .runOnJS(true)
        .onEnd((event) => {
          if (Math.abs(event.translationX) < 16) return;
          cycleChartPeriodTotalsDetail();
        }),
    [cycleChartPeriodTotalsDetail],
  );
  const selectChartPeriodTopViewAtX = useCallback(
    (x: number) => {
      if (chartPeriodTopBarWidth <= 0) return;
      setChartPeriodTopDrillKey(null);
      setChartPeriodTopView(x < chartPeriodTopBarWidth / 2 ? 'earn' : 'spend');
    },
    [chartPeriodTopBarWidth],
  );
  const selectChartPeriodTopModalViewAtX = useCallback(
    (x: number) => {
      setChartPeriodTopDrillKey(null);
      setChartPeriodTopView(x < chartPeriodTotalsCardWidth / 2 ? 'earn' : 'spend');
    },
    [chartPeriodTotalsCardWidth],
  );
  const cycleChartPeriodTopView = useCallback(() => {
    setChartPeriodTopDrillKey(null);
    setChartPeriodTopView((current) => (current === 'spend' ? 'earn' : 'spend'));
  }, []);
  const chartPeriodTopDotsGesture = useMemo(
    () =>
      Gesture.Pan()
        .activeOffsetX([-16, 16])
        .failOffsetY([-18, 18])
        .runOnJS(true)
        .onEnd((event) => {
          if (Math.abs(event.translationX) < 16) return;
          cycleChartPeriodTopView();
        }),
    [cycleChartPeriodTopView],
  );

  if (ledger.documents.length === 0 && ledger.connections.length === 0) {
    return (
      <RevealScrollView contentContainerStyle={[styles.content, { paddingTop: insets.top + 20, paddingBottom: 48 }]}>
        <UploadEmpty />
      </RevealScrollView>
    );
  }

  const score = health.score ?? 0;
  const sparkline =
    earliestBalanceMonth !== null ? (
      <View ref={balanceChartRef} collapsable={false} onLayout={updateHealthVisibility}>
        <HomeBalanceTimeline
          anchorMonth={anchorMonth}
          asOfISO={asOfISO}
          drawPlayId={balanceDrawPlayId}
          onPreviewAnchor={setChartPreviewAnchor}
          onRangeChange={(nextRange) => {
            setChartPreviewAnchor(null);
            setSparkRange(nextRange);
          }}
          onSelectAnchor={(nextAnchor) => {
            setChartPreviewAnchor(null);
            setSparkAnchorMonth(nextAnchor);
          }}
          newerAnchored={visibleNewerStrip != null && visibleNewerStrip.unanchoredAccountId == null}
          newerPoints={visibleNewerStrip?.points ?? null}
          olderAnchored={visibleOlderStrip != null && visibleOlderStrip.unanchoredAccountId == null}
          olderPoints={visibleOlderStrip?.points ?? null}
          periodOptions={sparkOptions}
          points={balanceStrip.points}
          range={sparkRange}
          transactionsByDate={transactionsByDate}
          unanchoredAccountId={balanceStrip.unanchoredAccountId}
          windowLabel={sparkWindowLabel(sparkRange, anchorMonth)}
        />
      </View>
    ) : null;
  const accountsBlock = (
    <View ref={accountsBlockRef} collapsable={false} onLayout={updateHealthVisibility}>
      <AccountsSourcesBlock
        hiddenIds={hiddenAccountSourceIds}
        onOpenSettings={() => setAccountsOpen(true)}
        onToggleSource={(sourceId) =>
          setHiddenAccountSourceIds((current) => {
            if (current.includes(sourceId)) return current.filter((id) => id !== sourceId);
            const visibleCount = accountSources.filter((source) => !current.includes(source.id)).length;
            if (visibleCount <= 1) return [];
            return [...current, sourceId];
          })
        }
        playId={accountsPlayId}
        sources={accountSources}
      />
    </View>
  );
  const chartPeriodTotalsBlock = chartPeriodTotals ? (
    <View
      ref={chartPeriodTotalsRef}
      collapsable={false}
      onLayout={updateHealthVisibility}
      style={styles.fuBlock}
    >
      <SectionTitle
        icon="calculator-outline"
        infoLabel="Chart period totals tip"
        onInfo={() => setChartPeriodTotalsTip(true)}
        title="Totals"
      />
      <View style={styles.avgFigures}>
        <View style={styles.avgPair}>
          <PlainFigure
            color={colors.mint}
            label="Total in"
            amount={chartPeriodTotals.incomePence}
            onPress={() => showChartPeriodTotalsDetail('in')}
            slotPlayId={chartPeriodTotalsSlotPlayId}
          />
          <PlainFigure
            color={colors.coral}
            label="Total out"
            amount={chartPeriodTotals.spendingPence}
            onPress={() => showChartPeriodTotalsDetail('out')}
            slotPlayId={chartPeriodTotalsSlotPlayId}
          />
        </View>
        <PlainFigure
          color={colors.sky}
          label="Leftover"
          amount={chartPeriodTotals.leftoverPence}
          signed
          size="secondary"
          slotPlayId={chartPeriodTotalsSlotPlayId}
        />
      </View>
      <Pressable
        onPress={() =>
          router.push({ pathname: '/totals-breakdown', params: { period: displayAnchorMonth.slice(0, 4) } })
        }
        style={[styles.planLink, styles.chartPeriodTotalsBreakdownLink]}
      >
        <Text style={styles.planLinkText}>See full breakdown →</Text>
      </Pressable>
    </View>
  ) : null;
  const chartPeriodWhereBlock = chartPeriodTotals ? (
    <View
      ref={chartPeriodWhereRef}
      collapsable={false}
      onLayout={updateHealthVisibility}
      style={styles.fuBlock}
    >
      <SectionTitle
        icon="pie-chart-outline"
        infoLabel="Chart period top spending tip"
        onInfo={() => setChartPeriodWhereTip(true)}
        title={chartPeriodTopView === 'earn' ? 'Your top earning' : 'Your top spending'}
      />
      {chartPeriodTopRows.length === 0 ? (
        <Text style={styles.fuFoot}>
          {chartPeriodTopView === 'earn' ? 'No earnings in this period yet.' : 'No spending in this period yet.'}
        </Text>
      ) : (
        chartPeriodTopRows.map((item, index) => (
          <Reanimated.View
            key={`${chartPeriodWherePlayId}-${chartPeriodTopView}-${sparkRange}-${displayAnchorMonth}-${item.key}`}
            entering={FadeInDown.duration(WHERE_SPENDER_ENTER_MS)
              .delay(index * WHERE_SPENDER_STAGGER_MS)
              .withInitialValues({ opacity: 0, translateY: WHERE_SPENDER_RISE_Y })}
          >
            <HighlightPressable
              disabled={item.visits === 1}
              onPress={() => openChartPeriodTopFullList(item.key)}
              style={[styles.chartPeriodTopRow, index > 0 && styles.whereSpenderRowDivider]}
            >
              <IconBubble
                name={chartPeriodTopView === 'earn' ? 'arrow-down-circle-outline' : iconForSpendLabel(item.label)}
              />
              <View style={styles.chartPeriodTopRowBody}>
                <View style={styles.chartPeriodTopRowTop}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.catLabel}>{item.label}</Text>
                    <Text style={styles.catShare}>
                      {chartPeriodTopRankCaption(
                        item,
                        (chartPeriodTopView === 'earn' ? chartPeriodTopTxByKey.earn : chartPeriodTopTxByKey.spend).get(
                          item.key,
                        )?.[0]?.date,
                      )}
                    </Text>
                  </View>
                  <Money
                    amount={item.amount}
                    color={chartPeriodTopView === 'earn' ? colors.mint : colors.coral}
                    size={15}
                  />
                </View>
                <View style={styles.track}>
                  <View
                    style={[
                      styles.fill,
                      {
                        backgroundColor: chartPeriodTopView === 'earn' ? colors.mint : colors.coral,
                        width: `${Math.round(item.share * 100)}%`,
                      },
                    ]}
                  />
                </View>
              </View>
            </HighlightPressable>
          </Reanimated.View>
        ))
      )}
      <GestureDetector gesture={chartPeriodTopDotsGesture}>
        <Pressable
          accessibilityHint="Tap the left side for Top earning or the right side for Top spending. Drag either way to switch."
          accessibilityLabel="Top earning and Top spending"
          collapsable={false}
          onLayout={(event) => setChartPeriodTopBarWidth(event.nativeEvent.layout.width)}
          onPress={(event) => selectChartPeriodTopViewAtX(event.nativeEvent.locationX)}
          style={styles.chartPeriodTopDotsBar}
        >
          <View pointerEvents="none" style={styles.chartPeriodTopDotsVisual}>
            <View style={[styles.dayDetailDot, chartPeriodTopView === 'earn' && styles.dayDetailDotActive]} />
            <View style={[styles.dayDetailDot, chartPeriodTopView === 'spend' && styles.dayDetailDotActive]} />
          </View>
        </Pressable>
      </GestureDetector>
      <Pressable
        onPress={() => openChartPeriodTopFullList()}
        style={[styles.planLink, styles.chartPeriodTopFullListLink]}
      >
        <Text style={styles.planLinkText}>See full list →</Text>
      </Pressable>
    </View>
  ) : null;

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
            {chartPeriodTotalsBlock}
            {chartPeriodWhereBlock}
          </Card>
        ) : (
          <>
            <Card>{accountsBlock}</Card>
            {chartPeriodTotalsBlock ? <Card>{chartPeriodTotalsBlock}</Card> : null}
            {chartPeriodWhereBlock ? <Card>{chartPeriodWhereBlock}</Card> : null}
          </>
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
                <HighlightPressable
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
                </HighlightPressable>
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

      <Sheet onClose={() => setChartPeriodTotalsTip(false)} visible={chartPeriodTotalsTip}>
        <Text style={styles.cardTitle}>How these totals are worked out</Text>
        <Text style={styles.tipBody}>
          Total in, total out, and leftover for the same month, quarter, or year as the balance chart. Whole pounds only.
        </Text>
        <Text style={styles.tipKicker}>Period</Text>
        <Text style={styles.tipBody}>
          Follows the chart selection. Now: {sparkWindowLabel(sparkRange, anchorMonth)}
          {chartPeriodTotals ? ` · ${chartPeriodTotals.monthCount} months` : ''}.
        </Text>
        <Text style={styles.tipKicker}>What counts</Text>
        <Text style={styles.tipBody}>
          Posted bank dates only: the month money entered or left current, savings, and investment accounts. Total out includes card
          repayments that left the bank in that period, and skips card purchases until they are repaid. Leftover is the cash balance at the
          end of the period minus the cash balance at the close of the day before it.
        </Text>
      </Sheet>

      <Sheet onClose={() => setChartPeriodWhereTip(false)} visible={chartPeriodWhereTip}>
        <Text style={styles.cardTitle}>{chartPeriodTopView === 'earn' ? 'Your top earning' : 'Your top spending'}</Text>
        <Text style={styles.tipBody}>
          The three places you spent most, or the three sources you earned most, for the same month, quarter, or year as the balance chart.
        </Text>
        <Text style={styles.tipKicker}>Period</Text>
        <Text style={styles.tipBody}>
          Follows the chart selection. Now: {sparkWindowLabel(sparkRange, anchorMonth)}
          {chartPeriodTotals
            ? chartPeriodTopView === 'earn'
              ? ` · ${formatGBP(chartPeriodEarningPence)} earned`
              : ` · ${formatGBP(chartPeriodSpendingPence)} spent`
            : ''}
          .
        </Text>
        <Text style={styles.tipKicker}>What counts</Text>
        <Text style={styles.tipBody}>
          Top spending leaves out own transfers, savings and investment moves, and card repayments. Top earning counts income only.
          Share is each row’s portion of spend or earnings in that period. Use the dots at the bottom to switch views, or drag either way.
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
          Posted bank dates only: money that entered or left current, savings, and investment accounts in the period. Total out includes card
          repayments posted in that period. Leftover is the cash balance change across those accounts.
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
          {activeTotalsPeriod === 'all' ? 'All time' : activeTotalsPeriod} · {formatGBP(totalsSpendingPence)} spent.
        </Text>
        <Text style={styles.tipKicker}>Top spenders</Text>
        <Text style={styles.tipBody}>
          The three places you spent most in that period, ranked by amount. Tap one for its transactions, or See full list for every merchant.
          Own transfers, savings/investment moves, and card repayments don’t count.
        </Text>
      </Sheet>

      <Modal
        animationType="fade"
        onRequestClose={closeChartPeriodTotalsDetail}
        statusBarTranslucent
        transparent
        visible={chartPeriodTotalsDetail !== null}
      >
        <GestureHandlerRootView style={styles.dayDetailRoot}>
          <Pressable
            accessibilityLabel="Close"
            onPress={closeChartPeriodTotalsDetail}
            style={[StyleSheet.absoluteFill, styles.dayDetailBackdrop]}
          />
          <View
            style={[
              styles.dayDetailCard,
              { maxHeight: Math.round(windowHeight * 0.7), width: Math.min(windowWidth - 48, 420) },
            ]}
          >
            <BlurView intensity={40} style={StyleSheet.absoluteFill} tint="systemThinMaterialDark" />
            <View style={[StyleSheet.absoluteFill, styles.dayDetailGlassScrim]} />
            <Reanimated.View layout={DAY_DETAIL_RESIZE} style={styles.dayDetailHead}>
              {chartPeriodTotalsStatement ? (
                <View style={{ flex: 1 }}>
                  <TotalsDetailStatementHeader
                    detail={chartPeriodTotalsStatement}
                    onPress={collapseChartPeriodTotalsStatement}
                  />
                </View>
              ) : chartPeriodTotalsExpandedCategory ? (
                <View style={{ flex: 1 }}>
                  <TotalsDetailCategoryHeader
                    category={chartPeriodTotalsExpandedCategory}
                    expanded
                    first
                    inTitle
                    index={0}
                    onPress={collapseChartPeriodTotalsCategory}
                    out={chartPeriodTotalsDetail === 'out'}
                  />
                </View>
              ) : chartPeriodTotalsExpandedGroup ? (
                <View style={{ flex: 1 }}>
                  <TotalsDetailGroupHeader
                    expanded
                    first
                    group={chartPeriodTotalsExpandedGroup}
                    inTitle
                    onPress={collapseChartPeriodTotalsGroup}
                    out={chartPeriodTotalsDetail === 'out'}
                  />
                </View>
              ) : (
                <View style={{ flex: 1 }}>
                  <Text style={styles.modalHeaderTitle}>
                    {chartPeriodTotalsDetail === 'out' ? 'Total out' : 'Total in'}
                  </Text>
                  <Text style={styles.modalHeaderCount}>
                    {chartPeriodTotalsDetailTxCount}{' '}
                    {chartPeriodTotalsDetailTxCount === 1 ? 'transaction' : 'transactions'}
                  </Text>
                </View>
              )}
              <Pressable accessibilityLabel="Close" hitSlop={10} onPress={closeChartPeriodTotalsDetail}>
                <Ionicons color={colors.muted} name="close" size={22} />
              </Pressable>
            </Reanimated.View>
            {chartPeriodTotalsDetail !== null &&
            !chartPeriodTotalsStatement &&
            !chartPeriodTotalsExpandedCategory &&
            !chartPeriodTotalsExpandedGroup ? (
              <View style={styles.modalPeriodRow}>
                <PeriodSelectChip
                  anchorMonth={displayAnchorMonth}
                  onSelectAnchor={selectChartPeriodFromModal}
                  periodOptions={sparkOptions}
                  range={sparkRange}
                  windowLabel={sparkWindowLabel(sparkRange, displayAnchorMonth)}
                />
                <SparkRangeSegment onRangeChange={selectChartRangeFromModal} range={sparkRange} />
              </View>
            ) : null}
            <Reanimated.View layout={DAY_DETAIL_RESIZE} style={styles.totalsDetailAccordion}>
              {chartPeriodTotalsDetailGroups.length === 0 ? (
                <Text style={styles.dayDetailMeta}>
                  {chartPeriodTotalsDetail === 'out'
                    ? 'No spending transactions in this period.'
                    : 'No income transactions in this period.'}
                </Text>
              ) : chartPeriodTotalsStatement ? (
                chartPeriodTotalsStatement.transactions.length === 0 ? (
                  <Text style={styles.dayDetailMeta}>Card statement is not on file.</Text>
                ) : (
                  <FlatList
                    bounces={false}
                    data={chartPeriodTotalsStatement.transactions}
                    getItemLayout={(_data, index) => {
                      const divider = index === 0 ? 0 : 1;
                      return {
                        index,
                        length: TOTALS_DETAIL_ROW_HEIGHT + divider,
                        offset: index === 0 ? 0 : TOTALS_DETAIL_ROW_HEIGHT + (index - 1) * (TOTALS_DETAIL_ROW_HEIGHT + 1),
                      };
                    }}
                    initialNumToRender={16}
                    keyExtractor={(tx) => tx.id}
                    maxToRenderPerBatch={16}
                    removeClippedSubviews={false}
                    renderItem={({ item: tx, index }) => (
                      <TotalsDetailTxRow
                        entering={index < TOTALS_DETAIL_ENTER_STAGGER_MAX ? cardEntering(index) : undefined}
                        first={index === 0}
                        index={index}
                        tx={tx}
                      />
                    )}
                    showsVerticalScrollIndicator={false}
                    style={[styles.totalsDetailGroupList, { maxHeight: chartPeriodTotalsListMax }]}
                    windowSize={21}
                  />
                )
              ) : chartPeriodTotalsAnyExpanded && chartPeriodTotalsExpandedGroup ? (
                <FlatList
                  bounces={false}
                  data={totalsDetailRowsForGroup(
                    chartPeriodTotalsExpandedGroup,
                    chartPeriodTotalsExpandedCategories,
                  )}
                  extraData={chartPeriodTotalsExpandedCategories}
                  getItemLayout={totalsDetailRowLayout}
                  initialNumToRender={16}
                  keyExtractor={(row) => row.id}
                  maxToRenderPerBatch={16}
                  onScrollToIndexFailed={(info) => {
                    chartPeriodTotalsCategoryListRef.current?.scrollToOffset({
                      animated: true,
                      offset: Math.max(0, info.averageItemLength * info.index),
                    });
                  }}
                  ref={chartPeriodTotalsCategoryListRef}
                  removeClippedSubviews={false}
                  renderItem={({ item: row, index }) =>
                    row.kind === 'category' ? (
                      <TotalsDetailCategoryHeader
                        category={row.category}
                        entering={index < TOTALS_DETAIL_ENTER_STAGGER_MAX ? cardEntering(index) : undefined}
                        expanded={Boolean(
                          chartPeriodTotalsExpandedCategories[
                            `${chartPeriodTotalsExpandedGroup.id}:${row.category.id}`
                          ],
                        )}
                        first={row.index === 0}
                        index={row.index}
                        onPress={() => {
                          const key = `${chartPeriodTotalsExpandedGroup.id}:${row.category.id}`;
                          if (chartPeriodTotalsExpandedCategories[key]) {
                            collapseChartPeriodTotalsCategory();
                            return;
                          }
                          setChartPeriodTotalsStatementPaymentId(null);
                          setChartPeriodTotalsExpandedCategories({ [key]: true });
                        }}
                        out={chartPeriodTotalsDetail === 'out'}
                      />
                    ) : (
                      <TotalsDetailTxRow
                        entering={index < TOTALS_DETAIL_ENTER_STAGGER_MAX ? cardEntering(index) : undefined}
                        first={Boolean(chartPeriodTotalsExpandedCategory) && index === 0}
                        index={row.index}
                        onPress={
                          chartPeriodTotalsDetail === 'out' && resolveCardStatement(ledger, row.tx)
                            ? () => setChartPeriodTotalsStatementPaymentId(row.tx.id)
                            : undefined
                        }
                        statementCount={
                          chartPeriodTotalsDetail === 'out'
                            ? resolveCardStatement(ledger, row.tx)?.transactions.length
                            : undefined
                        }
                        tx={row.tx}
                      />
                    )
                  }
                  showsVerticalScrollIndicator={false}
                  style={[styles.totalsDetailGroupList, { maxHeight: chartPeriodTotalsListMax }]}
                  windowSize={21}
                />
              ) : (
                <ScrollView bounces={false} showsVerticalScrollIndicator={false}>
                  {chartPeriodTotalsDetailGroups.map((group, groupIndex) => (
                    <Reanimated.View key={group.id} layout={DAY_DETAIL_RESIZE}>
                      <TotalsDetailGroupHeader
                        expanded={false}
                        first={groupIndex === 0}
                        group={group}
                        onPress={() => {
                          setChartPeriodTotalsExpandedGroups({ [group.id]: true });
                          setChartPeriodTotalsExpandedCategories({});
                          setChartPeriodTotalsStatementPaymentId(null);
                        }}
                        out={chartPeriodTotalsDetail === 'out'}
                      />
                    </Reanimated.View>
                  ))}
                </ScrollView>
              )}
            </Reanimated.View>
            <Reanimated.View layout={DAY_DETAIL_RESIZE} style={styles.dayDetailTotal}>
              <Text style={styles.dayDetailMeta}>
                {chartPeriodTotalsDetail === 'out' ? 'Total out' : 'Total in'}
              </Text>
              <Text
                style={[
                  styles.dayDetailAmount,
                  chartPeriodTotalsDetail === 'out' ? styles.deltaDown : styles.deltaUp,
                ]}
              >
                {formatTotalsDetailSignedGBP(
                  chartPeriodTotalsStatement
                    ? chartPeriodTotalsStatement.spendPence
                    : chartPeriodTotalsExpandedCategory
                      ? chartPeriodTotalsExpandedCategory.amountPence
                      : chartPeriodTotalsExpandedGroup
                        ? chartPeriodTotalsExpandedGroup.amountPence
                        : chartPeriodTotalsDetail === 'out'
                          ? (chartPeriodTotals?.spendingPence ?? 0)
                          : (chartPeriodTotals?.incomePence ?? 0),
                  chartPeriodTotalsDetail === 'out',
                )}
              </Text>
            </Reanimated.View>
            {chartPeriodTotalsAnyExpanded ? null : (
              <GestureDetector gesture={chartPeriodTotalsDotsGesture}>
                <Pressable
                  accessibilityHint="Tap the left side for Total in or the right side for Total out. Drag either way to switch."
                  accessibilityLabel="Total in and Total out"
                  collapsable={false}
                  onPress={(event) => selectChartPeriodTotalsDetailAtX(event.nativeEvent.locationX)}
                  style={[styles.totalsDetailDots, { width: chartPeriodTotalsCardWidth }]}
                >
                  <View pointerEvents="none" style={styles.totalsDetailDotsVisual}>
                    <View
                      style={[styles.dayDetailDot, chartPeriodTotalsDetail === 'in' && styles.dayDetailDotActive]}
                    />
                    <View
                      style={[styles.dayDetailDot, chartPeriodTotalsDetail === 'out' && styles.dayDetailDotActive]}
                    />
                  </View>
                </Pressable>
              </GestureDetector>
            )}
          </View>
        </GestureHandlerRootView>
      </Modal>
      <Modal
        animationType="fade"
        onDismiss={resetChartPeriodTopFullListAfterClose}
        onRequestClose={() => {
          if (chartPeriodTopDrillKey) {
            collapseChartPeriodTopDrill();
            return;
          }
          closeChartPeriodTopFullList();
        }}
        statusBarTranslucent
        transparent
        visible={chartPeriodTopFullListOpen}
      >
        <GestureHandlerRootView style={styles.dayDetailRoot}>
          <Pressable
            accessibilityLabel="Close"
            onPress={closeChartPeriodTopFullList}
            style={[StyleSheet.absoluteFill, styles.dayDetailBackdrop]}
          />
          <View
            style={[
              styles.dayDetailCard,
              { maxHeight: Math.round(windowHeight * 0.7), width: Math.min(windowWidth - 48, 420) },
            ]}
          >
            <BlurView intensity={40} style={StyleSheet.absoluteFill} tint="systemThinMaterialDark" />
            <View style={[StyleSheet.absoluteFill, styles.dayDetailGlassScrim]} />
            <Reanimated.View layout={DAY_DETAIL_RESIZE} style={styles.dayDetailHead}>
              {chartPeriodTopDrillItem ? (
                <View style={{ flex: 1 }}>
                  <HighlightPressable
                    accessibilityRole="button"
                    onPress={collapseChartPeriodTopDrill}
                    style={[styles.dayDetailRow, styles.totalsDetailTitleRow]}
                  >
                    <Pressable accessibilityLabel="Back" hitSlop={10} onPress={collapseChartPeriodTopDrill}>
                      <Ionicons color={colors.muted} name="chevron-back" size={22} />
                    </Pressable>
                    <IconBubble name={iconForGroupedCategory()} />
                    <View style={{ flex: 1 }}>
                      <Text numberOfLines={1} style={styles.catLabel}>
                        {chartPeriodTopDrillItem.label}
                      </Text>
                      <Text style={styles.totalsDetailCategoryCount}>
                        {chartPeriodTopDrillTxs.length}{' '}
                        {chartPeriodTopDrillTxs.length === 1 ? 'transaction' : 'transactions'}
                      </Text>
                    </View>
                  </HighlightPressable>
                </View>
              ) : (
                <View style={{ flex: 1 }}>
                  <Text style={styles.modalHeaderTitle}>
                    {chartPeriodTopView === 'earn' ? 'Your top earning' : 'Your top spending'}
                  </Text>
                  <Text style={styles.modalHeaderCount}>
                    {chartPeriodTopFullListTxCount}{' '}
                    {chartPeriodTopFullListTxCount === 1 ? 'transaction' : 'transactions'}
                  </Text>
                </View>
              )}
              <Pressable accessibilityLabel="Close" hitSlop={10} onPress={closeChartPeriodTopFullList}>
                <Ionicons color={colors.muted} name="close" size={22} />
              </Pressable>
            </Reanimated.View>
            {!chartPeriodTopDrillItem ? (
              <View style={styles.modalPeriodRow}>
                <PeriodSelectChip
                  anchorMonth={displayAnchorMonth}
                  onSelectAnchor={selectChartPeriodFromModal}
                  periodOptions={sparkOptions}
                  range={sparkRange}
                  windowLabel={sparkWindowLabel(sparkRange, displayAnchorMonth)}
                />
                <SparkRangeSegment onRangeChange={selectChartRangeFromModal} range={sparkRange} />
              </View>
            ) : null}
            <Reanimated.View layout={DAY_DETAIL_RESIZE} style={styles.totalsDetailAccordion}>
              {chartPeriodTopDrillItem ? (
                chartPeriodTopDrillTxs.length === 0 ? (
                  <Text style={styles.dayDetailMeta}>No transactions in this period.</Text>
                ) : (
                  <FlatList
                    bounces={false}
                    data={chartPeriodTopDrillTxs}
                    getItemLayout={(_data, index) => {
                      const divider = index === 0 ? 0 : 1;
                      return {
                        index,
                        length: CHART_PERIOD_TOP_ROW_HEIGHT + divider,
                        offset:
                          index === 0
                            ? 0
                            : CHART_PERIOD_TOP_ROW_HEIGHT + (index - 1) * (CHART_PERIOD_TOP_ROW_HEIGHT + 1),
                      };
                    }}
                    initialNumToRender={16}
                    keyExtractor={(tx) => tx.id}
                    maxToRenderPerBatch={16}
                    removeClippedSubviews={false}
                    renderItem={({ item: tx, index }) => (
                      <TotalsDetailTxRow
                        entering={index < TOTALS_DETAIL_ENTER_STAGGER_MAX ? cardEntering(index) : undefined}
                        first={index === 0}
                        index={index}
                        share={tx.amount / chartPeriodTopDrillGroupTotal}
                        shareColor={chartPeriodTopView === 'earn' ? colors.mint : colors.coral}
                        sourceLabel={totalsDetailGroupIdentity(tx, ledger).name}
                        tx={tx}
                      />
                    )}
                    showsVerticalScrollIndicator={false}
                    style={[styles.totalsDetailGroupList, { maxHeight: chartPeriodTopDrillListMax }]}
                    windowSize={21}
                  />
                )
              ) : chartPeriodTopFullList.length === 0 ? (
                <Text style={styles.dayDetailMeta}>
                  {chartPeriodTopView === 'earn' ? 'No earnings in this period yet.' : 'No spending in this period yet.'}
                </Text>
              ) : (
                <FlatList
                  bounces={false}
                  data={chartPeriodTopFullList}
                  getItemLayout={(_data, index) => {
                    const divider = index === 0 ? 0 : 1;
                    return {
                      index,
                      length: CHART_PERIOD_TOP_ROW_HEIGHT + divider,
                      offset:
                        index === 0
                          ? 0
                          : CHART_PERIOD_TOP_ROW_HEIGHT + (index - 1) * (CHART_PERIOD_TOP_ROW_HEIGHT + 1),
                    };
                  }}
                  initialNumToRender={16}
                  keyExtractor={(item) => item.key}
                  maxToRenderPerBatch={16}
                  removeClippedSubviews={false}
                  renderItem={({ item, index }) => (
                    <Reanimated.View
                      entering={
                        index < TOTALS_DETAIL_ENTER_STAGGER_MAX
                          ? FadeInDown.duration(WHERE_SPENDER_ENTER_MS)
                              .delay(index * WHERE_SPENDER_STAGGER_MS)
                              .withInitialValues({ opacity: 0, translateY: WHERE_SPENDER_RISE_Y })
                          : undefined
                      }
                    >
                      <HighlightPressable
                        disabled={item.visits === 1}
                        onPress={() => setChartPeriodTopDrillKey(item.key)}
                        style={[styles.chartPeriodTopRow, index > 0 && styles.whereSpenderRowDivider]}
                      >
                        <IconBubble
                          name={
                            chartPeriodTopView === 'earn'
                              ? 'arrow-down-circle-outline'
                              : iconForSpendLabel(item.label)
                          }
                        />
                        <View style={styles.chartPeriodTopRowBody}>
                          <View style={styles.chartPeriodTopRowTop}>
                            <View style={{ flex: 1 }}>
                              <Text style={styles.catLabel}>{item.label}</Text>
                              <Text style={styles.catShare}>
                                {chartPeriodTopRankCaption(
                                  item,
                                  (chartPeriodTopView === 'earn'
                                    ? chartPeriodTopTxByKey.earn
                                    : chartPeriodTopTxByKey.spend
                                  ).get(item.key)?.[0]?.date,
                                )}
                              </Text>
                            </View>
                            <Money
                              amount={item.amount}
                              color={chartPeriodTopView === 'earn' ? colors.mint : colors.coral}
                              size={15}
                            />
                          </View>
                          <View style={styles.track}>
                            <View
                              style={[
                                styles.fill,
                                {
                                  backgroundColor: chartPeriodTopView === 'earn' ? colors.mint : colors.coral,
                                  width: `${Math.round(item.share * 100)}%`,
                                },
                              ]}
                            />
                          </View>
                        </View>
                      </HighlightPressable>
                    </Reanimated.View>
                  )}
                  showsVerticalScrollIndicator={false}
                  style={[styles.totalsDetailGroupList, { maxHeight: chartPeriodTopDrillListMax }]}
                  windowSize={21}
                />
              )}
            </Reanimated.View>
            <Reanimated.View layout={DAY_DETAIL_RESIZE} style={styles.dayDetailTotal}>
              <Text style={styles.dayDetailMeta}>
                {chartPeriodTopDrillItem
                  ? chartPeriodTopDrillItem.label
                  : chartPeriodTopView === 'earn'
                    ? 'Total earned'
                    : 'Total spent'}
              </Text>
              <Text
                style={[
                  styles.dayDetailAmount,
                  chartPeriodTopView === 'earn' ? styles.deltaUp : styles.deltaDown,
                ]}
              >
                {formatGBP(
                  chartPeriodTopDrillItem
                    ? chartPeriodTopDrillItem.amount
                    : chartPeriodTopView === 'earn'
                      ? chartPeriodEarningPence
                      : chartPeriodSpendingPence,
                )}
              </Text>
            </Reanimated.View>
            <GestureDetector gesture={chartPeriodTopDotsGesture}>
              <Pressable
                accessibilityHint="Tap the left side for Top earning or the right side for Top spending. Drag either way to switch."
                accessibilityLabel="Top earning and Top spending"
                collapsable={false}
                onPress={(event) => selectChartPeriodTopModalViewAtX(event.nativeEvent.locationX)}
                style={[styles.totalsDetailDots, { width: chartPeriodTotalsCardWidth }]}
              >
                <View pointerEvents="none" style={styles.totalsDetailDotsVisual}>
                  <View style={[styles.dayDetailDot, chartPeriodTopView === 'earn' && styles.dayDetailDotActive]} />
                  <View style={[styles.dayDetailDot, chartPeriodTopView === 'spend' && styles.dayDetailDotActive]} />
                </View>
              </Pressable>
            </GestureDetector>
          </View>
        </GestureHandlerRootView>
      </Modal>
      <Modal
        animationType="slide"
        onRequestClose={() => setAccountsOpen(false)}
        visible={accountsOpen}
      >
        <AccountsScreen onClose={() => setAccountsOpen(false)} />
      </Modal>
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

function accountIdsForHomeSource(ledger: Ledger, sourceId: string): string[] {
  const ids = new Set<string>();
  const connection = ledger.connections.find((item) => item.id === sourceId);
  if (connection) {
    for (const accountId of connection.accountIds) ids.add(accountId);
    for (const account of ledger.accounts) {
      if (account.sourceIds?.includes(connection.id)) ids.add(account.id);
    }
    return [...ids];
  }
  if (sourceId.startsWith('provider-')) {
    const provider = sourceId.slice('provider-'.length);
    for (const account of ledger.accounts) {
      if (account.provider === provider) ids.add(account.id);
    }
    return [...ids];
  }
  const document = ledger.documents.find((item) => item.id === sourceId);
  if (document?.accountId) ids.add(document.accountId);
  for (const account of ledger.accounts) {
    if (account.sourceIds?.includes(sourceId)) ids.add(account.id);
  }
  for (const tx of ledger.transactions) {
    if (tx.documentId === sourceId && tx.accountId) ids.add(tx.accountId);
  }
  return [...ids];
}

function accountIdsHiddenBySources(ledger: Ledger, hiddenSourceIds: string[]): Set<string> {
  const hidden = new Set<string>();
  for (const sourceId of hiddenSourceIds) {
    for (const accountId of accountIdsForHomeSource(ledger, sourceId)) hidden.add(accountId);
  }
  return hidden;
}

function AccountsSourcesBlock({
  hiddenIds,
  onOpenSettings,
  onToggleSource,
  playId,
  sources,
}: {
  hiddenIds: string[];
  onOpenSettings: () => void;
  onToggleSource: (sourceId: string) => void;
  playId: number;
  sources: AccountSourceItem[];
}) {
  const preview = sources.slice(0, 6);
  return (
    <View style={styles.accountsBlock}>
      <View style={styles.accountsHead}>
        <View style={styles.titleRow}>
          <Ionicons color={colors.lavender} name="business-outline" size={18} />
          <Text style={styles.sectionTitle}>Accounts & sources</Text>
        </View>
        <HighlightPressable
          accessibilityLabel="Open accounts and sources"
          accessibilityRole="button"
          onPress={onOpenSettings}
          style={titleIconButtonStyle}
        >
          <Ionicons color={colors.lavender} name="cog-outline" size={18} />
        </HighlightPressable>
      </View>
      {preview.length > 0 ? (
        <AccountSourcesChips hiddenIds={hiddenIds} onToggle={onToggleSource} playId={playId} sources={preview} />
      ) : (
        <Text style={styles.fuFoot}>No banks, files, or manual inputs yet.</Text>
      )}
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

/** Touches this far above the line still count as "on the line" and scrub. */
const CHART_LINE_HIT_SLOP_PX = 16;

/** True when (x, y) sits in the empty area above the chart line, which swipes periods instead of scrubbing. */
function isAboveChartLine(series: { x: number; y: number }[], x: number, y: number): boolean {
  if (series.length === 0) return false;
  let lineY = series[series.length - 1]!.y;
  if (x <= series[0]!.x) {
    lineY = series[0]!.y;
  } else {
    for (let index = 1; index < series.length; index += 1) {
      const right = series[index]!;
      if (x > right.x) continue;
      const left = series[index - 1]!;
      const t = right.x === left.x ? 0 : (x - left.x) / (right.x - left.x);
      lineY = left.y + (right.y - left.y) * t;
      break;
    }
  }
  return y < lineY - CHART_LINE_HIT_SLOP_PX;
}

function PeriodChartPreview({
  balancesAnchored,
  drawProgress,
  points,
  range,
  viewport,
}: {
  balancesAnchored: boolean;
  drawProgress: SharedValue<number>;
  points: HomeBalancePoint[];
  range: SparklineRange;
  viewport: number;
}) {
  const height = 184;
  const pad = { top: 22, bottom: 24, left: 6, right: 6 };
  const chartWidth = Math.max(viewport, 1);
  const slot = viewport > 0 ? Math.max(viewport - pad.left - pad.right, 1) / Math.max(points.length - 1, 1) : 8;
  const values = points.map((point) => point.totalPence);
  const dataMax = Math.max(...values);
  const dataMin = Math.min(...values);
  const rawSpan = Math.max(dataMax - dataMin, 1);
  const padY = rawSpan * 0.06;
  const max = dataMax + padY;
  const min = dataMin - padY;
  const span = Math.max(max - min, 1);
  const innerH = height - pad.top - pad.bottom;
  const chartBottom = height - pad.bottom;
  const pts = points.map((point, index) => ({
    x: pad.left + index * slot,
    y: pad.top + innerH - ((point.totalPence - min) / span) * innerH,
  }));
  const labeledIndexes = sparkLabelIndexes(points, slot, range);
  const periodNetPence = points.length > 1 ? points[points.length - 1]!.totalPence - points[0]!.totalPence : 0;
  const lineColor = periodNetPence < 0 ? colors.coral : colors.mint;
  const pathLength = pts.length > 1 ? linePathLength(pts) + 2 : 0;
  const firstX = pts[0]?.x ?? 0;
  const lastX = pts[pts.length - 1]?.x ?? firstX;
  const lineProps = useAnimatedProps(() => ({
    strokeDashoffset: pathLength * (1 - drawProgress.get()),
  }));
  const areaProps = useAnimatedProps(() => ({
    width: Math.max(firstX + (lastX - firstX) * drawProgress.get() + 2, 0),
  }));

  return (
    <View style={styles.sparkChart}>
      <Svg height={height} width={chartWidth}>
        <Defs>
          <LinearGradient id="homeBalanceNeighborFill" x1="0" x2="0" y1="0" y2="1">
            <Stop offset="0" stopColor={lineColor} stopOpacity="0.32" />
            <Stop offset="1" stopColor={lineColor} stopOpacity="0.04" />
          </LinearGradient>
          {pts.length > 1 ? (
            <ClipPath id="homeBalanceNeighborClip">
              <AnimatedRect animatedProps={areaProps} height={height} x={0} y={0} />
            </ClipPath>
          ) : null}
        </Defs>
        {points.map((point, index) => {
          if (!labeledIndexes.has(index)) return null;
          const x = pts[index]!.x;
          return (
            <Line
              key={`neighbor-guide-${point.period}`}
              stroke={colors.pearl}
              strokeOpacity={0.08}
              strokeWidth={1}
              x1={x}
              x2={x}
              y1={pad.top}
              y2={chartBottom}
            />
          );
        })}
        {pts.length > 1 ? (
          <Path clipPath="url(#homeBalanceNeighborClip)" d={areaPath(pts, chartBottom)} fill="url(#homeBalanceNeighborFill)" />
        ) : null}
        {pts.length > 0 ? (
          <AnimatedPath
            animatedProps={lineProps}
            d={linePath(pts)}
            fill="none"
            stroke={lineColor}
            strokeDasharray={pathLength > 0 ? `${pathLength} ${pathLength}` : undefined}
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={3}
          />
        ) : null}
        {pts.length > 1 ? (
          <Circle
            cx={pts[0]!.x}
            cy={pts[0]!.y}
            fill={points[0]!.totalPence < 0 ? colors.coral : colors.violet}
            r={4}
            stroke={colors.card}
            strokeWidth={1.5}
          />
        ) : null}
        {points.map((point, index) => {
          if (!labeledIndexes.has(index)) return null;
          return (
            <SvgText
              key={`neighbor-${point.period}`}
              fill={colors.muted}
              fontFamily={fonts.body}
              fontSize="9"
              textAnchor="middle"
              x={pts[index]!.x}
              y={height - 5}
            >
              {range === 'month'
                ? `${Number(point.period.slice(8, 10))} ${formatMonthShort(point.period)}`
                : formatMonthShort(point.period)}
            </SvgText>
          );
        })}
      </Svg>
      {pts.length > 1 && balancesAnchored ? (
        <View
          pointerEvents="none"
          style={[
            styles.balanceSlotLabel,
            {
              left: pts[0]!.x,
              top: pts[0]!.y > pad.top + 18 ? pts[0]!.y - 20 : pts[0]!.y + 8,
            },
          ]}
        >
          <Text style={[styles.sparkStartLabel, points[0]!.totalPence < 0 && styles.sparkStartLabelNegative]}>
            {formatScrubGBP(points[0]!.totalPence)}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

function HomeBalanceTimeline({
  anchorMonth,
  asOfISO,
  drawPlayId,
  onPreviewAnchor,
  onRangeChange,
  onSelectAnchor,
  newerAnchored,
  newerPoints,
  olderAnchored,
  olderPoints,
  periodOptions,
  points,
  range,
  transactionsByDate,
  unanchoredAccountId,
  windowLabel,
}: {
  anchorMonth: string;
  asOfISO: string;
  drawPlayId: number;
  onPreviewAnchor: (anchorMonth: string | null) => void;
  newerAnchored: boolean;
  newerPoints: HomeBalancePoint[] | null;
  olderAnchored: boolean;
  olderPoints: HomeBalancePoint[] | null;
  onRangeChange: (range: SparklineRange) => void;
  onSelectAnchor: (anchorMonth: string) => void;
  periodOptions: { anchorMonth: string; label: string }[];
  points: HomeBalancePoint[];
  range: SparklineRange;
  transactionsByDate: Map<string, Transaction[]>;
  /** A bank account in this window with no absolute balance anchor; balances are then relative and withheld. */
  unanchoredAccountId: string | null;
  windowLabel: string;
}) {
  const sparkRanges: { id: SparklineRange; label: string }[] = [
    { id: 'month', label: 'M' },
    { id: 'quarter', label: 'Q' },
    { id: 'year', label: 'Y' },
  ];
  const rangeIndex = Math.max(
    sparkRanges.findIndex((option) => option.id === range),
    0,
  );
  const [segmentLayouts, setSegmentLayouts] = useState<{ width: number; x: number }[]>([]);
  const segmentIndicatorX = useSharedValue(0);
  const segmentIndicatorW = useSharedValue(0);
  const segmentIndicatorReadyRef = useRef(false);
  const segmentIndicatorStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: segmentIndicatorX.get() }],
    width: segmentIndicatorW.get(),
  }));
  useEffect(() => {
    const layout = segmentLayouts[rangeIndex];
    if (!layout) return;
    if (!segmentIndicatorReadyRef.current) {
      segmentIndicatorX.set(layout.x);
      segmentIndicatorW.set(layout.width);
      segmentIndicatorReadyRef.current = true;
      return;
    }
    segmentIndicatorX.set(withTiming(layout.x, { duration: 200, easing: Easing.out(Easing.poly(5)) }));
    segmentIndicatorW.set(withTiming(layout.width, { duration: 200, easing: Easing.out(Easing.poly(5)) }));
  }, [rangeIndex, segmentIndicatorW, segmentIndicatorX, segmentLayouts]);
  const [periodPickerOpen, setPeriodPickerOpen] = useState(false);
  const [periodPopoverRect, setPeriodPopoverRect] = useState<{
    x: number;
    y: number;
    width: number;
    height: number;
  } | null>(null);
  const periodChipRef = useRef<View>(null);
  const openPeriodPicker = () => {
    const node = periodChipRef.current;
    if (node) {
      node.measureInWindow((x, y, width, height) => {
        setPeriodPopoverRect({ x, y, width, height });
        setPeriodPickerOpen(true);
      });
      return;
    }
    setPeriodPickerOpen(true);
  };
  const [viewport, setViewport] = useState(0);
  const [scrubIndex, setScrubIndex] = useState<number | null>(null);
  const [frozenScrubIndex, setFrozenScrubIndex] = useState<number | null>(null);
  const frozenScrubIndexRef = useRef<number | null>(null);
  /** Set while the day-detail modal wraps into the adjacent period; landing happens once its points arrive. */
  const [dayDetailWrapStep, setDayDetailWrapStep] = useState<1 | -1 | null>(null);
  const [dayDetailWrapFromKey, setDayDetailWrapFromKey] = useState<string | null>(null);
  const [dayDetailWrapReel, setDayDetailWrapReel] = useState<1 | -1 | null>(null);
  const scrubX = useSharedValue(0);
  const scrubLineY = useSharedValue(0);
  const scrubTouchY = useSharedValue(0);
  const scrubIndexRef = useRef<number | null>(null);
  const height = 184;
  const pad = { top: 22, bottom: 24, left: 6, right: 6 };
  const historyCount = points.filter((point) => !point.projected).length;
  const spanSlots = Math.max(points.length - 1, 1);
  const chartWidth = Math.max(viewport, 1);
  const slot =
    viewport > 0 ? Math.max(viewport - pad.left - pad.right, 1) / spanSlots : 8;
  const labeledIndexes = sparkLabelIndexes(points, slot, range);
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
  useEffect(() => {
    ptsRef.current = pts;
  }, [pts]);
  const chartBottom = height - pad.bottom;
  const slicedIndex = scrubIndex ?? frozenScrubIndex;
  const activeIndex = slicedIndex ?? Math.max(historyCount - 1, 0);
  const activePt = pts[activeIndex];
  const activePoint = points[activeIndex];
  const activeLabelY = activePt ? activePt.y - 10 : 0;
  const scrubbing = scrubIndex !== null;
  const visibleHistoryPts =
    slicedIndex !== null ? historyPts.slice(0, slicedIndex + 1) : historyPts;
  const periodNetPence =
    historyCount > 0 ? points[historyCount - 1]!.totalPence - points[0]!.totalPence : 0;
  const historyLineColor = periodNetPence < 0 ? colors.coral : colors.mint;
  const historyPathLength = useMemo(() => {
    if (viewport <= 0 || historyCount < 2) return 0;
    return linePathLength(historyPts) + 2;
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
  /** Live horizontal offset of the chart while a period swipe is in progress. */
  const chartDragX = useSharedValue(0);
  /** +1 / -1 while a period swipe reveals the older / newer chart beside the current one. */
  const chartSlideDirection = useSharedValue(0);
  const chartSlideWidth = useSharedValue(1);
  const neighborDrawProgress = useSharedValue(1);
  const neighborOpacity = useSharedValue(1);
  const swipeDrawLive = useSharedValue(0);
  const swipeDrawFinished = useSharedValue(0);
  const chartSlidePendingRef = useRef(false);
  const [swipeLanded, setSwipeLanded] = useState(false);
  const swipeEntranceActiveRef = useRef(false);
  const pendingSwipeLandRef = useRef(false);
  const slideAnimatingRef = useRef(false);
  const slideGenerationRef = useRef(0);
  const neighborSideRef = useRef<'newer' | 'older' | null>(null);
  const [slideNeighbor, setSlideNeighbor] = useState<'newer' | 'older' | null>(null);
  const [frozenNeighbor, setFrozenNeighbor] = useState<{
    anchored: boolean;
    points: HomeBalancePoint[];
  } | null>(null);
  const [chartClipped, setChartClipped] = useState(false);
  const balancesAnchored = unanchoredAccountId === null;
  const [startingBalanceAccountId, setStartingBalanceAccountId] = useState<string | null>(null);
  const chartDragStyle = useAnimatedStyle(() => ({ transform: [{ translateX: chartDragX.get() }] }));
  const neighborDragStyle = useAnimatedStyle(() => ({
    opacity: neighborOpacity.get(),
    transform: [{ translateX: chartDragX.get() - chartSlideDirection.get() * chartSlideWidth.get() }],
  }));
  const historyFirstXSV = useSharedValue(0);
  const historyLastXSV = useSharedValue(0);
  const [drawReady, setDrawReady] = useState(false);
  const [balanceSlotPlayId, setBalanceSlotPlayId] = useState(0);
  const [scrubSlotPlayId, setScrubSlotPlayId] = useState(0);
  const [scrubSlotText, setScrubSlotText] = useState('');
  /** After the one open roll finishes, show a static readout for the rest of the drag. */
  const [scrubSlotLive, setScrubSlotLive] = useState(false);
  const pointsRef = useRef(points);
  useEffect(() => {
    pointsRef.current = points;
  }, [points]);
  /** Enter timeline (another ~25% compress; same proportions / easing). */
  const HISTORY_DRAW_MS = 1139;
  const PROJECTION_DRAW_MS = 475;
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

  useLayoutEffect(() => {
    const first = historyPts[0]?.x ?? 0;
    const last = historyPts[historyCount - 1]?.x ?? first;
    historyFirstXSV.value = first;
    historyLastXSV.value = last;
  }, [historyCount, historyFirstXSV, historyLastXSV, historyPts, rangeKey, slot, viewport]);

  const drawKey = `${drawPlayId}:${historyPathLength}:${projectionPathLength}:${rangeKey}`;
  const [seenDrawKey, setSeenDrawKey] = useState(drawKey);
  if (drawKey !== seenDrawKey) {
    setSeenDrawKey(drawKey);
    if (drawPlayId <= 0 || historyPathLength <= 0) {
      setDrawReady(false);
      setBalanceSlotPlayId(0);
    } else if (swipeLanded) {
      setSwipeLanded(false);
      setDrawReady(false);
      setBalanceSlotPlayId(0);
    } else if (frozenScrubIndex === null) {
      setDrawReady(false);
      setBalanceSlotPlayId(0);
    }
  }

  useEffect(() => {
    if (swipeEntranceActiveRef.current) {
      chartSlidePendingRef.current = false;
      projectionProgress.value = 1;
      return;
    }
    if (drawPlayId <= 0 || historyPathLength <= 0) {
      chartSlidePendingRef.current = false;
      historyProgress.value = 0;
      projectionProgress.value = 0;
      chromeOpacity.value = 0;
      return;
    }
    if (frozenScrubIndexRef.current !== null) {
      debugHold('draw replay skipped — day detail holds the scrubbed point', frozenScrubIndexRef.current);
      historyProgress.value = 1;
      chromeOpacity.value = 1;
      return;
    }
    debugHold('draw replay', drawPlayId);
    historyProgress.value = 0;
    projectionProgress.value = 0;
    chromeOpacity.value = 0;

    const markReady = () => setDrawReady(true);
    const startBalanceSlot = () => setBalanceSlotPlayId((current) => current + 1);
    const hasProjection = projectionPathLength > 0;
    const projectionAt = Math.max(0, HISTORY_DRAW_MS - PROJECTION_LEAD_MS);

    historyProgress.value = withTiming(1, { duration: HISTORY_DRAW_MS, easing: LINE_EASE }, (finished) => {
      if (!finished) return;
      chromeOpacity.value = 1;
      runOnJS(startBalanceSlot)();
      if (!hasProjection) runOnJS(markReady)();
    });

    if (hasProjection) {
      projectionProgress.value = withDelay(
        projectionAt,
        withTiming(1, { duration: PROJECTION_DRAW_MS, easing: Easing.bezier(0.04, 0.0, 0.02, 1) }, (finished) => {
          if (finished) runOnJS(markReady)();
        }),
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- shared values are stable
  }, [drawPlayId, historyPathLength, projectionPathLength, rangeKey]);

  const revealSwipeDraw = () => {
    swipeEntranceActiveRef.current = false;
    setDrawReady(true);
    setBalanceSlotPlayId((current) => current + 1);
  };

  const historyLineProps = useAnimatedProps(() => {
    const progress = swipeDrawLive.get() === 1 ? neighborDrawProgress.get() : historyProgress.value;
    return { strokeDashoffset: historyPathLength * (1 - progress) };
  });
  const projectionMaskProps = useAnimatedProps(() => ({
    strokeDashoffset: projectionPathLength * (1 - projectionProgress.value),
  }));
  /** Fill tracks the same historyProgress clock as the line (1.139s / 0.04,0,0.02,1). */
  const areaClipProps = useAnimatedProps(() => {
    const first = historyFirstXSV.value;
    const last = historyLastXSV.value;
    const progress = swipeDrawLive.get() === 1 ? neighborDrawProgress.get() : historyProgress.value;
    const tipX = first + (last - first) * progress;
    return { width: Math.max(tipX + 2, 0) };
  });
  const chromeRevealProps = useAnimatedProps(() => ({
    opacity: chromeOpacity.value,
  }));
  const chromeRevealStyle = useAnimatedStyle(() => ({
    opacity: chromeOpacity.value,
  }));
  const scrubCrosshairProps = useAnimatedProps(() => ({
    x1: scrubX.get(),
    x2: scrubX.get(),
  }));
  const scrubDotProps = useAnimatedProps(() => ({
    cx: scrubX.get(),
    cy: scrubLineY.get(),
    opacity: chromeOpacity.value,
  }));
  const scrubPopoverPositionStyle = useAnimatedStyle(() => ({
    left: Math.min(Math.max(scrubX.get(), 56), Math.max(chartWidth - 56, 56)),
    // Grow upward from above the finger (never below the line) so tooltips never cover the touch.
    bottom: height - Math.min(scrubTouchY.get(), scrubLineY.get()) + 24,
  }));

  const [dayDetailPeriod, setDayDetailPeriod] = useState<string | null>(null);
  const [dayDetailReelId, setDayDetailReelId] = useState(0);
  const dayDetailReelDirection = useSharedValue(1);
  const showDayDetail = useCallback((period: string) => {
    setDayDetailReelId((id) => id + 1);
    setDayDetailPeriod(period);
  }, []);
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const dayDetailOpenTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cancelDayDetailOpenTimer = useCallback(() => {
    if (!dayDetailOpenTimerRef.current) return;
    clearTimeout(dayDetailOpenTimerRef.current);
    dayDetailOpenTimerRef.current = null;
  }, []);
  const openDayDetail = useCallback(
    (trigger: string) => {
      const index = scrubIndexRef.current ?? pointsRef.current.length - 1;
      const period =
        pointsRef.current[index]?.period ?? pointsRef.current[pointsRef.current.length - 1]?.period ?? asOfISO;
      const count = transactionsByDate.get(period)?.length ?? 0;
      debugHold(`open via ${trigger}`, period, count === 0 ? '(no transactions — showing empty state)' : `${count} tx`);
      const heldIndex = scrubIndexRef.current;
      const wasScrubbing = heldIndex !== null;
      if (heldIndex !== null) {
        frozenScrubIndexRef.current = heldIndex;
        setFrozenScrubIndex(heldIndex);
        debugHold('chart frozen at index', heldIndex);
      }
      scrubIndexRef.current = null;
      setScrubIndex(null);
      setScrubSlotPlayId(0);
      setScrubSlotText('');
      setScrubSlotLive(false);
      cancelDayDetailOpenTimer();
      if (wasScrubbing) {
        dayDetailOpenTimerRef.current = setTimeout(() => {
          dayDetailOpenTimerRef.current = null;
          showDayDetail(period);
        }, SCRUB_TOOLTIP_EXIT_MS);
        return;
      }
      showDayDetail(period);
    },
    [
      asOfISO,
      cancelDayDetailOpenTimer,
      setScrubSlotLive,
      setScrubSlotPlayId,
      setScrubSlotText,
      showDayDetail,
      transactionsByDate,
    ],
  );
  useEffect(() => cancelDayDetailOpenTimer, [cancelDayDetailOpenTimer]);
  const holdTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dayDetailFiredRef = useRef(false);
  const forceSensingRef = useRef(false);
  const cancelHoldTimer = useCallback(() => {
    if (!holdTimerRef.current) return;
    clearTimeout(holdTimerRef.current);
    holdTimerRef.current = null;
  }, []);
  /** Restarted on every snap to a new point, so scrubbing to a day and pausing opens it. */
  const restartHoldTimer = useCallback(() => {
    cancelHoldTimer();
    if (dayDetailFiredRef.current) return;
    holdTimerRef.current = setTimeout(() => {
      holdTimerRef.current = null;
      if (dayDetailFiredRef.current) return;
      dayDetailFiredRef.current = true;
      openDayDetail('hold');
    }, DAY_DETAIL_HOLD_MS);
  }, [cancelHoldTimer, openDayDetail]);
  useEffect(() => cancelHoldTimer, [cancelHoldTimer]);
  const handleChartTouchStart = (event: GestureResponderEvent) => {
    const force = event.nativeEvent.force ?? 0;
    forceSensingRef.current = Platform.OS === 'ios' && force > 0;
    debugHold('touch down', forceSensingRef.current ? `force sensing on (${force.toFixed(2)})` : 'no force sensing');
  };
  const handleChartTouchMove = (event: GestureResponderEvent) => {
    if (!forceSensingRef.current || dayDetailFiredRef.current || scrubIndexRef.current === null) return;
    const force = event.nativeEvent.force ?? 0;
    if (force < FIRM_PRESS_FORCE) return;
    dayDetailFiredRef.current = true;
    cancelHoldTimer();
    openDayDetail(`firm press (force ${force.toFixed(2)})`);
  };

  const applyScrub = useCallback(
    (x: number, y: number) => {
      const series = ptsRef.current;
      if (series.length === 0) return;
      if (frozenScrubIndexRef.current !== null) return;
      historyProgress.set(1);
      chromeOpacity.set(1);
      scrubTouchY.set(y);
      const next = nearestSeriesIndex(
        series.map((point) => point.x),
        x,
      );
      if (scrubIndexRef.current === next) return;
      const target = series[next]!;
      if (scrubIndexRef.current === null) {
        dayDetailFiredRef.current = false;
        scrubX.set(target.x);
        scrubLineY.set(target.y);
      } else {
        scrubX.set(withTiming(target.x, SCRUB_SNAP_TIMING));
        scrubLineY.set(withTiming(target.y, SCRUB_SNAP_TIMING));
      }
      scrubIndexRef.current = next;
      setScrubIndex(next);
      restartHoldTimer();
      const point = pointsRef.current[next];
      if (point) setScrubSlotText(formatScrubGBP(point.totalPence));
    },
    [chromeOpacity, historyProgress, restartHoldTimer, scrubLineY, scrubTouchY, scrubX],
  );

  const redrawHistoryFromIndex = useCallback(
    (releasedIndex: number | null) => {
      if (releasedIndex === null || historyPathLength <= 0) return;
      const series = ptsRef.current;
      const clamped = Math.min(releasedIndex, series.length - 1);
      if (clamped >= series.length - 1) return;
      const partial = linePathLength(series.slice(0, clamped + 1));
      historyProgress.set(Math.max(0, Math.min(partial / historyPathLength, 1)));
      historyProgress.set(
        withTiming(1, {
          duration: 350,
          easing: Easing.out(Easing.cubic),
        }),
      );
    },
    [historyPathLength, historyProgress],
  );

  const clearScrub = useCallback(() => {
    cancelHoldTimer();
    const releasedIndex = scrubIndexRef.current;
    scrubIndexRef.current = null;
    debugHold('scrub cleared', { releasedIndex, frozen: frozenScrubIndexRef.current });
    if (frozenScrubIndexRef.current === null) {
      redrawHistoryFromIndex(releasedIndex);
    }
    setScrubIndex(null);
    setScrubSlotPlayId(0);
    setScrubSlotText('');
    setScrubSlotLive(false);
  }, [cancelHoldTimer, redrawHistoryFromIndex, setScrubSlotLive, setScrubSlotPlayId, setScrubSlotText]);

  const closeDayDetail = useCallback(() => {
    const releasedIndex = frozenScrubIndexRef.current;
    debugHold('day detail closed, unfreezing from index', releasedIndex);
    frozenScrubIndexRef.current = null;
    setFrozenScrubIndex(null);
    setDayDetailPeriod(null);
    redrawHistoryFromIndex(releasedIndex);
  }, [redrawHistoryFromIndex]);
  const stepDayDetail = useCallback(
    (step: 1 | -1) => {
      const list = points;
      if (list.length <= 1 || !dayDetailPeriod) return;
      const currentIndex = list.findIndex((point) => point.period === dayDetailPeriod);
      if (currentIndex < 0) return;
      let targetIndex = currentIndex + step;
      while (targetIndex >= 0 && targetIndex < list.length) {
        if ((transactionsByDate.get(list[targetIndex]!.period)?.length ?? 0) > 0) break;
        targetIndex += step;
      }
      if (targetIndex < 0 || targetIndex >= list.length) {
        // Past the period's edge: wrap to the adjacent period with data (options are newest first).
        const currentOption = periodOptions.findIndex((option) =>
          sparkPeriodMatches(range, option.anchorMonth, anchorMonth),
        );
        const neighbour = currentOption < 0 ? undefined : periodOptions[currentOption - step];
        if (!neighbour) return;
        setDayDetailWrapStep(step);
        setDayDetailWrapFromKey(rangeKey);
        onSelectAnchor(neighbour.anchorMonth);
        return;
      }
      frozenScrubIndexRef.current = targetIndex;
      setFrozenScrubIndex(targetIndex);
      dayDetailReelDirection.set(step);
      showDayDetail(list[targetIndex]!.period);
    },
    [
      anchorMonth,
      dayDetailPeriod,
      dayDetailReelDirection,
      onSelectAnchor,
      periodOptions,
      points,
      range,
      rangeKey,
      showDayDetail,
      transactionsByDate,
    ],
  );
  if (dayDetailWrapStep !== null && dayDetailWrapFromKey !== null && rangeKey !== dayDetailWrapFromKey) {
    const step = dayDetailWrapStep;
    setDayDetailWrapStep(null);
    setDayDetailWrapFromKey(null);
    // Newer period lands on its first transaction day; older period lands on its last.
    const txIndexes = points
      .map((point, index) => ((transactionsByDate.get(point.period)?.length ?? 0) > 0 ? index : -1))
      .filter((index) => index >= 0);
    const targetIndex = step === 1 ? txIndexes[0] : txIndexes[txIndexes.length - 1];
    if (targetIndex !== undefined) {
      setFrozenScrubIndex(targetIndex);
      setDayDetailWrapReel(step);
      showDayDetail(points[targetIndex]!.period);
    }
  }
  useEffect(() => {
    frozenScrubIndexRef.current = frozenScrubIndex;
  }, [frozenScrubIndex]);
  useEffect(() => {
    if (dayDetailWrapReel === null) return;
    dayDetailReelDirection.set(dayDetailWrapReel);
  }, [dayDetailReelDirection, dayDetailWrapReel]);
  const dayDetailSwipeCommitted = useSharedValue(false);
  const dayDetailSwipeGesture = useMemo(() => {
    const commitSwipe = (translationX: number) => {
      if (dayDetailSwipeCommitted.get() || Math.abs(translationX) < PERIOD_DRAG_STEP_PX) return;
      dayDetailSwipeCommitted.set(true);
      // Swipe left = next (newer) transaction point; swipe right = previous (older) transaction point.
      stepDayDetail(translationX < 0 ? 1 : -1);
    };
    return Gesture.Pan()
      .activeOffsetX([-16, 16])
      .failOffsetY([-18, 18])
      .runOnJS(true)
      .onStart(() => {
        dayDetailSwipeCommitted.set(false);
      })
      // Gesture callbacks run on touch, after render.
      // eslint-disable-next-line react-hooks/refs
      .onUpdate((event) => commitSwipe(event.translationX))
      // eslint-disable-next-line react-hooks/refs
      .onEnd((event) => commitSwipe(event.translationX));
  }, [dayDetailSwipeCommitted, stepDayDetail]);
  const periodDragStartIndex = useSharedValue(0);
  const periodDragCommitted = useSharedValue(false);
  const periodReelDirection = useSharedValue(1);
  const [periodReelId, setPeriodReelId] = useState(0);
  const periodDragGestures = useMemo(() => {
    const activeIndex = () =>
      Math.max(
        periodOptions.findIndex((option) => sparkPeriodMatches(range, option.anchorMonth, anchorMonth)),
        0,
      );
    const targetOption = (translationX: number) => {
      const previousIndex = periodDragStartIndex.get();
      const target = previousIndex + (translationX > 0 ? 1 : -1);
      const nextOption = periodOptions[target];
      const previousOption = periodOptions[previousIndex];
      if (!nextOption || nextOption.label === previousOption?.label) return null;
      return { nextOption, previousIndex, target };
    };
    const showNeighbor = (side: 'newer' | 'older' | null) => {
      if (neighborSideRef.current === side) return;
      neighborSideRef.current = side;
      if (side) {
        neighborOpacity.set(1);
        neighborDrawProgress.set(1);
        const nextPoints = side === 'older' ? olderPoints : newerPoints;
        setFrozenNeighbor(
          nextPoints
            ? { anchored: side === 'older' ? olderAnchored : newerAnchored, points: nextPoints }
            : null,
        );
      } else {
        setFrozenNeighbor(null);
      }
      setSlideNeighbor(side);
    };
    const clearSlideChrome = (generation: number) => {
      if (generation !== slideGenerationRef.current) return;
      slideAnimatingRef.current = false;
      neighborOpacity.set(0);
      chartSlideDirection.set(0);
      showNeighbor(null);
      setChartClipped(false);
    };
    const settleChartDrag = () => {
      slideAnimatingRef.current = false;
      const settleGeneration = slideGenerationRef.current;
      chartDragX.set(
        withTiming(0, { duration: CHART_SLIDE_MS, easing: CHART_SLIDE_EASE }, (finished) => {
          if (!finished) return;
          runOnJS(clearSlideChrome)(settleGeneration);
        }),
      );
    };
    const followFinger = (translationX: number) => {
      if (periodDragCommitted.get() || slideAnimatingRef.current) return;
      const step = targetOption(translationX);
      // Follow the finger for the whole drag; rubber-band at the data edges.
      chartDragX.set(step ? translationX : translationX * CHART_EDGE_RESISTANCE);
      if (!step || translationX === 0) {
        chartSlideDirection.set(0);
        showNeighbor(null);
        return;
      }
      chartSlideDirection.set(translationX > 0 ? 1 : -1);
      showNeighbor(translationX > 0 ? 'older' : 'newer');
    };
    const finishDrag = (translationX: number) => {
      if (periodDragCommitted.get() || slideAnimatingRef.current) return;
      const step = targetOption(translationX);
      if (!step || Math.abs(translationX) < PERIOD_DRAG_STEP_PX) {
        settleChartDrag();
        return;
      }
      periodDragCommitted.set(true);
      slideAnimatingRef.current = true;
      const slide = translationX > 0 ? 1 : -1;
      chartSlideDirection.set(slide);
      showNeighbor(slide > 0 ? 'older' : 'newer');
      onPreviewAnchor(step.nextOption.anchorMonth);
      // Options are newest first: dragging left moves to newer periods.
      periodReelDirection.set(step.target < step.previousIndex ? 1 : -1);
      setPeriodReelId((id) => id + 1);
      setChartClipped(true);
      swipeDrawFinished.set(0);
      neighborDrawProgress.set(0);
      neighborDrawProgress.set(
        withTiming(1, { duration: HISTORY_DRAW_MS, easing: LINE_EASE }, (finished) => {
          if (!finished) return;
          swipeDrawFinished.set(1);
          if (swipeDrawLive.get() !== 1) return;
          swipeDrawLive.set(0);
          historyProgress.set(1);
          chromeOpacity.set(1);
          runOnJS(revealSwipeDraw)();
        }),
      );
      const landSwipe = () => {
        pendingSwipeLandRef.current = true;
        swipeEntranceActiveRef.current = true;
        setSwipeLanded(true);
        onSelectAnchor(step.nextOption.anchorMonth);
      };
      chartDragX.set(
        withTiming(slide * chartSlideWidth.get(), { duration: CHART_SLIDE_MS, easing: CHART_SLIDE_EASE }, (finished) => {
          if (!finished) return;
          runOnJS(landSwipe)();
        }),
      );
    };
    const buildStepGesture = () =>
      Gesture.Pan()
        .activeOffsetX([-PERIOD_DRAG_STEP_PX / 4, PERIOD_DRAG_STEP_PX / 4])
        .failOffsetY([-12, 12])
        .runOnJS(true)
        .onStart(() => {
          slideGenerationRef.current += 1;
          periodDragStartIndex.set(activeIndex());
          periodDragCommitted.set(false);
          slideAnimatingRef.current = false;
          setChartClipped(true);
        })
        .onUpdate((event) => followFinger(event.translationX))
        .onEnd((event) => finishDrag(event.translationX))
        .onFinalize(() => {
          if (!periodDragCommitted.get() && !slideAnimatingRef.current) settleChartDrag();
        });
    return {
      // Gesture callbacks run on touch, after render.
      // eslint-disable-next-line react-hooks/refs
      chart: buildStepGesture().onTouchesDown((event, manager) => {
        const touch = event.changedTouches[0];
        if (!touch || !isAboveChartLine(ptsRef.current, touch.x, touch.y)) manager.fail();
      }),
      // eslint-disable-next-line react-hooks/refs
      chip: buildStepGesture(),
      // eslint-disable-next-line react-hooks/refs
      dots: buildStepGesture(),
    };
  }, [
    anchorMonth,
    chartDragX,
    chartSlideDirection,
    chartSlideWidth,
    chromeOpacity,
    historyProgress,
    neighborDrawProgress,
    neighborOpacity,
    newerAnchored,
    newerPoints,
    olderAnchored,
    olderPoints,
    onPreviewAnchor,
    onSelectAnchor,
    periodDragCommitted,
    periodDragStartIndex,
    periodOptions,
    periodReelDirection,
    range,
    swipeDrawFinished,
    swipeDrawLive,
  ]);
  const periodDotIndex = Math.max(
    periodOptions.findIndex((option) => sparkPeriodMatches(range, option.anchorMonth, anchorMonth)),
    0,
  );
  const periodDotCount = Math.min(periodOptions.length, 5);
  // Options are newest first; dots read oldest → newest left to right.
  const periodActiveDot = carouselActiveDot(periodOptions.length - 1 - periodDotIndex, periodOptions.length);
  const scrubGesture = useMemo(
    () =>
      Gesture.Pan()
        .activeOffsetX([-HOLD_DEAD_ZONE_PX, HOLD_DEAD_ZONE_PX])
        .failOffsetY([-12, 12])
        // Keep RN touch events flowing during the scrub so firm-press force readings still arrive.
        .cancelsTouchesInView(false)
        .runOnJS(true)
        // Gesture callbacks run on touch, after render.
        // eslint-disable-next-line react-hooks/refs
        .onTouchesDown((event, manager) => {
          const touch = event.changedTouches[0];
          if (touch && isAboveChartLine(ptsRef.current, touch.x, touch.y)) manager.fail();
        })
        // eslint-disable-next-line react-hooks/refs
        .onBegin((event) => {
          if (isAboveChartLine(ptsRef.current, event.x, event.y)) return;
          applyScrub(event.x, event.y);
        })
        // eslint-disable-next-line react-hooks/refs
        .onUpdate((event) => applyScrub(event.x, event.y))
        // eslint-disable-next-line react-hooks/refs
        .onFinalize(() => clearScrub()),
    [applyScrub, clearScrub],
  );
  const chartGesture = useMemo(
    () => Gesture.Race(periodDragGestures.chart, scrubGesture),
    [periodDragGestures, scrubGesture],
  );
  const dayDetailTransactions = dayDetailPeriod ? (transactionsByDate.get(dayDetailPeriod) ?? []) : [];
  const dayDetailNet = dayDetailTransactions.reduce(
    (sum, tx) => sum + (tx.direction === 'in' ? Math.abs(tx.amount) : -Math.abs(tx.amount)),
    0,
  );
  const dayDetailEndBalance = dayDetailPeriod
    ? (points.find((point) => point.period === dayDetailPeriod)?.totalPence ?? null)
    : null;
  const dayDetailTxDays = useMemo(
    () => points.filter((point) => (transactionsByDate.get(point.period)?.length ?? 0) > 0),
    [points, transactionsByDate],
  );
  const dayDetailTxIndex = dayDetailPeriod
    ? dayDetailTxDays.findIndex((point) => point.period === dayDetailPeriod)
    : -1;
  const dayDetailDotCount = Math.min(dayDetailTxDays.length, 5);
  const dayDetailActiveDot = carouselActiveDot(dayDetailTxIndex, dayDetailTxDays.length);

  /**
   * One open settle per drag session: fire playId 1 immediately on open (SlotMachineNumber
   * mounts with playId 1 and rolls), then flip to a static live readout so later snaps
   * cannot remount digits and re-trigger the roll.
   */
  const [seenScrubbing, setSeenScrubbing] = useState(scrubbing);
  if (scrubbing !== seenScrubbing) {
    setSeenScrubbing(scrubbing);
    if (!scrubbing) {
      setScrubSlotPlayId(0);
      setScrubSlotLive(false);
    } else {
      setScrubSlotLive(false);
      setScrubSlotPlayId(1);
    }
  }

  const [seenRangeKey, setSeenRangeKey] = useState(rangeKey);
  if (rangeKey !== seenRangeKey) {
    setSeenRangeKey(rangeKey);
    setScrubIndex(null);
    setScrubSlotPlayId(0);
    setScrubSlotText('');
    setScrubSlotLive(false);
    setSeenScrubbing(false);
  }
  useEffect(() => {
    scrubIndexRef.current = null;
  }, [rangeKey]);
  useLayoutEffect(() => {
    chartSlideWidth.set(Math.max(viewport, 1));
  }, [chartSlideWidth, viewport]);
  useLayoutEffect(() => {
    if (!pendingSwipeLandRef.current) return;
    pendingSwipeLandRef.current = false;
    slideAnimatingRef.current = false;
    historyProgress.set(neighborDrawProgress.get());
    chartDragX.set(0);
    chartSlideDirection.set(0);
    neighborSideRef.current = null;
    setSlideNeighbor(null);
    setFrozenNeighbor(null);
    setChartClipped(false);
    if (swipeDrawFinished.get() === 1) {
      swipeDrawLive.set(0);
      historyProgress.set(1);
      chromeOpacity.set(1);
      queueMicrotask(revealSwipeDraw);
      return;
    }
    swipeDrawLive.set(1);
    chromeOpacity.set(0);
  }, [chartDragX, chartSlideDirection, chromeOpacity, historyProgress, neighborDrawProgress, rangeKey, swipeDrawFinished, swipeDrawLive]);

  return (
    <View style={styles.timeline}>
      <View style={styles.timelineHead}>
        <View style={styles.cardHead}>
          <View style={styles.titleRow}>
            <Ionicons color={colors.lavender} name="trending-up-outline" size={18} />
            <Text style={styles.sectionTitle}>Account balance</Text>
          </View>
          <View style={styles.sparkSegment}>
            <Reanimated.View pointerEvents="none" style={[styles.sparkSegmentIndicator, segmentIndicatorStyle]} />
            {sparkRanges.map((option, index) => {
              const active = range === option.id;
              return (
                <Pressable
                  key={option.id}
                  onLayout={(event) => {
                    const { width, x } = event.nativeEvent.layout;
                    setSegmentLayouts((current) => {
                      const previous = current[index];
                      if (previous && previous.width === width && previous.x === x) return current;
                      const next = current.slice();
                      next[index] = { width, x };
                      return next;
                    });
                  }}
                  onPress={() => onRangeChange(option.id)}
                  style={styles.sparkSegmentBtn}
                >
                  <Text style={[styles.chipText, active && styles.chipTextOn]}>{option.label}</Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      </View>
      <View style={styles.sparkControlsRow}>
        <View ref={periodChipRef} collapsable={false}>
          <GestureDetector gesture={periodDragGestures.chip}>
            <Pressable
              accessibilityHint="Drag left or right to change period"
              accessibilityLabel={`Select ${sparkRangeNoun(range)}`}
              onPress={openPeriodPicker}
              style={[styles.chip, styles.chipOn, styles.sparkNavChip]}
            >
              <PeriodReelLabel direction={periodReelDirection} label={windowLabel} reelId={periodReelId} />
              <Ionicons
                color={colors.pearl}
                name={periodPickerOpen ? 'chevron-up' : 'chevron-down'}
                size={13}
              />
            </Pressable>
          </GestureDetector>
        </View>
      </View>
      {points.length === 0 ? (
        <Text style={styles.sparkEmpty}>No balance data for {windowLabel}.</Text>
      ) : null}
      {points.length > 0 ? (
      <View collapsable={false} style={chartClipped && styles.sparkChartClip}>
      <GestureDetector gesture={chartGesture}>
      <View
        collapsable={false}
        onLayout={(event) => setViewport(event.nativeEvent.layout.width)}
        onTouchMove={handleChartTouchMove}
        onTouchStart={handleChartTouchStart}
        style={[styles.sparkChart, { height }]}
      >
      <Reanimated.View style={chartDragStyle}>
        <View
          collapsable={false}
          style={styles.sparkChart}
        >
          <Svg height={height} width={chartWidth}>
            <Defs>
              <LinearGradient id="homeBalanceFill" x1="0" x2="0" y1="0" y2="1">
                <Stop offset="0" stopColor={historyLineColor} stopOpacity="0.32" />
                <Stop offset="1" stopColor={historyLineColor} stopOpacity="0.04" />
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
                stroke={historyLineColor}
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
              <AnimatedLine
                animatedProps={scrubCrosshairProps}
                stroke={colors.pearl}
                strokeOpacity={0.18}
                strokeWidth={1}
                y1={pad.top}
                y2={chartBottom}
              />
            ) : null}
            {pts.length > 1 ? (
              <Circle
                cx={pts[0]!.x}
                cy={pts[0]!.y}
                fill={points[0]!.totalPence < 0 ? colors.coral : colors.violet}
                r={4}
                stroke={colors.card}
                strokeWidth={1.5}
              />
            ) : null}
            {activePt && scrubbing ? (
              <AnimatedCircle
                animatedProps={scrubDotProps}
                fill={activePoint?.projected ? colors.lavender : colors.violet}
                r={4}
                stroke={colors.card}
                strokeWidth={1.5}
              />
            ) : null}
            {activePt && !scrubbing ? (
              <AnimatedCircle
                animatedProps={chromeRevealProps}
                cx={activePt.x}
                cy={activePt.y}
                fill={activePoint?.projected ? colors.lavender : colors.violet}
                r={4}
                stroke={colors.card}
                strokeWidth={1.5}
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
                  {range === 'month'
                    ? `${Number(point.period.slice(8, 10))} ${formatMonthShort(point.period)}`
                    : formatMonthShort(point.period)}
                </SvgText>
              );
            })}
          </Svg>
          {pts.length > 1 && balancesAnchored ? (
            <View
              pointerEvents="none"
              style={[
                styles.balanceSlotLabel,
                {
                  left: pts[0]!.x,
                  top: pts[0]!.y > pad.top + 18 ? pts[0]!.y - 20 : pts[0]!.y + 8,
                },
              ]}
            >
              <Text
                style={[
                  styles.sparkStartLabel,
                  points[0]!.totalPence < 0 && styles.sparkStartLabelNegative,
                ]}
              >
                {formatScrubGBP(points[0]!.totalPence)}
              </Text>
            </View>
          ) : null}
          {activePt && activePoint && slicedIndex === null && balancesAnchored ? (
            <Reanimated.View
              pointerEvents="none"
              style={[
                styles.balanceSlotLabel,
                chromeRevealStyle,
                {
                  right: chartWidth - activePt.x,
                  top: activeLabelY - 14,
                  alignItems: 'flex-end',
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
          {scrubbing && activePt && activePoint ? (() => {
            const dayTransactions = transactionsByDate.get(activePoint.period) ?? [];
            return (
              <Reanimated.View
                entering={scrubPopoverEntering}
                exiting={scrubPopoverExiting}
                pointerEvents="none"
                style={[styles.scrubPopoverWrap, scrubPopoverPositionStyle]}
              >
                <View style={styles.scrubPopover}>
                  {dayTransactions.length > 0 ? (() => {
                    const dayNet = dayTransactions.reduce(
                      (sum, tx) => sum + (tx.direction === 'in' ? Math.abs(tx.amount) : -Math.abs(tx.amount)),
                      0,
                    );
                    return (
                      <View style={styles.scrubTxList}>
                        <View style={styles.scrubTxItem}>
                          <Text
                            style={[
                              styles.scrubTxAmount,
                              dayNet >= 0 ? styles.deltaUp : styles.deltaDown,
                            ]}
                          >
                            {dayNet >= 0 ? '+' : '-'}
                            {formatScrubGBP(Math.abs(dayNet))}
                          </Text>
                          <Text style={styles.scrubTxCaption}>
                            {dayTransactions.length}{' '}
                            {dayTransactions.length === 1 ? 'transaction' : 'transactions'}
                          </Text>
                        </View>
                      </View>
                    );
                  })() : null}
                  {!balancesAnchored ? null : scrubSlotLive || scrubSlotPlayId <= 0 ? (
                    <View style={styles.scrubPopoverValueRow}>
                      <Text
                        style={[
                          styles.scrubPopoverValue,
                          activePoint.totalPence < 0 && { color: colors.coral },
                        ]}
                      >
                        {scrubSlotText || formatScrubGBP(activePoint.totalPence)}
                      </Text>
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
                      style={{ alignSelf: 'flex-end' }}
                      text={scrubSlotText || formatScrubGBP(activePoint.totalPence)}
                    />
                  )}
                  <Text style={styles.scrubPopoverMeta}>{formatSparklineMonth(activePoint.period)}</Text>
                </View>
                <View style={styles.scrubPopoverCaretWrap}>
                  <View style={styles.scrubPopoverCaretBorder} />
                  <View style={styles.scrubPopoverCaret} />
                </View>
              </Reanimated.View>
            );
          })() : null}
        </View>
      </Reanimated.View>
      {slideNeighbor && (frozenNeighbor?.points ?? (slideNeighbor === 'older' ? olderPoints : newerPoints)) ? (
        <Reanimated.View pointerEvents="none" style={[styles.sparkChartNeighbor, neighborDragStyle]}>
          <PeriodChartPreview
            balancesAnchored={frozenNeighbor?.anchored ?? (slideNeighbor === 'older' ? olderAnchored : newerAnchored)}
            drawProgress={neighborDrawProgress}
            points={frozenNeighbor?.points ?? (slideNeighbor === 'older' ? olderPoints : newerPoints) ?? []}
            range={range}
            viewport={viewport}
          />
        </Reanimated.View>
      ) : null}
      </View>
      </GestureDetector>
      </View>
      ) : null}
      {periodDotCount > 1 ? (
        <GestureDetector gesture={periodDragGestures.dots}>
          <View
            accessibilityHint={`Swipe left or right to change ${sparkRangeNoun(range)}`}
            accessibilityLabel={`${sparkRangeNoun(range)[0]!.toUpperCase()}${sparkRangeNoun(range).slice(1)} navigation`}
            collapsable={false}
            style={[styles.dayDetailDots, styles.sparkMonthDots]}
          >
            <CarouselDots activeDot={periodActiveDot} count={periodDotCount} />
          </View>
        </GestureDetector>
      ) : null}
      {unanchoredAccountId ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => setStartingBalanceAccountId(unanchoredAccountId)}
          style={styles.sparkUnanchoredLink}
        >
          <Text style={styles.sparkUnanchoredText}>
            Showing changes only — set a starting balance to see real balances →
          </Text>
        </Pressable>
      ) : null}
      {startingBalanceAccountId ? (
        <StartingBalancePrompt
          accountId={startingBalanceAccountId}
          onClose={() => setStartingBalanceAccountId(null)}
        />
      ) : null}
      <Modal
        animationType="fade"
        onRequestClose={() => setPeriodPickerOpen(false)}
        statusBarTranslucent
        transparent
        visible={periodPickerOpen}
      >
        <View style={styles.periodPopoverRoot}>
          <Pressable
            accessibilityLabel="Close period picker"
            onPress={() => setPeriodPickerOpen(false)}
            style={StyleSheet.absoluteFill}
          />
          <View
            style={[
              styles.periodPopoverCard,
              periodPopoverRect
                ? {
                    left: Math.min(periodPopoverRect.x, Math.max(12, windowWidth - 192)),
                    top: Math.min(periodPopoverRect.y + periodPopoverRect.height + 6, Math.max(12, windowHeight - 280)),
                  }
                : { left: 20, top: 140 },
            ]}
          >
            <ScrollView showsVerticalScrollIndicator={false} style={styles.periodPickerList}>
              {periodOptions.map((option) => {
                const active = sparkPeriodMatches(range, option.anchorMonth, anchorMonth);
                return (
                  <Pressable
                    key={option.anchorMonth}
                    onPress={() => {
                      onSelectAnchor(option.anchorMonth);
                      setPeriodPickerOpen(false);
                    }}
                    style={[styles.periodPickerRow, active && styles.periodPickerRowOn]}
                  >
                    <Text style={[styles.periodPickerLabel, active && styles.periodPickerLabelOn]}>
                      {option.label}
                    </Text>
                    {active ? <Ionicons color={colors.lavender} name="checkmark" size={16} /> : null}
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        </View>
      </Modal>
      <Modal animationType="fade" onRequestClose={closeDayDetail} statusBarTranslucent transparent visible={dayDetailPeriod !== null}>
        <View style={styles.dayDetailRoot}>
          <Pressable
            accessibilityLabel="Close"
            onPress={closeDayDetail}
            style={[StyleSheet.absoluteFill, styles.dayDetailBackdrop]}
          />
          <GestureDetector gesture={dayDetailSwipeGesture}>
          <Reanimated.View
            layout={DAY_DETAIL_RESIZE}
            style={[
              styles.dayDetailCard,
              { maxHeight: Math.round(windowHeight * 0.7), width: Math.min(windowWidth - 48, 420) },
            ]}
          >
            <BlurView intensity={40} style={StyleSheet.absoluteFill} tint="systemThinMaterialDark" />
            <View style={[StyleSheet.absoluteFill, styles.dayDetailGlassScrim]} />
            <View style={styles.dayDetailHead}>
              <View style={{ flex: 1 }}>
                <Text style={styles.cardTitle}>{dayDetailPeriod ? formatSparklineMonth(dayDetailPeriod) : ''}</Text>
                <Text style={styles.dayDetailMeta}>
                  {dayDetailTransactions.length} {dayDetailTransactions.length === 1 ? 'transaction' : 'transactions'}
                </Text>
              </View>
              <Pressable accessibilityLabel="Close" hitSlop={10} onPress={closeDayDetail}>
                <Ionicons color={colors.muted} name="close" size={22} />
              </Pressable>
            </View>
            <ScrollView bounces={false} showsVerticalScrollIndicator={false}>
              {dayDetailTransactions.length === 0 ? (
                <Text style={styles.dayDetailMeta}>No transactions on this day.</Text>
              ) : null}
              {dayDetailTransactions.map((tx, index) => (
                <Reanimated.View
                  entering={FadeInDown.duration(WHERE_SPENDER_ENTER_MS)
                    .delay(index * WHERE_SPENDER_STAGGER_MS)
                    .withInitialValues({ opacity: 0, translateY: WHERE_SPENDER_RISE_Y })}
                  key={`${dayDetailReelId}-${tx.id}`}
                  style={[styles.dayDetailRow, index > 0 && styles.dayDetailRowDivider]}
                >
                  <IconBubble
                    name={
                      tx.isTransfer
                        ? 'swap-horizontal-outline'
                        : tx.direction === 'in'
                          ? 'arrow-down-circle-outline'
                          : iconForSpendLabel(tx.merchant)
                    }
                  />
                  <View style={{ flex: 1 }}>
                    <Text numberOfLines={1} style={styles.catLabel}>
                      {tx.merchant}
                    </Text>
                    <Text style={styles.catShare}>{tx.category}</Text>
                  </View>
                  <Text style={[styles.dayDetailAmount, tx.direction === 'in' ? styles.deltaUp : styles.deltaDown]}>
                    {tx.direction === 'in' ? '+' : '-'}
                    {formatScrubGBP(Math.abs(tx.amount))}
                  </Text>
                </Reanimated.View>
              ))}
            </ScrollView>
            <Reanimated.View layout={DAY_DETAIL_RESIZE} style={styles.dayDetailTotal}>
              <Text style={styles.dayDetailMeta}>Net for the day</Text>
              <View style={styles.dayDetailReelClip}>
                <DayDetailReelNumber
                  color={dayDetailNet >= 0 ? colors.mint : colors.coral}
                  direction={dayDetailReelDirection}
                  reelId={dayDetailReelId}
                  text={`${dayDetailNet >= 0 ? '+' : '-'}${formatScrubGBP(Math.abs(dayDetailNet))}`}
                />
              </View>
            </Reanimated.View>
            {dayDetailEndBalance !== null && balancesAnchored ? (
              <Reanimated.View layout={DAY_DETAIL_RESIZE} style={styles.dayDetailBalanceRow}>
                <Text style={styles.dayDetailMeta}>Balance</Text>
                <View style={styles.dayDetailReelClip}>
                  <DayDetailReelNumber
                    color={dayDetailEndBalance < 0 ? colors.coral : colors.pearl}
                    direction={dayDetailReelDirection}
                    reelId={dayDetailReelId}
                    text={formatScrubGBP(dayDetailEndBalance)}
                  />
                </View>
              </Reanimated.View>
            ) : null}
            {dayDetailDotCount > 1 ? (
              <Reanimated.View layout={DAY_DETAIL_RESIZE} pointerEvents="none" style={styles.dayDetailDots}>
                <CarouselDots activeDot={dayDetailActiveDot} count={dayDetailDotCount} />
              </Reanimated.View>
            ) : null}
          </Reanimated.View>
          </GestureDetector>
        </View>
      </Modal>
    </View>
  );
}

const DAY_DETAIL_HOLD_MS = 1000;
const DAY_DETAIL_RESIZE = LinearTransition.duration(240).easing(Easing.out(Easing.cubic));
const SCRUB_TOOLTIP_EXIT_MS = 170;
/** Normalised iOS touch force (force / maximumPossibleForce); ~0.15–0.3 is a normal touch. */
const FIRM_PRESS_FORCE = 0.6;
const HOLD_DEAD_ZONE_PX = 10;
const SCRUB_SNAP_TIMING = { duration: 180, easing: Easing.out(Easing.cubic) };
const PERIOD_DRAG_STEP_PX = 40;

function debugHold(...args: unknown[]) {
  if (__DEV__) console.log('[balance-hold-v2]', ...args);
}

const scrubCurrencyFormat = new Intl.NumberFormat('en-GB', {
  style: 'currency',
  currency: 'GBP',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

function formatScrubGBP(pence: number): string {
  return scrubCurrencyFormat.format(pence / 100);
}

function formatTotalsDetailGBP(pence: number): string {
  return formatGBP(roundHalfUpPounds(pence));
}

function formatTotalsDetailSignedGBP(pence: number, out: boolean): string {
  return `${out ? '-' : '+'}${formatTotalsDetailGBP(pence)}`;
}

type ChartPeriodTotalsCategory = {
  id: string;
  name: string;
  amountPence: number;
  count: number;
  transactions: Transaction[];
};

type ChartPeriodTotalsGroup = {
  id: string;
  name: string;
  amountPence: number;
  count: number;
  iconKind: AccountSourceKind;
  iconTitle: string;
  transactions: Transaction[];
  categories: ChartPeriodTotalsCategory[];
};

type ChartPeriodTotalsListRow =
  | { id: string; kind: 'category'; index: number; category: ChartPeriodTotalsCategory }
  | { id: string; kind: 'tx'; index: number; tx: Transaction };

const TOTALS_DETAIL_ROW_HEIGHT = 60;
const CHART_PERIOD_TOP_ROW_HEIGHT = 74;
const TOTALS_DETAIL_ENTER_STAGGER_MAX = 8;

function chartPeriodTopRankCaption(
  item: { share: number; visits: number },
  singleDate?: string,
): string {
  const percent = `${Math.round(item.share * 100)}%`;
  if (item.visits !== 1) return `${item.visits} transactions · ${percent}`;
  return singleDate ? `${formatDayMonth(singleDate)} · ${percent}` : percent;
}

function totalsDetailRowLayout(_data: ArrayLike<ChartPeriodTotalsListRow> | null | undefined, index: number) {
  const divider = index === 0 ? 0 : 1;
  return {
    index,
    length: TOTALS_DETAIL_ROW_HEIGHT + divider,
    offset: index === 0 ? 0 : TOTALS_DETAIL_ROW_HEIGHT + (index - 1) * (TOTALS_DETAIL_ROW_HEIGHT + 1),
  };
}

function totalsDetailGroupIdentity(
  tx: Transaction,
  ledger: Ledger,
): { id: string; name: string; iconKind: AccountSourceKind; iconTitle: string } {
  if (tx.accountId) {
    const account = ledger.accounts.find((item) => item.id === tx.accountId);
    if (account) {
      return {
        id: account.id,
        name: account.name,
        iconKind: 'bank',
        iconTitle: account.provider || account.name,
      };
    }
  }
  const document = ledger.documents.find((item) => item.id === tx.documentId);
  if (document) {
    return {
      id: `source:${document.id}`,
      name: document.summaryLabel || document.filename,
      iconKind: document.parserSource === 'manual' ? 'manual' : 'file',
      iconTitle: document.filename,
    };
  }
  const connection = ledger.connections.find((item) => item.id === tx.documentId);
  if (connection) {
    return {
      id: `source:${connection.id}`,
      name: connection.provider,
      iconKind: 'bank',
      iconTitle: connection.provider,
    };
  }
  return { id: 'other', name: 'Other', iconKind: 'file', iconTitle: 'Other' };
}

function totalsDetailCategoryIdentity(tx: Transaction): { id: string; name: string } {
  const merchant = tx.merchant.trim();
  if (merchant) return { id: merchant, name: merchant };
  return { id: tx.category, name: tx.category };
}

function groupTotalsDetailCategories(transactions: Transaction[]): ChartPeriodTotalsCategory[] {
  const categories = new Map<string, ChartPeriodTotalsCategory>();
  for (const tx of transactions) {
    const identity = totalsDetailCategoryIdentity(tx);
    const existing = categories.get(identity.id);
    if (existing) {
      existing.transactions.push(tx);
      existing.amountPence += Math.abs(tx.amount);
      existing.count += 1;
    } else {
      categories.set(identity.id, {
        id: identity.id,
        name: identity.name,
        amountPence: Math.abs(tx.amount),
        count: 1,
        transactions: [tx],
      });
    }
  }
  const byLargestAmount = (left: Transaction, right: Transaction) =>
    Math.abs(right.amount) - Math.abs(left.amount) ||
    right.date.localeCompare(left.date) ||
    left.merchant.localeCompare(right.merchant);
  return [...categories.values()]
    .map((category) => ({
      ...category,
      transactions: [...category.transactions].sort(byLargestAmount),
    }))
    .sort((left, right) => right.amountPence - left.amountPence || left.name.localeCompare(right.name));
}

function groupTotalsDetailTxs(transactions: Transaction[], ledger: Ledger): ChartPeriodTotalsGroup[] {
  const groups = new Map<string, Omit<ChartPeriodTotalsGroup, 'categories'>>();
  for (const tx of transactions) {
    const identity = totalsDetailGroupIdentity(tx, ledger);
    const existing = groups.get(identity.id);
    if (existing) {
      existing.transactions.push(tx);
      existing.amountPence += Math.abs(tx.amount);
      existing.count += 1;
    } else {
      groups.set(identity.id, {
        id: identity.id,
        name: identity.name,
        amountPence: Math.abs(tx.amount),
        count: 1,
        iconKind: identity.iconKind,
        iconTitle: identity.iconTitle,
        transactions: [tx],
      });
    }
  }
  const byLargestAmount = (left: Transaction, right: Transaction) =>
    Math.abs(right.amount) - Math.abs(left.amount) ||
    right.date.localeCompare(left.date) ||
    left.merchant.localeCompare(right.merchant);
  return [...groups.values()]
    .map((group) => {
      const sorted = [...group.transactions].sort(byLargestAmount);
      return {
        ...group,
        transactions: sorted,
        categories: groupTotalsDetailCategories(sorted),
      };
    })
    .sort((left, right) => right.amountPence - left.amountPence || left.name.localeCompare(right.name));
}

function totalsDetailRowsForGroup(
  group: ChartPeriodTotalsGroup,
  expandedCategories: Record<string, boolean>,
): ChartPeriodTotalsListRow[] {
  const rows: ChartPeriodTotalsListRow[] = [];
  const expandedCategory = group.categories.find((category) => expandedCategories[`${group.id}:${category.id}`]);
  if (expandedCategory) {
    expandedCategory.transactions.forEach((tx, txIndex) => {
      rows.push({ id: `tx:${tx.id}`, kind: 'tx', index: txIndex, tx });
    });
    return rows;
  }
  group.categories.forEach((category, categoryIndex) => {
    if (category.count === 1) {
      const tx = category.transactions[0];
      if (tx) rows.push({ id: `tx:${tx.id}`, kind: 'tx', index: categoryIndex, tx });
      return;
    }
    rows.push({
      id: `category:${group.id}:${category.id}`,
      kind: 'category',
      index: categoryIndex,
      category,
    });
  });
  return rows;
}

function TotalsDetailGroupHeader({
  expanded,
  first,
  group,
  inTitle,
  onPress,
  out,
}: {
  expanded: boolean;
  first: boolean;
  group: ChartPeriodTotalsGroup;
  inTitle?: boolean;
  onPress: () => void;
  out: boolean;
}) {
  return (
    <HighlightPressable
      accessibilityRole="button"
      accessibilityState={{ expanded }}
      onPress={onPress}
      style={[styles.dayDetailRow, !first && styles.dayDetailRowDivider, inTitle && styles.totalsDetailTitleRow]}
    >
      {expanded ? (
        <Pressable accessibilityLabel="Back" hitSlop={10} onPress={onPress}>
          <Ionicons color={colors.muted} name="chevron-back" size={22} />
        </Pressable>
      ) : null}
      <AccountSourceIcon
        item={{
          id: group.id,
          kind: group.iconKind,
          title: group.iconTitle,
          subtitle: '',
        }}
      />
      <View style={{ flex: 1 }}>
        <Text numberOfLines={1} style={styles.catLabel}>
          {group.name}
        </Text>
        <Text style={styles.totalsDetailCategoryCount}>
          {group.count} {group.count === 1 ? 'transaction' : 'transactions'}
        </Text>
      </View>
      {expanded ? null : (
        <Text style={[styles.dayDetailAmount, out ? styles.deltaDown : styles.deltaUp]}>
          {formatTotalsDetailSignedGBP(group.amountPence, out)}
        </Text>
      )}
    </HighlightPressable>
  );
}

function TotalsDetailCategoryHeader({
  category,
  entering,
  expanded,
  first,
  inTitle,
  index,
  onPress,
  out,
}: {
  category: ChartPeriodTotalsCategory;
  entering?: ReturnType<typeof cardEntering>;
  expanded: boolean;
  first?: boolean;
  inTitle?: boolean;
  index: number;
  onPress: () => void;
  out: boolean;
}) {
  return (
    <Reanimated.View entering={entering ?? (inTitle ? cardEntering(index) : undefined)} layout={DAY_DETAIL_RESIZE}>
      <HighlightPressable
        accessibilityRole="button"
        accessibilityState={{ expanded }}
        onPress={onPress}
        style={[
          styles.dayDetailRow,
          !first && styles.dayDetailRowDivider,
          inTitle && styles.totalsDetailTitleRow,
        ]}
      >
        {expanded ? (
          <Pressable accessibilityLabel="Back" hitSlop={10} onPress={onPress}>
            <Ionicons color={colors.muted} name="chevron-back" size={22} />
          </Pressable>
        ) : null}
        <IconBubble name={iconForGroupedCategory()} />
        <View style={{ flex: 1 }}>
          <Text numberOfLines={1} style={styles.catLabel}>
            {category.name}
          </Text>
          <Text style={styles.totalsDetailCategoryCount}>
            {category.count} {category.count === 1 ? 'transaction' : 'transactions'}
          </Text>
        </View>
        {expanded ? null : (
          <Text style={[styles.dayDetailAmount, out ? styles.deltaDown : styles.deltaUp]}>
            {formatTotalsDetailSignedGBP(category.amountPence, out)}
          </Text>
        )}
      </HighlightPressable>
    </Reanimated.View>
  );
}

function TotalsDetailStatementHeader({
  detail,
  onPress,
}: {
  detail: CardStatementDetail;
  onPress: () => void;
}) {
  const title = detail.card?.name ?? 'American Express';
  const count = detail.transactions.length;
  const period =
    detail.cycle != null ? `${formatDayMonth(detail.cycle.start)} – ${formatDayMonth(detail.cycle.end)}` : 'Statement';
  return (
    <HighlightPressable
      accessibilityRole="button"
      onPress={onPress}
      style={[styles.dayDetailRow, styles.totalsDetailTitleRow]}
    >
      <Pressable accessibilityLabel="Back" hitSlop={10} onPress={onPress}>
        <Ionicons color={colors.muted} name="chevron-back" size={22} />
      </Pressable>
      <AccountSourceIcon
        item={{
          id: detail.card?.id ?? 'amex',
          kind: 'bank',
          title: detail.card?.provider || 'American Express',
          subtitle: '',
        }}
      />
      <View style={{ flex: 1 }}>
        <Text numberOfLines={1} style={styles.catLabel}>
          {title}
        </Text>
        <Text style={styles.totalsDetailCategoryCount}>
          {period} · {count} {count === 1 ? 'transaction' : 'transactions'}
        </Text>
      </View>
    </HighlightPressable>
  );
}

function TotalsDetailTxRow({
  entering,
  first,
  index,
  onPress,
  share,
  shareColor,
  sourceLabel,
  statementCount,
  tx,
}: {
  entering?: ReturnType<typeof cardEntering>;
  first?: boolean;
  index: number;
  onPress?: () => void;
  share?: number;
  shareColor?: string;
  sourceLabel?: string;
  statementCount?: number;
  tx: Transaction;
}) {
  const drillDown = Boolean(onPress);
  const layersIcon = drillDown;
  const countLabel =
    statementCount === undefined
      ? null
      : `${statementCount} ${statementCount === 1 ? 'transaction' : 'transactions'}`;
  const caption =
    drillDown && countLabel
      ? `${formatDayMonth(tx.date)} · ${countLabel}`
      : `${formatDayMonth(tx.date)} · ${sourceLabel ?? tx.category}`;
  const sharePercent = share == null ? null : Math.round(share * 100);
  const iconName = layersIcon
    ? iconForGroupedCategory()
    : tx.direction === 'in'
      ? 'arrow-down-circle-outline'
      : iconForSpendLabel(tx.merchant);
  const amount = (
    <Text style={[styles.dayDetailAmount, tx.direction === 'in' ? styles.deltaUp : styles.deltaDown]}>
      {tx.direction === 'in' ? '+' : '-'}
      {formatTotalsDetailGBP(Math.abs(tx.amount))}
    </Text>
  );
  const row =
    sharePercent == null ? (
      <View style={[styles.dayDetailRow, !first && styles.dayDetailRowDivider]}>
        <IconBubble name={iconName} />
        <View style={{ flex: 1 }}>
          <Text numberOfLines={1} style={styles.catLabel}>
            {tx.merchant}
          </Text>
          <Text numberOfLines={1} style={drillDown ? styles.totalsDetailCategoryCount : styles.catShare}>
            {caption}
          </Text>
        </View>
        {amount}
      </View>
    ) : (
      <View style={[styles.chartPeriodTopRow, !first && styles.dayDetailRowDivider]}>
        <IconBubble name={iconName} />
        <View style={styles.chartPeriodTopRowBody}>
          <View style={styles.chartPeriodTopRowTop}>
            <View style={{ flex: 1 }}>
              <Text numberOfLines={1} style={styles.catLabel}>
                {tx.merchant}
              </Text>
              <Text numberOfLines={1} style={styles.catShare}>
                {caption} · {sharePercent}%
              </Text>
            </View>
            {amount}
          </View>
          <View style={styles.track}>
            <View style={[styles.fill, { backgroundColor: shareColor, width: `${sharePercent}%` }]} />
          </View>
        </View>
      </View>
    );
  return (
    <Reanimated.View entering={entering} layout={DAY_DETAIL_RESIZE}>
      {onPress ? (
        <HighlightPressable accessibilityRole="button" onPress={onPress}>
          {row}
        </HighlightPressable>
      ) : (
        row
      )}
    </Reanimated.View>
  );
}

function groupTransactionsByDate(transactions: Transaction[]): Map<string, Transaction[]> {
  const byDate = new Map<string, Transaction[]>();
  for (const tx of transactions) {
    const list = byDate.get(tx.date);
    if (list) list.push(tx);
    else byDate.set(tx.date, [tx]);
  }
  return byDate;
}

function formatSparklineMonth(period: string): string {
  const year = period.slice(0, 4);
  if (period.length >= 10) {
    const day = Number(period.slice(8, 10));
    return `${day} ${formatMonthShort(period)} ${year}`;
  }
  return `${formatMonthShort(period)} ${year}`;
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

/** Numerical arc length of the cubic Bezier path produced by linePath. */
function linePathLength(points: { x: number; y: number }[], tension = 1.15): number {
  if (points.length < 2) return 0;
  if (points.length === 2) {
    return Math.hypot(points[1]!.x - points[0]!.x, points[1]!.y - points[0]!.y);
  }

  const steps = 16;
  let total = 0;
  for (let i = 0; i < points.length - 1; i += 1) {
    const p0 = points[i === 0 ? 0 : i - 1]!;
    const p1 = points[i]!;
    const p2 = points[i + 1]!;
    const p3 = points[i + 2] ?? p2;
    const cp1x = p1.x + ((p2.x - p0.x) / 6) * tension;
    const cp1y = p1.y + ((p2.y - p0.y) / 6) * tension;
    const cp2x = p2.x - ((p3.x - p1.x) / 6) * tension;
    const cp2y = p2.y - ((p3.y - p1.y) / 6) * tension;

    let prevX = p1.x;
    let prevY = p1.y;
    for (let s = 1; s <= steps; s += 1) {
      const t = s / steps;
      const mt = 1 - t;
      const x =
        mt * mt * mt * p1.x +
        3 * mt * mt * t * cp1x +
        3 * mt * t * t * cp2x +
        t * t * t * p2.x;
      const y =
        mt * mt * mt * p1.y +
        3 * mt * mt * t * cp1y +
        3 * mt * t * t * cp2y +
        t * t * t * p2.y;
      total += Math.hypot(x - prevX, y - prevY);
      prevX = x;
      prevY = y;
    }
  }
  return total;
}

function areaPath(points: { x: number; y: number }[], baseline: number): string {
  if (points.length === 0) return '';
  const line = linePath(points);
  const first = points[0]!;
  const last = points[points.length - 1]!;
  return `${line} L${last.x},${baseline} L${first.x},${baseline} Z`;
}

const PERIOD_REEL_TRAVEL_PX = 24;
const PERIOD_REEL_SPRING = { dampingRatio: 0.85, duration: 220 };
const DAY_DETAIL_SPIN_MS = 420;
const DAY_DETAIL_SPIN_STAGGER_MS = 22;
const DAY_DETAIL_SPIN_EASE = Easing.bezier(0.215, 0.61, 0.355, 1);

const CHART_SLIDE_MS = 320;
/** Extra delay before the incoming line draws in on dot-strip swipes, so it begins once the chart has entered view. */
const CHART_SLIDE_EASE = Easing.out(Easing.cubic);
const LINE_EASE = Easing.bezier(0.04, 0.0, 0.02, 1);
/** Fraction of finger travel the chart follows when there is no period to swipe to. */
const CHART_EDGE_RESISTANCE = 0.3;

function periodReelEntering(direction: SharedValue<number>) {
  return () => {
    'worklet';
    return {
      initialValues: { transform: [{ translateY: direction.get() * PERIOD_REEL_TRAVEL_PX }] },
      animations: { transform: [{ translateY: withSpring(0, PERIOD_REEL_SPRING) }] },
    };
  };
}

function periodReelExiting(direction: SharedValue<number>) {
  return () => {
    'worklet';
    return {
      initialValues: { transform: [{ translateY: 0 }] },
      animations: {
        transform: [{ translateY: withSpring(-direction.get() * PERIOD_REEL_TRAVEL_PX, PERIOD_REEL_SPRING) }],
      },
    };
  };
}

/** Summary amount that slides in like `PeriodReelLabel` while each digit spins like a slot reel. */
/** Index of the highlighted dot in a max-5 Instagram-style strip for `index` of `total` items. */
function carouselActiveDot(index: number, total: number): number {
  if (index < 0 || total <= 1) return 0;
  if (total <= 5) return index;
  if (index <= 1) return index;
  if (index === total - 1) return 4;
  if (index === total - 2) return 3;
  return 2;
}

function CarouselDots({ activeDot, count }: { activeDot: number; count: number }) {
  return (
    <>
      {Array.from({ length: count }, (_, index) => {
        const distance = Math.abs(index - activeDot);
        return (
          <View
            key={index}
            style={[
              styles.dayDetailDot,
              distance === 0 && styles.dayDetailDotActive,
              distance >= 2 && styles.dayDetailDotOuter,
            ]}
          />
        );
      })}
    </>
  );
}

function DayDetailReelNumber({
  color,
  direction,
  reelId,
  text,
}: {
  color: string;
  direction: SharedValue<number>;
  reelId: number;
  text: string;
}) {
  return (
    <Reanimated.View entering={reelId > 0 ? periodReelEntering(direction) : undefined} key={reelId}>
      <SlotMachineNumber
        color={color}
        durationMs={DAY_DETAIL_SPIN_MS}
        easing={DAY_DETAIL_SPIN_EASE}
        fontFamily={fonts.semibold}
        fontSize={20}
        playId={Math.max(reelId, 1)}
        spins={1}
        staggerMs={DAY_DETAIL_SPIN_STAGGER_MS}
        text={text}
      />
    </Reanimated.View>
  );
}

const SPARK_RANGES: { id: SparklineRange; label: string }[] = [
  { id: 'month', label: 'M' },
  { id: 'quarter', label: 'Q' },
  { id: 'year', label: 'Y' },
];

/** Same M/Q/Y control as the balance chart, including the sliding selection highlight. */
function SparkRangeSegment({
  onRangeChange,
  range,
}: {
  onRangeChange: (range: SparklineRange) => void;
  range: SparklineRange;
}) {
  const rangeIndex = Math.max(
    SPARK_RANGES.findIndex((option) => option.id === range),
    0,
  );
  const [segmentLayouts, setSegmentLayouts] = useState<{ width: number; x: number }[]>([]);
  const segmentIndicatorX = useSharedValue(0);
  const segmentIndicatorW = useSharedValue(0);
  const segmentIndicatorReadyRef = useRef(false);
  const segmentIndicatorStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: segmentIndicatorX.get() }],
    width: segmentIndicatorW.get(),
  }));
  useEffect(() => {
    const layout = segmentLayouts[rangeIndex];
    if (!layout) return;
    if (!segmentIndicatorReadyRef.current) {
      segmentIndicatorX.set(layout.x);
      segmentIndicatorW.set(layout.width);
      segmentIndicatorReadyRef.current = true;
      return;
    }
    segmentIndicatorX.set(withTiming(layout.x, { duration: 200, easing: Easing.out(Easing.poly(5)) }));
    segmentIndicatorW.set(withTiming(layout.width, { duration: 200, easing: Easing.out(Easing.poly(5)) }));
  }, [rangeIndex, segmentIndicatorW, segmentIndicatorX, segmentLayouts]);

  return (
    <View style={styles.sparkSegment}>
      <Reanimated.View pointerEvents="none" style={[styles.sparkSegmentIndicator, segmentIndicatorStyle]} />
      {SPARK_RANGES.map((option, index) => {
        const active = range === option.id;
        return (
          <Pressable
            key={option.id}
            onLayout={(event) => {
              const { width, x } = event.nativeEvent.layout;
              setSegmentLayouts((current) => {
                const previous = current[index];
                if (previous && previous.width === width && previous.x === x) return current;
                const next = current.slice();
                next[index] = { width, x };
                return next;
              });
            }}
            onPress={() => onRangeChange(option.id)}
            style={styles.sparkSegmentBtn}
          >
            <Text style={[styles.chipText, active && styles.chipTextOn]}>{option.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Same period chip as the balance chart: tap opens the picker, drag steps one period. */
function PeriodSelectChip({
  anchorMonth,
  onSelectAnchor,
  periodOptions,
  range,
  windowLabel,
}: {
  anchorMonth: string;
  onSelectAnchor: (anchorMonth: string) => void;
  periodOptions: { anchorMonth: string; label: string }[];
  range: SparklineRange;
  windowLabel: string;
}) {
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const periodChipRef = useRef<View>(null);
  const [periodPickerOpen, setPeriodPickerOpen] = useState(false);
  const [periodPopoverRect, setPeriodPopoverRect] = useState<{
    x: number;
    y: number;
    width: number;
    height: number;
  } | null>(null);
  const periodDragStartIndex = useSharedValue(0);
  const periodDragCommitted = useSharedValue(false);
  const periodReelDirection = useSharedValue(1);
  const [periodReelId, setPeriodReelId] = useState(0);
  const openPeriodPicker = () => {
    const node = periodChipRef.current;
    if (node) {
      node.measureInWindow((x, y, width, height) => {
        setPeriodPopoverRect({ x, y, width, height });
        setPeriodPickerOpen(true);
      });
      return;
    }
    setPeriodPickerOpen(true);
  };
  const dragGesture = useMemo(() => {
    const activeIndex = () =>
      Math.max(
        periodOptions.findIndex((option) => sparkPeriodMatches(range, option.anchorMonth, anchorMonth)),
        0,
      );
    const targetOption = (translationX: number) => {
      const previousIndex = periodDragStartIndex.get();
      const target = previousIndex + (translationX > 0 ? 1 : -1);
      const nextOption = periodOptions[target];
      const previousOption = periodOptions[previousIndex];
      if (!nextOption || nextOption.label === previousOption?.label) return null;
      return { nextOption, previousIndex, target };
    };
    return Gesture.Pan()
      .activeOffsetX([-PERIOD_DRAG_STEP_PX / 4, PERIOD_DRAG_STEP_PX / 4])
      .failOffsetY([-12, 12])
      .runOnJS(true)
      .onStart(() => {
        periodDragStartIndex.set(activeIndex());
        periodDragCommitted.set(false);
      })
      .onEnd((event) => {
        if (periodDragCommitted.get()) return;
        const step = targetOption(event.translationX);
        if (!step || Math.abs(event.translationX) < PERIOD_DRAG_STEP_PX) return;
        periodDragCommitted.set(true);
        periodReelDirection.set(step.target < step.previousIndex ? 1 : -1);
        setPeriodReelId((id) => id + 1);
        onSelectAnchor(step.nextOption.anchorMonth);
      });
  }, [
    anchorMonth,
    onSelectAnchor,
    periodDragCommitted,
    periodDragStartIndex,
    periodOptions,
    periodReelDirection,
    range,
  ]);

  return (
    <View collapsable={false}>
      <View ref={periodChipRef} collapsable={false}>
        <GestureDetector gesture={dragGesture}>
          <Pressable
            accessibilityHint="Drag left or right to change period"
            accessibilityLabel={`Select ${sparkRangeNoun(range)}`}
            onPress={openPeriodPicker}
            style={[styles.chip, styles.chipOn, styles.sparkNavChip]}
          >
            <PeriodReelLabel direction={periodReelDirection} label={windowLabel} reelId={periodReelId} />
            <Ionicons color={colors.pearl} name={periodPickerOpen ? 'chevron-up' : 'chevron-down'} size={13} />
          </Pressable>
        </GestureDetector>
      </View>
      <Modal
        animationType="fade"
        onRequestClose={() => setPeriodPickerOpen(false)}
        statusBarTranslucent
        transparent
        visible={periodPickerOpen}
      >
        <View style={styles.periodPopoverRoot}>
          <Pressable
            accessibilityLabel="Close period picker"
            onPress={() => setPeriodPickerOpen(false)}
            style={StyleSheet.absoluteFill}
          />
          <View
            style={[
              styles.periodPopoverCard,
              periodPopoverRect
                ? {
                    left: Math.min(periodPopoverRect.x, Math.max(12, windowWidth - 192)),
                    top: Math.min(periodPopoverRect.y + periodPopoverRect.height + 6, Math.max(12, windowHeight - 280)),
                  }
                : { left: 20, top: 140 },
            ]}
          >
            <ScrollView showsVerticalScrollIndicator={false} style={styles.periodPickerList}>
              {periodOptions.map((option) => {
                const active = sparkPeriodMatches(range, option.anchorMonth, anchorMonth);
                return (
                  <Pressable
                    key={option.anchorMonth}
                    onPress={() => {
                      onSelectAnchor(option.anchorMonth);
                      setPeriodPickerOpen(false);
                    }}
                    style={[styles.periodPickerRow, active && styles.periodPickerRowOn]}
                  >
                    <Text style={[styles.periodPickerLabel, active && styles.periodPickerLabelOn]}>{option.label}</Text>
                    {active ? <Ionicons color={colors.lavender} name="checkmark" size={16} /> : null}
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
}

/** Label that spins vertically like a slot reel once per `reelId` change. */
function PeriodReelLabel({
  direction,
  label,
  reelId,
  style,
}: {
  direction: SharedValue<number>;
  label: string;
  reelId: number;
  style?: StyleProp<TextStyle>;
}) {
  return (
    <View>
      <Reanimated.Text
        entering={reelId > 0 ? periodReelEntering(direction) : undefined}
        exiting={periodReelExiting(direction)}
        key={reelId}
        numberOfLines={1}
        style={style ?? [styles.chipText, styles.chipTextOn]}
      >
        {label}
      </Reanimated.Text>
    </View>
  );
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
        <HighlightPressable
          accessibilityLabel={infoLabel}
          accessibilityRole="button"
          onPress={onInfo}
          style={titleIconButtonStyle}
        >
          <Ionicons color={colors.muted} name="information-circle-outline" size={20} />
        </HighlightPressable>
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
  onPress,
}: {
  label: string;
  amount: number;
  color: string;
  delta?: number;
  signed?: boolean;
  size?: 'primary' | 'secondary';
  slotPlayId?: number;
  period?: Granularity;
  onPress?: () => void;
}) {
  const prefix = signed ? (amount > 0 ? '+' : amount < 0 ? '−' : '') : '';
  const amountText = `${prefix}${formatGBP(Math.abs(amount))}`;
  const fontSize = size === 'secondary' ? 28 : 36;
  const unit = periodSuffix(period);
  const pressScale = useSharedValue(1);
  const pressStyle = useAnimatedStyle(() => ({ transform: [{ scale: pressScale.get() }] }));
  const pulseNumber = () => {
    pressScale.set(
      withSequence(
        withTiming(0.96, { duration: 70, easing: Easing.out(Easing.quad) }),
        withSpring(1, { damping: 14, stiffness: 340, mass: 0.4 }),
      ),
    );
  };
  const figure = (
    <View style={onPress ? styles.plainFigureBody : styles.plainFigure}>
      <Text style={styles.plainLead}>{label}</Text>
      {slotPlayId !== undefined ? (
        <Reanimated.View style={onPress ? pressStyle : undefined}>
          <SlotMachineNumber
            color={color}
            durationMs={AVERAGES_SLOT_MS}
            easing={AVERAGES_SLOT_EASE}
            fitToWidth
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
        </Reanimated.View>
      ) : (
        <View style={styles.plainAmountRow}>
          <Text
            style={[styles.plainAmount, styles.plainAmountFit, size === 'secondary' && styles.plainAmountSecondary, { color }]}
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
  if (!onPress) return figure;
  return (
    <Pressable
      accessibilityHint={`Tap to see the transactions in ${label}`}
      onPress={onPress}
      onPressIn={pulseNumber}
      style={styles.plainFigure}
    >
      {figure}
    </Pressable>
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
  const recalculatingRef = useRef(recalculating);
  const hasGoneOffscreenRef = useRef(false);
  const [hasGoneOffscreen, setHasGoneOffscreen] = useState(false);
  useEffect(() => {
    onSettledRef.current = onSettled;
    recalculatingRef.current = recalculating;
  }, [onSettled, recalculating]);

  if (offscreen && playId > 0 && !hasGoneOffscreen) {
    setHasGoneOffscreen(true);
  }

  const [seenPlayId, setSeenPlayId] = useState(playId);
  if (playId !== seenPlayId) {
    setSeenPlayId(playId);
    const isReentry = playId > 0 && hasGoneOffscreen && !recalculating;
    if (!isReentry) {
      setDisplayScore(0);
      if (playId <= 0 || !recalculating) setChromeReady(false);
    }
  }

  // Park at 80% while completely offscreen (after first entrance) so re-entry starts there with no flash.
  useEffect(() => {
    if (!offscreen || playId <= 0) return;
    hasGoneOffscreenRef.current = true;
    progress.set(target * 0.8);
  }, [offscreen, playId, progress, target]);

  useEffect(() => {
    if (playId <= 0) {
      progress.set(0);
      revealOpacity.value = 0;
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
    if (!keepChrome) {
      revealOpacity.value = 0;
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
  sparkControlsRow: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  sparkSegment: {
    backgroundColor: colors.card,
    borderColor: colors.hairline,
    borderRadius: 10,
    borderWidth: 1,
    flexDirection: 'row',
    padding: 2,
  },
  sparkSegmentBtn: {
    alignItems: 'center',
    borderColor: 'transparent',
    borderRadius: 8,
    borderWidth: 1,
    minWidth: 32,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  sparkSegmentIndicator: {
    backgroundColor: colors.inset,
    borderColor: colors.violet,
    borderRadius: 8,
    borderWidth: 1,
    bottom: 2,
    left: 0,
    position: 'absolute',
    top: 2,
  },
  sparkNavChip: { alignItems: 'center', flexDirection: 'row', gap: 5, overflow: 'hidden' },
  periodPopoverRoot: { flex: 1 },
  periodPopoverCard: {
    backgroundColor: colors.card,
    borderColor: colors.hairline,
    borderRadius: 14,
    borderWidth: 1,
    elevation: 8,
    minWidth: 168,
    padding: 6,
    position: 'absolute',
    shadowColor: '#000',
    shadowOffset: { height: 8, width: 0 },
    shadowOpacity: 0.35,
    shadowRadius: 16,
  },
  periodPickerList: { maxHeight: 256 },
  periodPickerRow: {
    alignItems: 'center',
    borderRadius: 10,
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  periodPickerRowOn: { backgroundColor: colors.inset },
  periodPickerLabel: { color: colors.muted, fontFamily: fonts.medium, fontSize: 14 },
  periodPickerLabelOn: { color: colors.pearl, fontFamily: fonts.semibold },
  sparkEmpty: { color: colors.muted, fontFamily: fonts.body, fontSize: 13, paddingVertical: 48, textAlign: 'center' },
  sparkStartLabel: {
    color: colors.pearl,
    fontFamily: fonts.semibold,
    fontSize: 13,
    fontVariant: ['tabular-nums'],
  },
  sparkStartLabelNegative: { color: colors.coral },
  sparkChart: { alignSelf: 'stretch', overflow: 'visible', position: 'relative' },
  sparkChartNeighbor: { bottom: 0, left: 0, position: 'absolute', right: 0, top: 0 },
  sparkChartClip: { overflow: 'hidden' },
  sparkUnanchoredLink: { alignSelf: 'flex-start', marginTop: 6, paddingVertical: 4 },
  sparkUnanchoredText: { color: colors.lavender, fontFamily: fonts.semibold, fontSize: 12 },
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
  scrubPopoverValueRow: {
    alignItems: 'baseline',
    alignSelf: 'stretch',
    flexDirection: 'row',
    justifyContent: 'flex-end',
  },
  scrubTxList: {
    alignItems: 'flex-end',
    alignSelf: 'stretch',
    borderBottomColor: colors.hairline,
    borderBottomWidth: 1,
    gap: 4,
    marginBottom: 6,
    maxWidth: 160,
    paddingBottom: 6,
  },
  scrubTxItem: { alignItems: 'flex-end' },
  dayDetailRoot: { alignItems: 'center', flex: 1, justifyContent: 'center' },
  dayDetailBackdrop: { backgroundColor: 'rgba(0,0,0,0.35)' },
  dayDetailCard: {
    backgroundColor: 'transparent',
    borderColor: 'rgba(255,255,255,0.14)',
    borderRadius: 20,
    borderWidth: 1,
    overflow: 'hidden',
    padding: 20,
  },
  dayDetailGlassScrim: { backgroundColor: 'rgba(12,10,24,0.45)' },
  sparkMonthDots: { alignSelf: 'stretch', marginTop: 2, paddingVertical: 10 },
  dayDetailDots: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 6,
    justifyContent: 'center',
    marginTop: 14,
  },
  dayDetailDot: {
    backgroundColor: 'rgba(244,242,250,0.28)',
    borderRadius: 999,
    height: 5,
    width: 5,
  },
  dayDetailDotActive: {
    backgroundColor: 'rgba(244,242,250,0.85)',
    height: 6,
    width: 6,
  },
  dayDetailDotOuter: {
    backgroundColor: 'rgba(244,242,250,0.14)',
    height: 4,
    width: 4,
  },
  dayDetailHead: { alignItems: 'flex-start', flexDirection: 'row', gap: 12, marginBottom: 8 },
  dayDetailMeta: { color: colors.muted, fontFamily: fonts.body, fontSize: 12, marginTop: 2 },
  modalHeaderCount: { color: colors.muted, fontFamily: fonts.body, fontSize: 12, marginTop: 0 },
  modalHeaderTitle: { color: colors.pearl, fontFamily: fonts.display, fontSize: 18, marginBottom: 0 },
  modalPeriodRow: {
    alignItems: 'center',
    alignSelf: 'stretch',
    flexDirection: 'row',
    flexWrap: 'nowrap',
    justifyContent: 'space-between',
    marginTop: 12,
    width: '100%',
  },
  dayDetailRow: { alignItems: 'center', flexDirection: 'row', gap: 12, paddingVertical: 10 },
  dayDetailRowDivider: { borderTopColor: colors.hairline, borderTopWidth: 1 },
  dayDetailAmount: { fontFamily: fonts.semibold, fontSize: 15, fontVariant: ['tabular-nums'] },
  dayDetailBalanceRow: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 6,
  },
  dayDetailTotal: {
    alignItems: 'center',
    borderTopColor: colors.hairline,
    borderTopWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 4,
    paddingTop: 10,
  },
  dayDetailReelClip: { overflow: 'hidden' },
  totalsDetailAccordion: { flexGrow: 0, flexShrink: 1, overflow: 'hidden' },
  totalsDetailDots: {
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: -20,
    marginHorizontal: -20,
    marginTop: 8,
    minHeight: 64,
    paddingBottom: 20,
  },
  totalsDetailDotsVisual: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 4,
    justifyContent: 'center',
  },
  totalsDetailGroupList: { overflow: 'hidden' },
  totalsDetailTitleRow: { paddingVertical: 0 },
  totalsDetailCategoryCount: { color: colors.muted, fontFamily: fonts.body, fontSize: 12 },
  scrubTxAmount: {
    fontFamily: fonts.semibold,
    fontSize: 14,
    fontVariant: ['tabular-nums'],
  },
  scrubTxCaption: {
    color: colors.muted,
    fontFamily: fonts.body,
    fontSize: 10,
    maxWidth: 150,
  },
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
  chartPeriodTotalsBreakdownLink: { marginTop: 10 },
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
  chartPeriodTopRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 12,
    paddingVertical: 12,
  },
  chartPeriodTopRowBody: {
    flex: 1,
    gap: 8,
  },
  chartPeriodTopRowTop: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 12,
  },
  chartPeriodTopDotsBar: {
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
    minHeight: 44,
    paddingVertical: 10,
  },
  chartPeriodTopFullListLink: { marginTop: -16 },
  chartPeriodTopDotsVisual: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 4,
    justifyContent: 'center',
  },
  accountsBlock: { borderTopColor: colors.hairline, borderTopWidth: 1, gap: 10, marginTop: 14, paddingTop: 14 },
  accountsHead: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' },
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
  plainFigureBody: { gap: 2 },
  plainLead: { color: colors.muted, fontFamily: fonts.body, fontSize: 14 },
  plainAmountRow: { alignItems: 'baseline', flexDirection: 'row', maxWidth: '100%' },
  plainAmount: {
    fontFamily: fonts.hero,
    fontSize: 36,
    fontVariant: ['tabular-nums'],
    letterSpacing: -1,
  },
  plainAmountFit: { flexShrink: 1 },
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
