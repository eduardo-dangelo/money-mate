import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Easing } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SlotMachineNumber } from '../components/SlotMachineNumber';
import { Reveal, RevealScrollView } from '../components/StaggerEnter';
import { Card, HighlightPressable, Money } from '../components/ui';
import { useLedger } from '../data/LedgerContext';
import { formatMonthName, monthKey } from '../domain/dates';
import { buildDataTable, type DataTableBlock } from '../domain/engine/dataTable';
import { listMonths } from '../domain/engine/snapshot';
import { buildTotalsBreakdown } from '../domain/engine/totalsPeriod';
import { formatGBP } from '../domain/money';
import { fonts } from '../theme/fonts';
import { colors } from '../theme/tokens';

const SLOT_MS = 650;
const SLOT_STAGGER_MS = 25;
const SLOT_SETTLE_STEPS = 2;
const SLOT_EASE = Easing.bezier(0.02, 0.0, 0.01, 1);

function parsePeriod(value: string | string[] | undefined, fallbackYear: string): 'all' | string {
  const raw = Array.isArray(value) ? value[0] : value;
  if (!raw || raw === 'all') return raw === 'all' ? 'all' : fallbackYear;
  if (/^\d{4}$/.test(raw)) return raw;
  return fallbackYear;
}

function accountTypeLabel(type: string): string {
  if (type === 'current') return 'Current account';
  if (type === 'savings') return 'Savings';
  if (type === 'investment') return 'Investment';
  if (type === 'credit_card') return 'Credit card';
  return type;
}

export default function TotalsBreakdownScreen() {
  const insets = useSafeAreaInsets();
  const { ledger, asOfISO } = useLedger();
  const params = useLocalSearchParams<{ period?: string }>();
  const availableYears = useMemo(() => {
    const months = listMonths(ledger).filter((month) => month <= monthKey(asOfISO));
    return [...new Set(months.map((month) => month.slice(0, 4)))].sort((left, right) => right.localeCompare(left));
  }, [asOfISO, ledger]);
  const fallbackYear = availableYears.find((year) => year === asOfISO.slice(0, 4)) ?? availableYears[0] ?? asOfISO.slice(0, 4);
  const period = parsePeriod(params.period, fallbackYear);
  const resolvedPeriod =
    period === 'all' || availableYears.includes(period) ? period : fallbackYear;

  const breakdown = useMemo(
    () => buildTotalsBreakdown(ledger, asOfISO, resolvedPeriod),
    [asOfISO, ledger, resolvedPeriod],
  );
  const table = useMemo(
    () => buildDataTable(ledger, asOfISO, { months: breakdown.months }),
    [asOfISO, breakdown.months, ledger],
  );
  const [slotPlayId] = useState(1);
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});

  const leftoverPrefix =
    breakdown.leftoverPence > 0 ? '+' : breakdown.leftoverPence < 0 ? '−' : '';
  const leftoverText = `${leftoverPrefix}${formatGBP(Math.abs(breakdown.leftoverPence))}`;
  const windowLabel =
    breakdown.months.length > 0
      ? `${formatMonthName(breakdown.months[0]!)} – ${formatMonthName(breakdown.months[breakdown.months.length - 1]!)}`
      : 'No months on file yet';
  const maxCategoryAmount = Math.max(...breakdown.categories.map((category) => category.amountPence), 1);

  return (
    <RevealScrollView contentContainerStyle={[styles.content, { paddingTop: insets.top + 8, paddingBottom: 48 }]}>
      <Pressable onPress={() => router.back()} style={styles.back}>
        <Ionicons color={colors.lavender} name="chevron-back" size={22} />
        <Text style={styles.backText}>Snapshot</Text>
      </Pressable>

      <Text style={styles.title}>Totals breakdown</Text>
      <Text style={styles.subtitle}>
        A plain-English walkthrough of total in, total out, and leftover for {breakdown.periodTitle} — plus accounts, categories, and the
        monthly table behind the sums.
      </Text>

      <Reveal style={styles.hero}>
        <Text style={styles.heroOutOf}>Totals · {breakdown.periodTitle}</Text>
        <View style={styles.heroFigures}>
          <View style={styles.heroFigure}>
            <Text style={styles.heroLabel}>Total in</Text>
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
              text={formatGBP(breakdown.incomePence)}
            />
          </View>
          <View style={styles.heroFigure}>
            <Text style={styles.heroLabel}>Total out</Text>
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
              text={formatGBP(breakdown.spendingPence)}
            />
          </View>
          <View style={styles.heroFigure}>
            <Text style={styles.heroLabel}>Leftover</Text>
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
              text={leftoverText}
            />
          </View>
        </View>
        <Text style={styles.heroSentence}>
          {breakdown.monthCount} months ({windowLabel}) · {breakdown.positiveMonths} of {breakdown.monthCount} left something over.
        </Text>
      </Reveal>

      <Text style={styles.section}>How totals are worked out</Text>
      <Text style={styles.body}>
        We add money that entered or left current, savings, and investment accounts on the date the bank posted it. Total out includes card
        repayments in the month they left the bank, and skips card purchases until then. Leftover is the cash balance at the end of the period
        minus the cash balance at the close of the day before it.
      </Text>
      <Text style={styles.formula}>Leftover = closing cash − opening cash</Text>

      <Text style={styles.section}>Numbers we used</Text>
      <View style={styles.statRow}>
        <Text style={styles.statLabel}>Period</Text>
        <Text style={styles.statValue}>{breakdown.periodTitle}</Text>
      </View>
      <View style={styles.statRow}>
        <Text style={styles.statLabel}>Total in</Text>
        <Money amount={breakdown.incomePence} color={colors.mint} size={15} />
      </View>
      <View style={styles.statRow}>
        <Text style={styles.statLabel}>Total out</Text>
        <Money amount={breakdown.spendingPence} color={colors.coral} size={15} />
      </View>
      <View style={styles.statRow}>
        <Text style={styles.statLabel}>Leftover</Text>
        <Text style={[styles.statValue, { color: breakdown.leftoverPence >= 0 ? colors.mint : colors.coral }]}>
          {leftoverPrefix}
          {formatGBP(Math.abs(breakdown.leftoverPence))}
        </Text>
      </View>
      <View style={styles.statRow}>
        <Text style={styles.statLabel}>Months in window</Text>
        <Text style={styles.statValue}>{breakdown.monthCount}</Text>
      </View>
      <View style={styles.statRow}>
        <Text style={styles.statLabel}>Months with leftover</Text>
        <Text style={styles.statValue}>
          {breakdown.positiveMonths} of {breakdown.monthCount}
        </Text>
      </View>

      <Text style={styles.section}>By account</Text>
      <Text style={styles.body}>Posted money in, money out, and leftover for each bank, savings, or investment account that moved money in this period:</Text>
      {breakdown.accounts.length === 0 ? (
        <Text style={styles.body}>No account activity in this period yet.</Text>
      ) : (
        breakdown.accounts.map((account) => (
          <View key={account.id} style={styles.monthBlock}>
            <View style={styles.monthHead}>
              <Text style={styles.monthTitle}>{account.name}</Text>
              <Text style={styles.accountTypeInline}>{accountTypeLabel(account.type)}</Text>
            </View>
            <View style={styles.statRow}>
              <Text style={styles.statLabel}>In</Text>
              <Money amount={account.incomePence} color={colors.mint} size={15} />
            </View>
            <View style={styles.statRow}>
              <Text style={styles.statLabel}>Out</Text>
              <Money amount={account.spendingPence} color={colors.coral} size={15} />
            </View>
            <View style={styles.statRow}>
              <Text style={styles.statLabel}>Leftover</Text>
              <Text style={[styles.statValue, { color: account.leftoverPence >= 0 ? colors.mint : colors.coral }]}>
                {account.leftoverPence > 0 ? '+' : account.leftoverPence < 0 ? '−' : ''}
                {formatGBP(Math.abs(account.leftoverPence))}
              </Text>
            </View>
          </View>
        ))
      )}

      <Text style={styles.section}>Spending by category</Text>
      <Text style={styles.body}>
        Spending categories in this period, including card purchases. These stay on purchase spend, so they can differ from posted Total out.
        Bars are scaled against the largest category.
      </Text>
      {breakdown.categories.length === 0 ? (
        <Text style={styles.body}>No spending categories in this period yet.</Text>
      ) : (
        breakdown.categories.map((item) => {
          const barWidth = Math.round((item.amountPence / maxCategoryAmount) * 100);
          return (
            <View key={item.key} style={styles.categoryRow}>
              <View style={styles.categoryTop}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.statLabel}>{item.label}</Text>
                  <Text style={styles.accountType}>{Math.round(item.share * 100)}% of spending</Text>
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

      <Text style={styles.section}>Data table</Text>
      <Text style={styles.body}>
        Trends-style monthly inputs for this period — scroll sideways for each month; collapse a block to hide its rows.
      </Text>
      {table.months.length === 0 ? (
        <Text style={styles.body}>No months in this period yet.</Text>
      ) : (
        <Reveal>
          <Card style={styles.tableCard}>
            <View style={styles.tableCardHead}>
              <Text style={styles.tableCardTitle}>Monthly inputs</Text>
              <Text style={styles.tableCardMeta}>
                {table.months.length} month{table.months.length === 1 ? '' : 's'} · {windowLabel}
              </Text>
            </View>
            <TotalsPivotTable
              blocks={[table.summary, ...table.blocks]}
              collapsed={collapsed}
              months={table.months}
              onToggle={(key) => setCollapsed((current) => ({ ...current, [key]: !current[key] }))}
            />
          </Card>
        </Reveal>
      )}

      <Text style={styles.section}>Month-by-month</Text>
      <Text style={styles.body}>Posted money in, money out, and leftover for each month in the window — oldest first.</Text>
      {breakdown.monthly.length === 0 ? (
        <Text style={styles.body}>No months on file yet.</Text>
      ) : (
        breakdown.monthly.map((item) => {
          const leftPrefix = item.leftoverPence > 0 ? '+' : item.leftoverPence < 0 ? '−' : '';
          return (
            <View key={item.month} style={styles.monthBlock}>
              <Text style={styles.monthTitle}>{formatMonthName(item.month)}</Text>
              <View style={styles.statRow}>
                <Text style={styles.statLabel}>In</Text>
                <Money amount={item.incomePence} color={colors.mint} size={15} />
              </View>
              <View style={styles.statRow}>
                <Text style={styles.statLabel}>Out</Text>
                <Money amount={item.spendingPence} color={colors.coral} size={15} />
              </View>
              <View style={styles.statRow}>
                <Text style={styles.statLabel}>Leftover</Text>
                <Text style={[styles.statValue, { color: item.leftoverPence >= 0 ? colors.mint : colors.coral }]}>
                  {leftPrefix}
                  {formatGBP(Math.abs(item.leftoverPence))}
                </Text>
              </View>
            </View>
          );
        })
      )}
    </RevealScrollView>
  );
}

function TotalsPivotTable({
  months,
  blocks,
  collapsed,
  onToggle,
}: {
  months: string[];
  blocks: DataTableBlock[];
  collapsed: Record<string, boolean>;
  onToggle: (key: string) => void;
}) {
  const col = 72;
  return (
    <ScrollView horizontal>
      <View>
        <View style={styles.tableHead}>
          <Text style={[styles.stickyLabel, styles.headCell]}> </Text>
          {months.map((month) => (
            <Text key={month} style={[styles.headCell, { width: col }]}>
              {month.slice(5)}
            </Text>
          ))}
        </View>
        {blocks.map((block) => {
          const key = block.accountId ?? 'summary';
          const isCollapsed = collapsed[key];
          return (
            <View key={key}>
              <HighlightPressable onPress={() => onToggle(key)} style={styles.blockHead}>
                <Text style={styles.blockTitle}>{block.title}</Text>
                <Ionicons color={colors.muted} name={isCollapsed ? 'chevron-down' : 'chevron-up'} size={16} />
              </HighlightPressable>
              {isCollapsed
                ? null
                : block.rows.map((row) => (
                    <View key={row.key} style={styles.tableRow}>
                      <Text style={styles.stickyLabel}>{row.label}</Text>
                      {months.map((month) => {
                        const value = row.values[month];
                        const negative = typeof value === 'number' && value < 0 && row.key === 'savings';
                        return (
                          <Text key={month} style={[styles.cell, { width: col }, negative && styles.cellAmber]}>
                            {value === null || value === undefined ? '—' : formatGBP(value)}
                          </Text>
                        );
                      })}
                    </View>
                  ))}
            </View>
          );
        })}
      </View>
    </ScrollView>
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
  accountTypeInline: { color: colors.muted, fontFamily: fonts.body, fontSize: 12 },
  categoryRow: {
    borderTopColor: colors.hairline,
    borderTopWidth: 1,
    gap: 8,
    paddingVertical: 12,
  },
  categoryTop: { alignItems: 'center', flexDirection: 'row', gap: 12 },
  track: { backgroundColor: colors.track, borderRadius: 99, height: 6, overflow: 'hidden' },
  fill: { backgroundColor: colors.violet, borderRadius: 99, height: 6 },
  monthBlock: { marginTop: 4 },
  monthHead: { alignItems: 'center', flexDirection: 'row', gap: 8, marginTop: 8 },
  monthTitle: { color: colors.lavender, fontFamily: fonts.semibold, fontSize: 13, marginTop: 8 },
  tableCard: { marginTop: 4, overflow: 'hidden', paddingHorizontal: 0, paddingVertical: 12 },
  tableCardHead: { gap: 2, marginBottom: 8, paddingHorizontal: 16 },
  tableCardTitle: { color: colors.pearl, fontFamily: fonts.display, fontSize: 16 },
  tableCardMeta: { color: colors.muted, fontFamily: fonts.body, fontSize: 12 },
  tableHead: { flexDirection: 'row', paddingHorizontal: 16 },
  headCell: { color: colors.muted, fontFamily: fonts.medium, fontSize: 12, paddingVertical: 8 },
  stickyLabel: { color: colors.pearl, fontFamily: fonts.medium, fontSize: 12, paddingRight: 8, width: 120 },
  blockHead: {
    alignItems: 'center',
    backgroundColor: colors.inset,
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 8,
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  blockTitle: { color: colors.pearl, fontFamily: fonts.semibold, fontSize: 13 },
  tableRow: { flexDirection: 'row', paddingHorizontal: 16, paddingVertical: 6 },
  cell: { color: colors.muted, fontFamily: fonts.body, fontSize: 11, fontVariant: ['tabular-nums'] },
  cellAmber: { color: colors.amber },
});
