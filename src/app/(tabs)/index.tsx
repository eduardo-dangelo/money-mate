import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Defs, LinearGradient, Line, Path, Rect, Stop, Text as SvgText } from 'react-native-svg';
import { UploadEmpty } from '../../components/UploadEmpty';
import { BankLogo } from '../../components/BankLogo';
import { AppMark, Card, IconBubble, Money, Sheet } from '../../components/ui';
import { useLedger } from '../../data/LedgerContext';
import { addMonths, formatMonthShort, monthKey } from '../../domain/dates';
import { isSpending, txsInMonths } from '../../domain/engine/analysis';
import { buildAverages, topMerchantsForPeriod, type Granularity } from '../../domain/engine/averages';
import { buildBalanceSeries } from '../../domain/engine/balanceSeries';
import { buildFuMoney } from '../../domain/engine/fuMoney';
import { buildHealth, type HealthBand } from '../../domain/engine/health';
import { listMonths } from '../../domain/engine/snapshot';
import { buildPeriodTotals, type PeriodMode } from '../../domain/engine/totalsPeriod';
import { formatGBP } from '../../domain/money';
import type { DocumentType, Ledger } from '../../domain/types';
import { fonts } from '../../theme/fonts';
import { colors } from '../../theme/tokens';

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

const CATEGORY_ICONS: Record<string, keyof typeof Ionicons.glyphMap> = {
  essentials: 'home-outline',
  agreements: 'document-text-outline',
  everyday: 'cafe-outline',
  subscriptions: 'play-circle-outline',
};

/** Flip to false to show the Account balance sparkline without a Card wrapper. */
const SPARKLINE_IN_CARD = true;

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

function sparkLabelIndexes(count: number, slot: number): Set<number> {
  if (count <= 0) return new Set();
  if (count === 1) return new Set([0]);
  const minPx = 44;
  const step = Math.max(1, Math.ceil(minPx / Math.max(slot, 1)));
  const indexes = new Set<number>();
  for (let index = 0; index < count; index += step) indexes.add(index);
  indexes.add(count - 1);
  return indexes;
}

export default function SnapshotScreen() {
  const insets = useSafeAreaInsets();
  const { ledger, asOfISO, updateSettings } = useLedger();
  const name = ledger.profile.displayName || 'Sam';

  const [granularity, setGranularity] = useState<Granularity>('month');
  const [totalsYear, setTotalsYear] = useState<string | null>(null);
  const [totalsMonth, setTotalsMonth] = useState<'all' | string>('all');
  const [totalsAccounts, setTotalsAccounts] = useState<string[]>([]);
  const [whereMode, setWhereMode] = useState<PeriodMode>('all');
  const [sparkRange, setSparkRange] = useState<SparklineRange>('ytd');
  const [balanceTip, setBalanceTip] = useState(false);
  const [healthTip, setHealthTip] = useState(false);
  const [fuTip, setFuTip] = useState(false);
  const [averagesTip, setAveragesTip] = useState(false);
  const [totalsTip, setTotalsTip] = useState(false);
  const [whereTip, setWhereTip] = useState(false);
  const [accountsSheet, setAccountsSheet] = useState(false);

  const categoriesExpanded = ledger.settings.averagesCategoriesExpanded;

  const totalsLedgerMonths = useMemo(
    () => listMonths(ledger).filter((month) => month <= monthKey(asOfISO)),
    [asOfISO, ledger],
  );
  const totalsYears = useMemo(() => {
    const years = [...new Set(totalsLedgerMonths.map((month) => month.slice(0, 4)))];
    return years.sort((left, right) => right.localeCompare(left));
  }, [totalsLedgerMonths]);
  const activeTotalsYear = totalsYear && totalsYears.includes(totalsYear) ? totalsYear : (totalsYears[0] ?? asOfISO.slice(0, 4));
  const totalsMonthsInYear = useMemo(
    () => totalsLedgerMonths.filter((month) => month.startsWith(activeTotalsYear)).sort((left, right) => left.localeCompare(right)),
    [activeTotalsYear, totalsLedgerMonths],
  );
  const activeTotalsMonth =
    totalsMonth !== 'all' && totalsMonthsInYear.includes(totalsMonth) ? totalsMonth : 'all';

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
    const { points } = buildBalanceSeries(ledger, asOfISO, 'month', {
      fromMonth: bounds.fromMonth,
      toMonth: bounds.toMonth,
    });
    const history = points.map((point) => ({
      period: point.period,
      totalPence: point.totalPence,
      projected: false as const,
    }));
    const last = history[history.length - 1];
    if (!last) return history;
    const activeSaving = ledger.tweaks.filter((tweak) => tweak.isActive).reduce((sum, tweak) => sum + tweak.monthlySaving, 0);
    const monthlyDelta = ledger.projection.structuralNetPence + activeSaving;
    const future = [1, 2, 3].map((offset) => {
      const period = addMonths(`${last.period}-01`, offset).slice(0, 7);
      return {
        period,
        totalPence: last.totalPence + monthlyDelta * offset,
        projected: true as const,
      };
    });
    return [...history, ...future];
  }, [activeSparkRange, asOfISO, earliestBalanceMonth, ledger]);
  const averages = useMemo(() => buildAverages(ledger, asOfISO, granularity, null), [asOfISO, granularity, ledger]);
  const totals = useMemo(() => {
    const accounts = totalsAccounts.length ? totalsAccounts : null;
    if (activeTotalsMonth !== 'all') {
      return buildPeriodTotals(ledger, asOfISO, 'custom', accounts, `${activeTotalsMonth}-01`, `${activeTotalsMonth}-28`);
    }
    return buildPeriodTotals(ledger, asOfISO, 'custom', accounts, `${activeTotalsYear}-01-01`, `${activeTotalsYear}-12-31`);
  }, [activeTotalsMonth, activeTotalsYear, asOfISO, ledger, totalsAccounts]);
  const whereTotals = useMemo(() => buildPeriodTotals(ledger, asOfISO, whereMode, null), [asOfISO, ledger, whereMode]);
  const whereCategories = useMemo(() => {
    const txs = txsInMonths(ledger, whereTotals.months).filter(isSpending);
    const map = new Map<string, number>();
    for (const item of txs) map.set(item.category, (map.get(item.category) ?? 0) + item.amount);
    const sum = [...map.values()].reduce((total, value) => total + value, 0) || 1;
    const labels: Record<string, string> = {
      essentials: 'Essentials',
      agreements: 'Agreements',
      everyday: 'Everyday',
      subscriptions: 'Subscriptions',
    };
    return [...map.entries()]
      .map(([key, amount]) => ({ key, label: labels[key] ?? key, amount, share: amount / sum }))
      .sort((left, right) => right.amount - left.amount);
  }, [ledger, whereTotals.months]);
  const merchants = useMemo(
    () => topMerchantsForPeriod(ledger, whereTotals.months, null, 8),
    [ledger, whereTotals.months],
  );
  const accountSources = useMemo(() => buildAccountSources(ledger), [ledger]);

  if (ledger.documents.length === 0) {
    return (
      <ScrollView contentContainerStyle={[styles.content, { paddingTop: insets.top + 12, paddingBottom: 40 }]}>
        <UploadEmpty
          subtitle="No numbers yet, and that’s completely fine. Add a statement or two and we’ll do the sums for you."
          title={`Hi ${name}, let’s get started`}
        />
      </ScrollView>
    );
  }

  const showPlanLink = health.band === 'tight' || health.band === 'needs_care' || health.averageSurplusPence < 0;
  const score = health.score ?? 0;
  const sparkline =
    balanceStrip.length > 0 ? (
      <HomeBalanceTimeline
        asOfISO={asOfISO}
        availableRanges={availableSparkRanges}
        onInfo={() => setBalanceTip(true)}
        onRangeChange={setSparkRange}
        points={balanceStrip}
        range={activeSparkRange}
      />
    ) : null;
  const accountsBlock = (
    <AccountsSourcesBlock onSeeAll={() => setAccountsSheet(true)} sources={accountSources} />
  );

  return (
    <ScrollView contentContainerStyle={[styles.content, { paddingTop: insets.top + 12, paddingBottom: 110 }]}>
      <View style={styles.header}>
        <View style={styles.brand}>
          <AppMark size={28} />
          <Text style={styles.brandText}>Money Mate</Text>
        </View>
      </View>
      <Text style={styles.title}>Hi {name}</Text>
      <Text style={styles.subtitle}>Your money at a glance.</Text>

      {SPARKLINE_IN_CARD ? (
        <Card>
          {sparkline}
          {accountsBlock}
        </Card>
      ) : (
        <>
          {sparkline}
          <Card>{accountsBlock}</Card>
        </>
      )}

      <Card>
        <SectionTitle
          icon="heart-outline"
          infoLabel="Account health tip"
          onInfo={() => setHealthTip(true)}
          title="Account health"
        />
        {health.needsIncome ? (
          <Text style={styles.body}>{health.sentence}</Text>
        ) : (
          <>
            <HealthGauge score={score} />
            <View style={styles.bandRow}>
              <View style={[styles.bandPill, { backgroundColor: `${bandColor(health.band)}22`, borderColor: bandColor(health.band) }]}>
                <Text style={[styles.bandText, { color: bandColor(health.band) }]}>{bandLabel(health.band)}</Text>
              </View>
              <Text style={styles.gaugeEnds}>0 · 100</Text>
            </View>
            <Text style={styles.body}>{health.sentence}</Text>
            {showPlanLink ? (
              <Pressable onPress={() => router.push('/plan')} style={styles.planLink}>
                <Text style={styles.planLinkText}>See your Plan →</Text>
              </Pressable>
            ) : null}
            <View style={styles.fuBlock}>
              <SectionTitle
                icon="shield-outline"
                infoLabel="FU money tip"
                onInfo={() => setFuTip(true)}
                title="FU money"
              />
              <Text style={styles.fuHero}>{fu.runwayMonths.toFixed(1)} months</Text>
              <Text style={styles.fuFoot}>
                {formatGBP(fu.totalBalancesPence)} across all your accounts ÷ {formatGBP(fu.averageMonthlySpendingPence)} average monthly
                spending
              </Text>
            </View>
          </>
        )}
      </Card>

      <Card>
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
            />
            <PlainFigure
              color={colors.coral}
              delta={averages.spendingDelta}
              label="Average out"
              amount={averages.spendingPence}
            />
          </View>
          <PlainFigure
            color={colors.sky}
            delta={averages.leftoverDelta}
            label="Average left over"
            amount={averages.leftoverPence}
            signed
            size="secondary"
          />
        </View>
        <Pressable
          onPress={() => updateSettings({ averagesCategoriesExpanded: !categoriesExpanded })}
          style={styles.collapseHead}
        >
          <Text style={styles.collapseTitle}>Spending by category</Text>
          <Ionicons color={colors.muted} name={categoriesExpanded ? 'chevron-up' : 'chevron-down'} size={18} />
        </Pressable>
        {categoriesExpanded ? (
          <View style={styles.catList}>
            {averages.categories.map((item, index) => (
              <View
                key={item.key}
                style={[styles.catRow, index === averages.categories.length - 1 && styles.catRowLast]}
              >
                <View style={styles.catMain}>
                  <View style={styles.catTop}>
                    <Ionicons
                      color={colors.lavender}
                      name={CATEGORY_ICONS[item.key] ?? 'ellipse-outline'}
                      size={16}
                    />
                    <Text style={styles.catLabel}>{item.label}</Text>
                    <Text style={styles.catShare}>{Math.round(item.share * 100)}%</Text>
                    <View style={styles.catAmount}>
                      <Money amount={item.amountPence} size={15} />
                      <Text style={styles.catPeriod}>{periodSuffix(granularity)}</Text>
                    </View>
                  </View>
                  <View style={styles.track}>
                    <View style={[styles.fill, { width: `${Math.round(item.share * 100)}%` }]} />
                  </View>
                </View>
              </View>
            ))}
          </View>
        ) : null}
      </Card>

      <Card>
        <SectionTitle
          icon="calculator-outline"
          infoLabel="Totals tip"
          onInfo={() => setTotalsTip(true)}
          title="Totals"
        />
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipScroll}>
          {totalsYears.map((year) => (
            <Pressable
              key={year}
              onPress={() => {
                setTotalsYear(year);
                setTotalsMonth('all');
              }}
              style={[styles.chip, activeTotalsYear === year && styles.chipOn]}
            >
              <Text style={[styles.chipText, activeTotalsYear === year && styles.chipTextOn]}>{year}</Text>
            </Pressable>
          ))}
        </ScrollView>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipScroll}>
          <Pressable onPress={() => setTotalsMonth('all')} style={[styles.chip, activeTotalsMonth === 'all' && styles.chipOn]}>
            <Text style={[styles.chipText, activeTotalsMonth === 'all' && styles.chipTextOn]}>All year</Text>
          </Pressable>
          {totalsMonthsInYear.map((month) => (
            <Pressable
              key={month}
              onPress={() => setTotalsMonth(month)}
              style={[styles.chip, activeTotalsMonth === month && styles.chipOn]}
            >
              <Text style={[styles.chipText, activeTotalsMonth === month && styles.chipTextOn]}>{formatMonthShort(month)}</Text>
            </Pressable>
          ))}
        </ScrollView>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipScroll}>
          <Pressable onPress={() => setTotalsAccounts([])} style={[styles.chip, totalsAccounts.length === 0 && styles.chipOn]}>
            <Text style={[styles.chipText, totalsAccounts.length === 0 && styles.chipTextOn]}>All accounts</Text>
          </Pressable>
          {ledger.accounts.map((account) => {
            const on = totalsAccounts.includes(account.id);
            return (
              <Pressable
                key={account.id}
                onPress={() =>
                  setTotalsAccounts((current) => (on ? current.filter((id) => id !== account.id) : [...current, account.id]))
                }
                style={[styles.chip, on && styles.chipOn]}
              >
                <Text style={[styles.chipText, on && styles.chipTextOn]}>{account.name}</Text>
              </Pressable>
            );
          })}
        </ScrollView>
        <View style={styles.avgFigures}>
          <View style={styles.avgPair}>
            <PlainFigure color={colors.mint} label="Total in" amount={totals.incomePence} />
            <PlainFigure color={colors.coral} label="Total out" amount={totals.spendingPence} />
          </View>
          <PlainFigure
            color={colors.sky}
            label="Leftover"
            amount={totals.leftoverPence}
            signed
            size="secondary"
          />
        </View>
        <Text style={styles.note}>
          {totals.monthCount} months · {totals.positiveMonths} of {totals.monthCount} left something over
        </Text>
      </Card>

      <Card>
        <SectionTitle
          icon="pie-chart-outline"
          infoLabel="Where money goes tip"
          onInfo={() => setWhereTip(true)}
          title="Where your money goes"
        />
        <View style={styles.filters}>
          {(
            [
              ['month', 'Month'],
              ['year', 'Year'],
              ['all', 'All'],
            ] as const
          ).map(([id, label]) => (
            <Pressable key={id} onPress={() => setWhereMode(id)} style={[styles.chip, whereMode === id && styles.chipOn]}>
              <Text style={[styles.chipText, whereMode === id && styles.chipTextOn]}>{label}</Text>
            </Pressable>
          ))}
        </View>
        <Text style={styles.spentLabel}>Total spent</Text>
        <Money amount={whereTotals.spendingPence} size={28} weight="display" />
        {whereCategories.map((item) => (
          <View key={item.key} style={styles.shareRow}>
            <View style={styles.shareCopy}>
              <Text style={styles.catLabel}>{item.label}</Text>
              <Text style={styles.catShare}>{Math.round(item.share * 100)}%</Text>
            </View>
            <View style={styles.track}>
              <View style={[styles.fill, { width: `${Math.round(item.share * 100)}%` }]} />
            </View>
          </View>
        ))}
        <Text style={[styles.collapseTitle, { marginTop: 12 }]}>Top places</Text>
        {merchants.map((item) => (
          <Pressable key={item.key} onPress={() => router.push(`/merchant/${encodeURIComponent(item.key)}`)} style={styles.merchantRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.catLabel}>{item.label}</Text>
              <Text style={styles.catShare}>
                {item.visits} visits · {Math.round(item.share * 100)}%
              </Text>
            </View>
            <Money amount={item.amount} size={15} />
          </Pressable>
        ))}
      </Card>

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

      <Sheet onClose={() => setAccountsSheet(false)} visible={accountsSheet}>
        <Text style={styles.cardTitle}>Accounts & sources</Text>
        <Text style={styles.tipBody}>Banks, uploaded files, and anything you’ve added by hand.</Text>
        <AccountsSourcesList
          onOpenFile={(id) => {
            setAccountsSheet(false);
            router.push(`/file/${id}`);
          }}
          sources={accountSources}
        />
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
          FU money is your walk-away cushion — enough saved that you could leave a job or say no to something without panicking about bills. The
          more months it covers, the more freedom you have.
        </Text>
        <Text style={styles.tipKicker}>The sum</Text>
        <Text style={styles.body}>
          We take the total across your bank accounts and investments, then divide by your average monthly spending from the last complete
          months of data.
        </Text>
        <Text style={styles.tipKicker}>For you</Text>
        <Text style={styles.body}>
          {formatGBP(fu.totalBalancesPence)} ÷ {formatGBP(fu.averageMonthlySpendingPence)} = {fu.runwayMonths.toFixed(1)} months.
        </Text>
        <Text style={styles.tipKicker}>What counts</Text>
        <Text style={styles.body}>
          Spending is all outgoings in that window. Own-account transfers, moves into savings or investments, and credit-card repayments are left
          out so the runway isn’t skewed. Card purchases still count in the month you spent them.
        </Text>
        <Text style={styles.body}>
          Credit balances don’t add to the cushion — only money you actually hold in bank and investment accounts.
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
          Pick a year from your statements, then All year or a single month. Years and months come from the data you’ve added. Now:{' '}
          {activeTotalsMonth === 'all' ? activeTotalsYear : formatMonthShort(activeTotalsMonth)} · {totals.monthCount} months ·{' '}
          {totals.positiveMonths} left something over.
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
          Month, year, or all (last 6 complete months). Now: {whereTotals.label} · {formatGBP(whereTotals.spendingPence)} spent.
        </Text>
        <Text style={styles.tipKicker}>Categories</Text>
        <Text style={styles.tipBody}>
          Bars show each category’s share of spending in that period — essentials, agreements, everyday, subscriptions — ranked largest first.
          Same exclusions as elsewhere: own transfers, savings/investment moves, and card repayments don’t count.
        </Text>
        <Text style={styles.tipKicker}>Top places</Text>
        <Text style={styles.tipBody}>Tap a merchant to see its transactions.</Text>
      </Sheet>
    </ScrollView>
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

function AccountSourceIcon({ item }: { item: AccountSourceItem }) {
  if (item.kind === 'bank') return <BankLogo provider={item.title} />;
  if (item.kind === 'manual') return <IconBubble name="create-outline" tint={colors.amber} />;
  return <IconBubble name="document-text-outline" />;
}

function AccountsSourcesBlock({ onSeeAll, sources }: { onSeeAll: () => void; sources: AccountSourceItem[] }) {
  const preview = sources.slice(0, 6);
  return (
    <View style={styles.accountsBlock}>
      <Text style={styles.accountsTitle}>Accounts & sources</Text>
      {preview.length > 0 ? (
        <View style={styles.accountsIcons}>
          {preview.map((item) => (
            <AccountSourceIcon key={item.id} item={item} />
          ))}
        </View>
      ) : (
        <Text style={styles.fuFoot}>No banks, files, or manual inputs yet.</Text>
      )}
      <Pressable onPress={onSeeAll} style={styles.planLink}>
        <Text style={styles.planLinkText}>See all →</Text>
      </Pressable>
    </View>
  );
}

function AccountsSourcesList({
  onOpenFile,
  sources,
}: {
  onOpenFile: (documentId: string) => void;
  sources: AccountSourceItem[];
}) {
  const banks = sources.filter((item) => item.kind === 'bank');
  const files = sources.filter((item) => item.kind === 'file');
  const manuals = sources.filter((item) => item.kind === 'manual');

  function Section({ title, items }: { title: string; items: AccountSourceItem[] }) {
    if (items.length === 0) return null;
    return (
      <View style={styles.accountsListSection}>
        <Text style={styles.tipKicker}>{title}</Text>
        {items.map((item) => {
          const row = (
            <View style={styles.accountsListRow}>
              <AccountSourceIcon item={item} />
              <View style={styles.accountsListCopy}>
                <Text numberOfLines={1} style={styles.accountsListTitle}>
                  {item.title}
                </Text>
                <Text style={styles.accountsListMeta}>{item.subtitle}</Text>
              </View>
              {item.documentId ? <Ionicons color={colors.muted} name="chevron-forward" size={18} /> : null}
            </View>
          );
          if (!item.documentId) {
            return (
              <View key={item.id}>{row}</View>
            );
          }
          return (
            <Pressable key={item.id} onPress={() => onOpenFile(item.documentId!)}>
              {row}
            </Pressable>
          );
        })}
      </View>
    );
  }

  return (
    <View style={styles.accountsList}>
      <Section items={banks} title="Banks" />
      <Section items={files} title="Files" />
      <Section items={manuals} title="Manual inputs" />
      {sources.length === 0 ? <Text style={styles.tipBody}>Nothing here yet — add a file from the Files tab.</Text> : null}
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
  onInfo,
  onRangeChange,
  points,
  range,
}: {
  asOfISO: string;
  availableRanges: SparklineRange[];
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
  const scrubIndexRef = useRef<number | null>(null);
  const height = 184;
  const pad = { top: 22, bottom: 24, left: 4, right: 16 };
  const historyCount = points.filter((point) => !point.projected).length;
  const spanSlots = Math.max(points.length - 1, 1);
  const chartWidth = Math.max(viewport, 1);
  const slot = viewport > 0 ? (viewport - pad.left - pad.right) / spanSlots : 56;
  const labeledIndexes = sparkLabelIndexes(points.length, slot);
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

  const applyScrubX = useCallback((x: number) => {
    const series = ptsRef.current;
    if (series.length === 0) return;
    const next = nearestSeriesIndex(
      series.map((point) => point.x),
      x,
    );
    if (scrubIndexRef.current === next) return;
    scrubIndexRef.current = next;
    setScrubIndex(next);
  }, []);

  const clearScrub = useCallback(() => {
    if (scrubIndexRef.current === null) return;
    scrubIndexRef.current = null;
    setScrubIndex(null);
  }, []);

  const scrubGesture = useMemo(
    () =>
      Gesture.Pan()
        .minDistance(0)
        .activeOffsetX([-4, 4])
        .failOffsetY([-16, 16])
        .runOnJS(true)
        .onStart((event) => applyScrubX(event.x))
        .onUpdate((event) => applyScrubX(event.x))
        .onFinalize(() => clearScrub()),
    [applyScrubX, clearScrub],
  );

  useEffect(() => {
    scrubIndexRef.current = null;
    setScrubIndex(null);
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
            {historyPts.length > 1 ? <Path d={areaPath(historyPts, chartBottom)} fill="url(#homeBalanceFill)" /> : null}
            {historyPts.length > 0 ? (
              <Path
                d={linePath(historyPts)}
                fill="none"
                stroke={colors.violet}
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={1.5}
              />
            ) : null}
            {projectedPts.length > 1 ? (
              <Path
                d={linePath(projectedPts)}
                fill="none"
                stroke={colors.lavender}
                strokeDasharray="5 5"
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={1.5}
              />
            ) : null}
            {scrubbing && activePt ? (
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
              <Circle
                cx={activePt.x}
                cy={activePt.y}
                fill={activePoint?.projected ? colors.lavender : colors.violet}
                r={2.5}
              />
            ) : null}
            {activePt && activePoint ? (
              <SvgText
                fill={colors.pearl}
                fontFamily={fonts.semibold}
                fontSize="13"
                textAnchor="middle"
                x={activePt.x}
                y={activeLabelY}
              >
                {formatGBP(activePoint.totalPence)}
              </SvgText>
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
                  {formatSparklineMonth(point.period)}
                </SvgText>
              );
            })}
          </Svg>
        </View>
      </GestureDetector>
    </View>
  );
}

function formatSparklineMonth(period: string): string {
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

function PlainFigure({
  label,
  amount,
  color,
  delta,
  signed,
  size = 'primary',
}: {
  label: string;
  amount: number;
  color: string;
  delta?: number;
  signed?: boolean;
  size?: 'primary' | 'secondary';
}) {
  const prefix = signed ? (amount > 0 ? '+' : amount < 0 ? '−' : '') : '';
  return (
    <View style={styles.plainFigure}>
      <Text style={styles.plainLead}>{label}</Text>
      <Text
        style={[styles.plainAmount, size === 'secondary' && styles.plainAmountSecondary, { color }]}
        numberOfLines={1}
        adjustsFontSizeToFit
      >
        {prefix}
        {formatGBP(Math.abs(amount))}
      </Text>
      {delta !== undefined && delta !== 0 ? (
        <Text style={[styles.delta, delta > 0 ? styles.deltaUp : styles.deltaDown]}>{delta > 0 ? '↑' : '↓'}</Text>
      ) : null}
    </View>
  );
}

function HealthGauge({ score }: { score: number }) {
  const width = 280;
  const height = 18;
  const marker = Math.min(Math.max(score, 0), 100) / 100;
  const x = 8 + marker * (width - 16);
  return (
    <Svg height={36} width="100%" viewBox={`0 0 ${width} 36`}>
      <Defs>
        <LinearGradient id="healthFill" x1="0" x2="1" y1="0" y2="0">
          <Stop offset="0" stopColor={colors.amber} />
          <Stop offset="0.5" stopColor={colors.lavender} />
          <Stop offset="1" stopColor={colors.mint} />
        </LinearGradient>
      </Defs>
      <Rect fill={colors.inset} height={height} rx={9} width={width} x={0} y={9} />
      <Rect fill="url(#healthFill)" height={height} rx={9} width={Math.max(x, 18)} x={0} y={9} />
      <Line stroke={colors.pearl} strokeLinecap="round" strokeWidth={2.5} x1={x} x2={x} y1={4} y2={32} />
    </Svg>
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
  sparkChart: { alignSelf: 'stretch', width: '100%' },
  cardHead: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', marginBottom: 10 },
  titleRow: { alignItems: 'center', flex: 1, flexDirection: 'row', gap: 8, paddingRight: 8 },
  sectionTitle: { color: colors.pearl, flexShrink: 1, fontFamily: fonts.display, fontSize: 18 },
  cardTitle: { color: colors.pearl, fontFamily: fonts.display, fontSize: 18, marginBottom: 10 },
  body: { color: colors.muted, fontFamily: fonts.body, fontSize: 14, lineHeight: 21, marginTop: 8 },
  bandRow: { alignItems: 'center', flexDirection: 'row', gap: 10, marginTop: 8 },
  bandPill: { borderRadius: 999, borderWidth: 1, paddingHorizontal: 12, paddingVertical: 4 },
  bandText: { fontFamily: fonts.semibold, fontSize: 13 },
  gaugeEnds: { color: colors.muted, fontFamily: fonts.medium, fontSize: 12 },
  planLink: { marginTop: 10 },
  planLinkText: { color: colors.lavender, fontFamily: fonts.semibold, fontSize: 14 },
  fuBlock: { borderTopColor: colors.hairline, borderTopWidth: 1, gap: 6, marginTop: 14, paddingTop: 14 },
  accountsBlock: { borderTopColor: colors.hairline, borderTopWidth: 1, gap: 10, marginTop: 14, paddingTop: 14 },
  accountsTitle: { color: colors.pearl, fontFamily: fonts.display, fontSize: 18 },
  accountsIcons: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  accountsList: { gap: 12, marginTop: 8 },
  accountsListSection: { gap: 8 },
  accountsListRow: { alignItems: 'center', flexDirection: 'row', gap: 12 },
  accountsListCopy: { flex: 1, gap: 2 },
  accountsListTitle: { color: colors.pearl, fontFamily: fonts.medium, fontSize: 14 },
  accountsListMeta: { color: colors.muted, fontFamily: fonts.body, fontSize: 12 },
  fuHero: { color: colors.pearl, fontFamily: fonts.hero, fontSize: 28, letterSpacing: -0.8 },
  fuFoot: { color: colors.muted, fontFamily: fonts.body, fontSize: 13, lineHeight: 19 },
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
  delta: { color: colors.muted, fontFamily: fonts.semibold, fontSize: 14, marginTop: 2 },
  deltaUp: { color: colors.mint },
  deltaDown: { color: colors.coral },
  note: { color: colors.muted, fontFamily: fonts.body, fontSize: 12, lineHeight: 17, marginTop: 10 },
  collapseHead: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 16,
    paddingBottom: 4,
  },
  collapseTitle: { color: colors.pearl, fontFamily: fonts.medium, fontSize: 15 },
  catList: { paddingBottom: 4 },
  catRow: {
    borderBottomColor: colors.hairline,
    borderBottomWidth: 1,
    paddingVertical: 12,
  },
  catRowLast: { borderBottomWidth: 0, paddingBottom: 2 },
  catMain: { gap: 8 },
  catTop: { alignItems: 'center', flexDirection: 'row', gap: 8 },
  catLabel: { color: colors.pearl, flexShrink: 1, fontFamily: fonts.medium, fontSize: 14, lineHeight: 20 },
  catShare: { color: colors.muted, fontFamily: fonts.body, fontSize: 12, lineHeight: 16 },
  catAmount: { flex: 1, alignItems: 'baseline', flexDirection: 'row', gap: 4, justifyContent: 'flex-end' },
  catPeriod: { color: colors.muted, fontFamily: fonts.body, fontSize: 11, opacity: 0.75 },
  spentLabel: { color: colors.muted, fontFamily: fonts.medium, fontSize: 12, marginBottom: 4 },
  shareRow: { gap: 6, marginTop: 12 },
  shareCopy: { flexDirection: 'row', justifyContent: 'space-between' },
  track: { backgroundColor: colors.track, borderRadius: 99, height: 6, overflow: 'hidden' },
  fill: { backgroundColor: colors.violet, borderRadius: 99, height: 6 },
  merchantRow: { borderTopColor: colors.hairline, borderTopWidth: 1, flexDirection: 'row', gap: 12, paddingVertical: 12 },
});
