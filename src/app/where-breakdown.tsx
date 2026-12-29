import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Reveal, RevealScrollView } from '../components/StaggerEnter';
import { iconForCategoryKey, iconForSpendLabel } from '../components/spendIcons';
import { HighlightPressable, IconBubble, Money } from '../components/ui';
import { useLedger } from '../data/LedgerContext';
import { formatMonthName, monthKey } from '../domain/dates';
import { isSpending, roundHalfUpPounds, sumSpending, txsInMonths } from '../domain/engine/analysis';
import { topMerchantsForPeriod } from '../domain/engine/averages';
import { listMonths } from '../domain/engine/snapshot';
import { buildTotalsForPeriod } from '../domain/engine/totalsPeriod';
import { formatGBP } from '../domain/money';
import { fonts } from '../theme/fonts';
import { colors } from '../theme/tokens';

const CATEGORY_LABELS: Record<string, string> = {
  essentials: 'Essentials',
  agreements: 'Agreements',
  everyday: 'Everyday',
  subscriptions: 'Subscriptions',
};

function parsePeriod(value: string | string[] | undefined, fallbackYear: string): 'all' | string {
  const raw = Array.isArray(value) ? value[0] : value;
  if (!raw || raw === 'all') return raw === 'all' ? 'all' : fallbackYear;
  if (/^\d{4}$/.test(raw)) return raw;
  return fallbackYear;
}

export default function WhereBreakdownScreen() {
  const insets = useSafeAreaInsets();
  const { ledger, asOfISO } = useLedger();
  const params = useLocalSearchParams<{ period?: string }>();
  const availableYears = useMemo(() => {
    const months = listMonths(ledger).filter((month) => month <= monthKey(asOfISO));
    return [...new Set(months.map((month) => month.slice(0, 4)))].sort((left, right) => right.localeCompare(left));
  }, [asOfISO, ledger]);
  const fallbackYear =
    availableYears.find((year) => year === asOfISO.slice(0, 4)) ?? availableYears[0] ?? asOfISO.slice(0, 4);
  const period = parsePeriod(params.period, fallbackYear);
  const resolvedPeriod = period === 'all' || availableYears.includes(period) ? period : fallbackYear;

  const totals = useMemo(() => buildTotalsForPeriod(ledger, asOfISO, resolvedPeriod), [asOfISO, ledger, resolvedPeriod]);
  const spendingPence = useMemo(
    () => roundHalfUpPounds(sumSpending(txsInMonths(ledger, totals.months))),
    [ledger, totals.months],
  );
  const periodTitle = resolvedPeriod === 'all' ? 'All time' : resolvedPeriod;
  const merchants = useMemo(
    () => topMerchantsForPeriod(ledger, totals.months, null, null),
    [ledger, totals.months],
  );
  const maxMerchant = Math.max(...merchants.map((item) => item.amount), 1);
  const categories = useMemo(() => {
    const txs = txsInMonths(ledger, totals.months).filter(isSpending);
    const map = new Map<string, number>();
    for (const item of txs) map.set(item.category, (map.get(item.category) ?? 0) + item.amount);
    const sum = [...map.values()].reduce((total, value) => total + value, 0) || 1;
    return [...map.entries()]
      .map(([key, amount]) => ({
        key,
        label: CATEGORY_LABELS[key] ?? key,
        amount,
        share: amount / sum,
      }))
      .sort((left, right) => right.amount - left.amount);
  }, [ledger, totals.months]);
  const maxCategory = Math.max(...categories.map((item) => item.amount), 1);
  const windowLabel =
    totals.months.length > 0
      ? `${formatMonthName(totals.months[0]!)} – ${formatMonthName(totals.months[totals.months.length - 1]!)}`
      : 'No months on file yet';

  return (
    <RevealScrollView contentContainerStyle={[styles.content, { paddingTop: insets.top + 8, paddingBottom: 48 }]}>
      <Pressable onPress={() => router.back()} style={styles.back}>
        <Ionicons color={colors.lavender} name="chevron-back" size={22} />
        <Text style={styles.backText}>Snapshot</Text>
      </Pressable>

      <Text style={styles.title}>Where your money goes</Text>
      <Text style={styles.subtitle}>
        Every place you spent in {periodTitle}, ranked by amount — plus the type buckets for context.
      </Text>

      <Reveal style={styles.hero}>
        <Text style={styles.heroScore}>{formatGBP(spendingPence)}</Text>
        <Text style={styles.heroOutOf}>total spent · {periodTitle}</Text>
        <Text style={styles.heroSentence}>
          {merchants.length} places · {totals.monthCount} months ({windowLabel}).
        </Text>
      </Reveal>

      <Text style={styles.section}>All places</Text>
      <Text style={styles.body}>
        Ranked by spend. Tap a place for its transactions. Bars scale to the largest merchant. Transfers and repayments stay excluded.
      </Text>
      {merchants.length === 0 ? (
        <Text style={styles.body}>No spending places in this period yet.</Text>
      ) : (
        merchants.map((item) => {
          const barWidth = Math.round((item.amount / maxMerchant) * 100);
          return (
            <HighlightPressable
              key={item.key}
              onPress={() => router.push(`/merchant/${encodeURIComponent(item.key)}`)}
              style={styles.categoryRow}
            >
              <View style={styles.categoryTop}>
                <IconBubble name={iconForSpendLabel(item.label)} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.statLabel}>{item.label}</Text>
                  <Text style={styles.meta}>
                    {item.visits} visits · {Math.round(item.share * 100)}% of spend
                  </Text>
                </View>
                <Money amount={item.amount} size={15} />
              </View>
              <View style={styles.track}>
                <View style={[styles.fill, { width: `${barWidth}%` }]} />
              </View>
            </HighlightPressable>
          );
        })
      )}

      <Text style={styles.section}>By type</Text>
      <Text style={styles.body}>
        Essentials, agreements, everyday, and subscriptions for the same period — the coarser buckets behind the place list.
      </Text>
      {categories.length === 0 ? (
        <Text style={styles.body}>No category totals in this period yet.</Text>
      ) : (
        categories.map((item) => {
          const barWidth = Math.round((item.amount / maxCategory) * 100);
          return (
            <View key={item.key} style={styles.categoryRow}>
              <View style={styles.categoryTop}>
                <IconBubble name={iconForCategoryKey(item.key)} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.statLabel}>{item.label}</Text>
                  <Text style={styles.meta}>{Math.round(item.share * 100)}% of spend</Text>
                </View>
                <Money amount={item.amount} size={15} />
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
    gap: 8,
    marginTop: 8,
    padding: 16,
  },
  heroScore: { color: colors.pearl, fontFamily: fonts.hero, fontSize: 44, letterSpacing: -1.2 },
  heroOutOf: { color: colors.muted, fontFamily: fonts.medium, fontSize: 13, marginTop: -6 },
  heroSentence: { color: colors.muted, fontFamily: fonts.body, fontSize: 14, lineHeight: 21 },
  section: { color: colors.pearl, fontFamily: fonts.display, fontSize: 18, marginTop: 16 },
  body: { color: colors.muted, fontFamily: fonts.body, fontSize: 14, lineHeight: 21 },
  categoryRow: {
    borderTopColor: colors.hairline,
    borderTopWidth: 1,
    gap: 8,
    paddingVertical: 12,
  },
  categoryTop: { alignItems: 'center', flexDirection: 'row', gap: 12 },
  statLabel: { color: colors.pearl, flex: 1, fontFamily: fonts.medium, fontSize: 14 },
  meta: { color: colors.muted, fontFamily: fonts.body, fontSize: 12, marginTop: 2 },
  track: { backgroundColor: colors.track, borderRadius: 99, height: 6, overflow: 'hidden' },
  fill: { backgroundColor: colors.violet, borderRadius: 99, height: 6 },
});
