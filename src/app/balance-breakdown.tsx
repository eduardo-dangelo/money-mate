import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Reveal, RevealScrollView } from '../components/StaggerEnter';
import { Card, Money } from '../components/ui';
import { useLedger } from '../data/LedgerContext';
import { addMonths, formatMonthName, monthKey } from '../domain/dates';
import {
  buildBalanceBreakdown,
  buildBalancePivotTable,
  type BalancePivotBlock,
} from '../domain/engine/balanceSeries';
import { listMonths } from '../domain/engine/snapshot';
import { formatGBP } from '../domain/money';
import { fonts } from '../theme/fonts';
import { colors } from '../theme/tokens';

type SparklineRange = 'all' | '5y' | '1y' | 'ytd';

function parseRange(value: string | string[] | undefined): SparklineRange {
  const raw = Array.isArray(value) ? value[0] : value;
  if (raw === 'all' || raw === '5y' || raw === '1y' || raw === 'ytd') return raw;
  return 'all';
}

function sparklineBounds(
  range: SparklineRange,
  asOfISO: string,
  earliestMonth: string | null,
): { fromMonth: string; toMonth: string } | null {
  const asOfMonth = monthKey(asOfISO);
  if (!earliestMonth) return null;
  if (range === 'all') return { fromMonth: earliestMonth, toMonth: asOfMonth };
  if (range === 'ytd') return { fromMonth: `${asOfMonth.slice(0, 4)}-01`, toMonth: asOfMonth };
  if (range === '1y') return { fromMonth: addMonths(asOfISO, -12).slice(0, 7), toMonth: asOfMonth };
  return { fromMonth: addMonths(`${asOfMonth}-01`, -59).slice(0, 7), toMonth: asOfMonth };
}

function rangeLabel(range: SparklineRange, asOfISO: string): string {
  if (range === 'all') return 'All time';
  if (range === '5y') return '5 years';
  if (range === '1y') return '1 year';
  return monthKey(asOfISO).slice(0, 4);
}

function accountTypeLabel(type: string): string {
  if (type === 'current') return 'Current account';
  if (type === 'savings') return 'Savings';
  if (type === 'investment') return 'Investment';
  return type;
}

export default function BalanceBreakdownScreen() {
  const insets = useSafeAreaInsets();
  const { ledger, asOfISO } = useLedger();
  const params = useLocalSearchParams<{ range?: string }>();
  const range = parseRange(params.range);
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});

  const balanceMonths = useMemo(
    () => listMonths(ledger).filter((month) => month <= monthKey(asOfISO)),
    [asOfISO, ledger],
  );
  const earliestMonth = balanceMonths[balanceMonths.length - 1] ?? null;
  const bounds = useMemo(
    () => sparklineBounds(range, asOfISO, earliestMonth),
    [asOfISO, earliestMonth, range],
  );

  const breakdown = useMemo(() => {
    if (!bounds) {
      return {
        rows: [],
        historyCount: 0,
        currentTotalPence: 0,
        currentBankPence: 0,
        currentInvestmentPence: 0,
        monthlyDeltaPence: 0,
        accounts: [],
        missingBalances: false,
      };
    }
    return buildBalanceBreakdown(ledger, asOfISO, bounds);
  }, [asOfISO, bounds, ledger]);

  const pivot = useMemo(() => buildBalancePivotTable(breakdown.rows), [breakdown.rows]);

  const windowLabel =
    breakdown.historyCount > 0
      ? `${formatMonthName(breakdown.rows[0]!.period)} – ${formatMonthName(breakdown.rows[breakdown.historyCount - 1]!.period)}`
      : 'No months on file yet';
  const deltaPrefix = breakdown.monthlyDeltaPence > 0 ? '+' : breakdown.monthlyDeltaPence < 0 ? '−' : '';

  return (
    <RevealScrollView contentContainerStyle={[styles.content, { paddingTop: insets.top + 8, paddingBottom: 48 }]}>
      <Pressable onPress={() => router.back()} style={styles.back}>
        <Ionicons color={colors.lavender} name="chevron-back" size={22} />
        <Text style={styles.backText}>Snapshot</Text>
      </Pressable>

      <Text style={styles.title}>Account balance breakdown</Text>
      <Text style={styles.subtitle}>
        Every month on the Account balance chart — history first, then the short look-ahead — plus the figures behind the line.
      </Text>

      <Reveal style={styles.hero}>
        <Text style={styles.heroScore}>{formatGBP(breakdown.currentTotalPence)}</Text>
        <Text style={styles.heroOutOf}>combined total today</Text>
        <Text style={styles.heroSentence}>
          {formatGBP(breakdown.currentBankPence)} in banks + {formatGBP(breakdown.currentInvestmentPence)} in investments ·{' '}
          {rangeLabel(range, asOfISO)} ({windowLabel}).
        </Text>
      </Reveal>

      <Text style={styles.section}>How the chart is built</Text>
      <Text style={styles.body}>
        We plot your combined bank and investment balances at the end of each real month on file in the selected range. The solid line is
        history; the dashed stretch looks ahead three months using your usual monthly change (structural surplus or shortfall plus any active
        Plan savings tweaks). Credit-card balances stay out of the total.
      </Text>
      <Text style={styles.formula}>Look-ahead month = last total + (monthly change × months ahead)</Text>

      <Text style={styles.section}>Numbers we used</Text>
      <View style={styles.statRow}>
        <Text style={styles.statLabel}>Chart range</Text>
        <Text style={styles.statValue}>{rangeLabel(range, asOfISO)}</Text>
      </View>
      <View style={styles.statRow}>
        <Text style={styles.statLabel}>History months</Text>
        <Text style={styles.statValue}>{breakdown.historyCount}</Text>
      </View>
      <View style={styles.statRow}>
        <Text style={styles.statLabel}>Combined total</Text>
        <Money amount={breakdown.currentTotalPence} size={15} />
      </View>
      <View style={styles.statRow}>
        <Text style={styles.statLabel}>Bank balances</Text>
        <Money amount={breakdown.currentBankPence} size={15} />
      </View>
      <View style={styles.statRow}>
        <Text style={styles.statLabel}>Investment balances</Text>
        <Money amount={breakdown.currentInvestmentPence} size={15} />
      </View>
      <View style={styles.statRow}>
        <Text style={styles.statLabel}>Monthly look-ahead change</Text>
        <Text style={[styles.statValue, { color: breakdown.monthlyDeltaPence >= 0 ? colors.mint : colors.coral }]}>
          {deltaPrefix}
          {formatGBP(Math.abs(breakdown.monthlyDeltaPence))}
        </Text>
      </View>

      <Text style={styles.section}>Accounts in the total</Text>
      <Text style={styles.body}>Latest bank and investment figures that make up today’s combined total:</Text>
      {breakdown.accounts.length === 0 ? (
        <Text style={styles.body}>No bank or investment accounts yet.</Text>
      ) : (
        breakdown.accounts.map((account) => (
          <View key={account.id} style={styles.statRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.statLabel}>{account.name}</Text>
              <Text style={styles.accountType}>{accountTypeLabel(account.type)}</Text>
            </View>
            <Money amount={account.balancePence} size={15} />
          </View>
        ))
      )}

      <Text style={styles.section}>Data table</Text>
      <Text style={styles.body}>
        Logged months in this chart range — the same inputs behind the Account balance line. Scroll sideways for each month; collapse a block to
        hide its rows.
      </Text>
      {pivot.months.length === 0 ? (
        <Text style={styles.body}>No logged months in this range yet.</Text>
      ) : (
        <Reveal>
          <Card style={styles.tableCard}>
            <View style={styles.tableCardHead}>
              <Text style={styles.tableCardTitle}>Monthly inputs</Text>
              <Text style={styles.tableCardMeta}>
                {pivot.months.length} month{pivot.months.length === 1 ? '' : 's'} · {windowLabel}
              </Text>
            </View>
            <BalancePivotTable
              blocks={pivot.blocks}
              collapsed={collapsed}
              months={pivot.months}
              onToggle={(key) => setCollapsed((current) => ({ ...current, [key]: !current[key] }))}
            />
          </Card>
        </Reveal>
      )}

      <Text style={styles.section}>Month-by-month</Text>
      <Text style={styles.body}>
        In chart order — oldest history first, then the three projected months. Change is versus the previous month’s combined total. Net is
        income minus out for that month (history only).
      </Text>
      {breakdown.rows.length === 0 ? (
        <Text style={styles.body}>No balance months on file yet.</Text>
      ) : (
        breakdown.rows.map((row) => {
          const changePrefix = row.changePence == null ? '' : row.changePence > 0 ? '+' : row.changePence < 0 ? '−' : '';
          const netPrefix = row.netPence > 0 ? '+' : row.netPence < 0 ? '−' : '';
          return (
            <View key={`${row.period}-${row.projected ? 'p' : 'h'}`} style={styles.monthBlock}>
              <View style={styles.monthHead}>
                <Text style={styles.monthTitle}>{formatMonthName(row.period)}</Text>
                {row.projected ? <Text style={styles.badge}>Projected</Text> : null}
              </View>
              <View style={styles.statRow}>
                <Text style={styles.statLabel}>Combined total</Text>
                <Money amount={row.totalPence} size={15} />
              </View>
              <View style={styles.statRow}>
                <Text style={styles.statLabel}>Bank</Text>
                <Money amount={row.bankPence} size={15} />
              </View>
              <View style={styles.statRow}>
                <Text style={styles.statLabel}>Investments</Text>
                <Money amount={row.investmentPence} size={15} />
              </View>
              <View style={styles.statRow}>
                <Text style={styles.statLabel}>Change vs prior month</Text>
                <Text
                  style={[
                    styles.statValue,
                    {
                      color:
                        row.changePence == null ? colors.muted : row.changePence >= 0 ? colors.mint : colors.coral,
                    },
                  ]}
                >
                  {row.changePence == null ? '—' : `${changePrefix}${formatGBP(Math.abs(row.changePence))}`}
                </Text>
              </View>
              {row.projected ? null : (
                <View style={styles.statRow}>
                  <Text style={styles.statLabel}>Net (in − out)</Text>
                  <Text style={[styles.statValue, { color: row.netPence >= 0 ? colors.mint : colors.coral }]}>
                    {netPrefix}
                    {formatGBP(Math.abs(row.netPence))}
                  </Text>
                </View>
              )}
            </View>
          );
        })
      )}
    </RevealScrollView>
  );
}

function BalancePivotTable({
  months,
  blocks,
  collapsed,
  onToggle,
}: {
  months: string[];
  blocks: BalancePivotBlock[];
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
          const isCollapsed = collapsed[block.id];
          return (
            <View key={block.id}>
              <Pressable onPress={() => onToggle(block.id)} style={styles.blockHead}>
                <Text style={styles.blockTitle}>{block.title}</Text>
                <Ionicons color={colors.muted} name={isCollapsed ? 'chevron-down' : 'chevron-up'} size={16} />
              </Pressable>
              {isCollapsed
                ? null
                : block.rows.map((row) => (
                    <View key={row.key} style={styles.tableRow}>
                      <Text style={styles.stickyLabel}>{row.label}</Text>
                      {months.map((month) => {
                        const value = row.values[month];
                        const signedNegative = row.signed && typeof value === 'number' && value < 0;
                        const signedPositive = row.signed && typeof value === 'number' && value > 0;
                        return (
                          <Text
                            key={month}
                            style={[
                              styles.cell,
                              { width: col },
                              signedNegative && styles.cellNegative,
                              signedPositive && styles.cellPositive,
                            ]}
                          >
                            {value === null || value === undefined
                              ? '—'
                              : row.signed
                                ? `${value > 0 ? '+' : value < 0 ? '−' : ''}${formatGBP(Math.abs(value))}`
                                : formatGBP(value)}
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
    gap: 8,
    marginTop: 8,
    padding: 16,
  },
  heroScore: { color: colors.pearl, fontFamily: fonts.hero, fontSize: 44, letterSpacing: -1.2 },
  heroOutOf: { color: colors.muted, fontFamily: fonts.medium, fontSize: 13, marginTop: -6 },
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
  monthBlock: { marginTop: 4 },
  monthHead: { alignItems: 'center', flexDirection: 'row', gap: 8, marginTop: 8 },
  monthTitle: { color: colors.lavender, fontFamily: fonts.semibold, fontSize: 13 },
  badge: {
    color: colors.lavender,
    fontFamily: fonts.medium,
    fontSize: 11,
    letterSpacing: 0.2,
    opacity: 0.85,
  },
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
  cellPositive: { color: colors.mint },
  cellNegative: { color: colors.amber },
});
