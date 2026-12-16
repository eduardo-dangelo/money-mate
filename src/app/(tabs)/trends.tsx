import { Ionicons } from '@expo/vector-icons';
import { Fragment, useMemo, useState } from 'react';
import { Pressable, ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Defs, LinearGradient, Path, Rect, Stop, Text as SvgText } from 'react-native-svg';
import { Card, Sheet, Toggle } from '../../components/ui';
import { useLedger } from '../../data/LedgerContext';
import { accountShade, buildBalanceSeries, type BalancePoint } from '../../domain/engine/balanceSeries';
import { buildDataTable } from '../../domain/engine/dataTable';
import { buildTotalsChart, type TotalsBarPeriod } from '../../domain/engine/totalsChart';
import { formatGBP, formatGBPCompact } from '../../domain/money';
import type { BalanceTimelineView, DataTableView as DataTableViewSetting, TrendsView } from '../../domain/types';
import { fonts } from '../../theme/fonts';
import { colors } from '../../theme/tokens';

type Granularity = 'day' | 'week' | 'month' | 'year';

export default function TrendsScreen() {
  const insets = useSafeAreaInsets();
  const { ledger, asOfISO, updateSettings } = useLedger();
  const view = ledger.settings.trendsView;
  const timelineView = ledger.settings.balanceTimelineView;
  const showWhatIOwe = ledger.settings.showWhatIOwe;
  const tableView = ledger.settings.dataTableView;
  const [granularity, setGranularity] = useState<Granularity>('month');
  const [totalsAccounts, setTotalsAccounts] = useState<string[]>([]);
  const [pointSheet, setPointSheet] = useState<BalancePoint | null>(null);
  const [barSheet, setBarSheet] = useState<TotalsBarPeriod | null>(null);
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});

  const balance = useMemo(() => buildBalanceSeries(ledger, asOfISO, granularity), [asOfISO, granularity, ledger]);
  const totalsChart = useMemo(
    () => buildTotalsChart(ledger, asOfISO, totalsAccounts.length ? totalsAccounts : null),
    [asOfISO, ledger, totalsAccounts],
  );
  const table = useMemo(() => buildDataTable(ledger, asOfISO), [asOfISO, ledger]);

  if (ledger.documents.length === 0) {
    return (
      <ScrollView contentContainerStyle={[styles.content, { paddingTop: insets.top + 12, paddingBottom: 40 }]}>
        <Text style={styles.title}>Trends</Text>
        <Text style={styles.subtitle}>Add a statement on Files to see balances and totals over time.</Text>
      </ScrollView>
    );
  }

  return (
    <ScrollView contentContainerStyle={[styles.content, { paddingTop: insets.top + 12, paddingBottom: 110 }]}>
      <Text style={styles.title}>Trends</Text>
      <Text style={styles.subtitle}>Balances, totals, and the underlying numbers.</Text>

      <View style={styles.switchRow}>
        {(
          [
            ['charts', 'Charts'],
            ['table', 'Data table'],
          ] as const
        ).map(([id, label]) => (
          <Pressable
            key={id}
            onPress={() => updateSettings({ trendsView: id as TrendsView })}
            style={[styles.switchItem, view === id && styles.switchOn]}
          >
            <Text style={[styles.switchText, view === id && styles.switchTextOn]}>{label}</Text>
          </Pressable>
        ))}
      </View>

      {view === 'charts' ? (
        <>
          <Card>
            <Text style={styles.cardTitle}>Balance timeline</Text>
            <View style={styles.filters}>
              {(['day', 'week', 'month', 'year'] as const).map((option) => (
                <Pressable key={option} onPress={() => setGranularity(option)} style={[styles.chip, granularity === option && styles.chipOn]}>
                  <Text style={[styles.chipText, granularity === option && styles.chipTextOn]}>
                    {option === 'day' ? 'D' : option === 'week' ? 'W' : option === 'month' ? 'M' : 'Y'}
                  </Text>
                </Pressable>
              ))}
            </View>
            <View style={styles.filters}>
              {(
                [
                  ['overview', 'Overview'],
                  ['by_account', 'By account'],
                ] as const
              ).map(([id, label]) => (
                <Pressable
                  key={id}
                  onPress={() => updateSettings({ balanceTimelineView: id as BalanceTimelineView })}
                  style={[styles.chip, timelineView === id && styles.chipOn]}
                >
                  <Text style={[styles.chipText, timelineView === id && styles.chipTextOn]}>{label}</Text>
                </Pressable>
              ))}
            </View>
            <View style={styles.legend}>
              <LegendDot color={colors.violet} label="Total" />
              <LegendDot color={colors.lavender} label="Bank" />
              <LegendDot color={colors.mint} label="Net" />
            </View>
            <BalanceChart
              onSelect={setPointSheet}
              points={balance.points}
              showOwed={showWhatIOwe}
              view={timelineView}
            />
            {balance.missingBalances ? <Text style={styles.note}>Some balances are missing — the line may skip a period.</Text> : null}
            <View style={styles.oweRow}>
              <Text style={styles.oweLabel}>Show what I owe</Text>
              <Toggle value={showWhatIOwe} onValueChange={(next) => updateSettings({ showWhatIOwe: next })} />
            </View>
          </Card>

          <Card>
            <Text style={styles.cardTitle}>Totals</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipScroll}>
              <Pressable onPress={() => setTotalsAccounts([])} style={[styles.chip, totalsAccounts.length === 0 && styles.chipOn]}>
                <Text style={[styles.chipText, totalsAccounts.length === 0 && styles.chipTextOn]}>All</Text>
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
            <TotalsBars hasCredit={totalsChart.hasCreditCards} onSelect={setBarSheet} periods={totalsChart.periods} />
          </Card>
        </>
      ) : (
        <Card style={{ paddingHorizontal: 0 }}>
          <View style={{ paddingHorizontal: 16 }}>
            <View style={styles.cardHead}>
              <Text style={styles.cardTitle}>Data table</Text>
              <Pressable onPress={() => void exportCsv(table)} style={styles.exportBtn}>
                <Ionicons color={colors.lavender} name="download-outline" size={18} />
                <Text style={styles.exportText}>CSV</Text>
              </Pressable>
            </View>
            <View style={styles.filters}>
              {(
                [
                  ['by_account', 'By account'],
                  ['transactions', 'Transactions'],
                ] as const
              ).map(([id, label]) => (
                <Pressable
                  key={id}
                  onPress={() => updateSettings({ dataTableView: id as DataTableViewSetting })}
                  style={[styles.chip, tableView === id && styles.chipOn]}
                >
                  <Text style={[styles.chipText, tableView === id && styles.chipTextOn]}>{label}</Text>
                </Pressable>
              ))}
            </View>
          </View>
          <PivotTable
            collapsed={collapsed}
            months={table.months}
            onToggle={(key) => setCollapsed((current) => ({ ...current, [key]: !current[key] }))}
            blocks={tableView === 'by_account' ? [table.summary, ...table.blocks] : [table.summary]}
          />
        </Card>
      )}

      <Sheet onClose={() => setPointSheet(null)} visible={Boolean(pointSheet)}>
        {pointSheet ? (
          <>
            <Text style={styles.cardTitle}>{pointSheet.period}</Text>
            <Row label="Total" amount={pointSheet.totalPence} />
            <Row label="Bank" amount={pointSheet.bankPence} />
            <Row label="Net" amount={pointSheet.netPence} signed />
            {showWhatIOwe ? (
              <>
                <Row label="What I owe" amount={pointSheet.owedPence} />
                <Row label="Net worth" amount={pointSheet.totalPence - pointSheet.owedPence} signed />
              </>
            ) : null}
            {pointSheet.byAccount.map((account) => (
              <Row key={account.accountId} label={account.name} amount={account.balancePence} />
            ))}
          </>
        ) : null}
      </Sheet>

      <Sheet onClose={() => setBarSheet(null)} visible={Boolean(barSheet)}>
        {barSheet ? (
          <>
            <Text style={styles.cardTitle}>{barSheet.period}</Text>
            <Row label="Income" amount={barSheet.incomePence} />
            <Row label="Expenses" amount={barSheet.expensesPence} />
            {totalsChart.hasCreditCards ? <Row label="Credit card" amount={barSheet.creditCardPence} /> : null}
            <Row label="Net" amount={barSheet.netPence} signed />
            <Pressable
              onPress={() => {
                setBarSheet(null);
                updateSettings({ trendsView: 'table' });
              }}
              style={styles.jump}
            >
              <Text style={styles.jumpText}>Jump to data table →</Text>
            </Pressable>
          </>
        ) : null}
      </Sheet>
    </ScrollView>
  );
}

function Row({ label, amount, signed }: { label: string; amount: number; signed?: boolean }) {
  return (
    <View style={styles.sheetRow}>
      <Text style={styles.sheetLabel}>{label}</Text>
      <Text style={{ color: signed ? (amount >= 0 ? colors.mint : colors.amber) : colors.pearl, fontFamily: fonts.semibold, fontSize: 15 }}>
        {signed && amount > 0 ? '+' : ''}
        {signed && amount < 0 ? '−' : ''}
        {formatGBP(Math.abs(amount))}
      </Text>
    </View>
  );
}

function LegendDot({ color, label }: { color: string; label: string }) {
  return (
    <View style={styles.legendItem}>
      <View style={[styles.legendSwatch, { backgroundColor: color }]} />
      <Text style={styles.legendText}>{label}</Text>
    </View>
  );
}

function BalanceChart({
  points,
  view,
  showOwed,
  onSelect,
}: {
  points: BalancePoint[];
  view: BalanceTimelineView;
  showOwed: boolean;
  onSelect: (point: BalancePoint) => void;
}) {
  const [width, setWidth] = useState(0);
  const height = 220;
  const pad = { left: 44, right: 10, top: 24, bottom: 28 };
  const values = points.flatMap((point) => [point.totalPence, point.bankPence, point.netPence, showOwed ? -point.owedPence : 0]);
  const max = Math.max(...values, 1);
  const min = Math.min(...values, 0);
  const span = Math.max(max - min, 1);
  const innerW = Math.max(width - pad.left - pad.right, 1);
  const innerH = height - pad.top - pad.bottom;
  const xAt = (index: number) => pad.left + (points.length === 1 ? innerW / 2 : (index / (points.length - 1)) * innerW);
  const yAt = (pence: number) => pad.top + innerH - ((pence - min) / span) * innerH;
  const zeroY = yAt(0);

  const totalPts = points.map((point, index) => ({ x: xAt(index), y: yAt(point.totalPence) }));
  const bankPts = points.map((point, index) => ({ x: xAt(index), y: yAt(point.bankPence) }));
  const netPts = points.map((point, index) => ({ x: xAt(index), y: yAt(point.netPence) }));

  return (
    <View onLayout={(event) => setWidth(event.nativeEvent.layout.width)} style={{ height }}>
      {width > 0 ? (
        <Svg height={height} width={width}>
          <Defs>
            <LinearGradient id="totalFill" x1="0" x2="0" y1="0" y2="1">
              <Stop offset="0" stopColor={colors.violet} stopOpacity="0.28" />
              <Stop offset="1" stopColor={colors.violet} stopOpacity="0.02" />
            </LinearGradient>
            <LinearGradient id="bankFill" x1="0" x2="0" y1="0" y2="1">
              <Stop offset="0" stopColor={colors.lavender} stopOpacity="0.22" />
              <Stop offset="1" stopColor={colors.lavender} stopOpacity="0.02" />
            </LinearGradient>
            <LinearGradient id="netFill" x1="0" x2="0" y1="0" y2="1">
              <Stop offset="0" stopColor={colors.mint} stopOpacity="0.2" />
              <Stop offset="1" stopColor={colors.mint} stopOpacity="0.02" />
            </LinearGradient>
          </Defs>
          <Path d={`M${pad.left},${zeroY} H${width - pad.right}`} stroke={colors.hairline} strokeWidth={1} />
          {view === 'overview' ? (
            <>
              <Path d={areaPath(totalPts, zeroY)} fill="url(#totalFill)" />
              <Path d={linePath(totalPts)} fill="none" stroke={colors.violet} strokeWidth={2.5} />
              <Path d={areaPath(bankPts, zeroY)} fill="url(#bankFill)" />
              <Path d={linePath(bankPts)} fill="none" stroke={colors.lavender} strokeWidth={2} />
              <Path d={areaPath(netPts, zeroY)} fill="url(#netFill)" />
              <Path d={linePath(netPts)} fill="none" stroke={colors.mint} strokeWidth={2} />
              {points.map((point, index) => (
                <Fragment key={point.period}>
                  <Circle cx={netPts[index]!.x} cy={netPts[index]!.y} fill={colors.mint} r={3.5} onPress={() => onSelect(point)} />
                  <SvgText
                    fill={point.netPence >= 0 ? colors.mint : colors.amber}
                    fontSize="10"
                    textAnchor="middle"
                    x={netPts[index]!.x}
                    y={netPts[index]!.y + (point.netPence >= 0 ? -8 : 14)}
                  >
                    {formatGBPCompact(point.netPence)}
                  </SvgText>
                </Fragment>
              ))}
            </>
          ) : (
            points[0]?.byAccount.map((account, accountIndex) => {
              const series = points.map((point, index) => ({
                x: xAt(index),
                y: yAt(point.byAccount.find((item) => item.accountId === account.accountId)?.balancePence ?? 0),
              }));
              return <Path key={account.accountId} d={linePath(series)} fill="none" stroke={accountShade(accountIndex)} strokeWidth={2} />;
            })
          )}
          {showOwed
            ? points.map((point, index) => {
                const next = points[index + 1];
                if (!next) return null;
                return (
                  <Path
                    key={`owed-${point.period}`}
                    d={`M${xAt(index)},${yAt(-point.owedPence)} L${xAt(index + 1)},${yAt(-next.owedPence)}`}
                    fill="none"
                    stroke={colors.amber}
                    strokeDasharray="4 4"
                    strokeWidth={1.5}
                  />
                );
              })
            : null}
          {points.map((point, index) => (
            <SvgText key={point.period} fill={colors.muted} fontSize="10" textAnchor="middle" x={xAt(index)} y={height - 6}>
              {point.label}
            </SvgText>
          ))}
          <SvgText fill={colors.muted} fontSize="10" x={0} y={pad.top + 4}>
            {formatGBPCompact(max)}
          </SvgText>
          <SvgText fill={colors.muted} fontSize="10" x={0} y={zeroY + 4}>
            0
          </SvgText>
        </Svg>
      ) : null}
    </View>
  );
}

function TotalsBars({
  periods,
  hasCredit,
  onSelect,
}: {
  periods: TotalsBarPeriod[];
  hasCredit: boolean;
  onSelect: (period: TotalsBarPeriod) => void;
}) {
  const series = hasCredit ? 4 : 3;
  const bar = 16;
  const gap = 4;
  const groupGap = bar;
  const groupWidth = series * bar + (series - 1) * gap + groupGap;
  const width = Math.max(periods.length * groupWidth + 20, 320);
  const height = 200;
  const max = Math.max(...periods.flatMap((item) => [item.incomePence, item.expensesPence, item.creditCardPence, Math.abs(item.netPence)]), 1);
  const chartH = height - 40;

  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false}>
      <Svg height={height} width={width}>
        {periods.map((item, index) => {
          const base = 10 + index * groupWidth;
          const bars = [
            { value: item.incomePence, color: colors.mint },
            { value: item.expensesPence, color: colors.violet },
            ...(hasCredit ? [{ value: item.creditCardPence, color: colors.amber }] : []),
            { value: item.netPence, color: item.netPence >= 0 ? colors.lavender : colors.amber },
          ];
          return (
            <Fragment key={item.period}>
              {bars.map((entry, barIndex) => {
                const h = (Math.abs(entry.value) / max) * (chartH - 20);
                const x = base + barIndex * (bar + gap);
                const y = chartH - h;
                return (
                  <Fragment key={`${item.period}-${barIndex}`}>
                    <Rect fill={entry.color} height={h} onPress={() => onSelect(item)} rx={3} width={bar} x={x} y={y} />
                    <SvgText fill={colors.muted} fontSize="8" textAnchor="middle" x={x + bar / 2} y={y - 4}>
                      {formatGBPCompact(entry.value)}
                    </SvgText>
                  </Fragment>
                );
              })}
              <SvgText fill={colors.muted} fontSize="10" textAnchor="middle" x={base + (series * (bar + gap)) / 2} y={height - 8}>
                {item.label}
              </SvgText>
            </Fragment>
          );
        })}
      </Svg>
    </ScrollView>
  );
}

function PivotTable({
  months,
  blocks,
  collapsed,
  onToggle,
}: {
  months: string[];
  blocks: ReturnType<typeof buildDataTable>['blocks'];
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
              <Pressable onPress={() => onToggle(key)} style={styles.blockHead}>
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

function linePath(points: { x: number; y: number }[]): string {
  if (points.length === 0) return '';
  return points.map((point, index) => `${index === 0 ? 'M' : 'L'}${point.x},${point.y}`).join(' ');
}

function areaPath(points: { x: number; y: number }[], baseline: number): string {
  if (points.length === 0) return '';
  const line = linePath(points);
  const first = points[0]!;
  const last = points[points.length - 1]!;
  return `${line} L${last.x},${baseline} L${first.x},${baseline} Z`;
}

async function exportCsv(table: ReturnType<typeof buildDataTable>) {
  const header = ['Block', 'Row', ...table.months].join(',');
  const lines = [table.summary, ...table.blocks].flatMap((block) =>
    block.rows.map((row) =>
      [
        block.title,
        row.label,
        ...table.months.map((month) =>
          row.values[month] === null || row.values[month] === undefined ? '' : (row.values[month]! / 100).toFixed(2),
        ),
      ].join(','),
    ),
  );
  await Share.share({ message: [header, ...lines].join('\n'), title: 'Money Mate table' });
}

const styles = StyleSheet.create({
  content: { gap: 14, paddingHorizontal: 16 },
  title: { color: colors.pearl, fontFamily: fonts.hero, fontSize: 32, letterSpacing: -1 },
  subtitle: { color: colors.muted, fontFamily: fonts.body, fontSize: 15, lineHeight: 22, marginTop: -6 },
  switchRow: { backgroundColor: colors.card, borderRadius: 14, flexDirection: 'row', padding: 4 },
  switchItem: { alignItems: 'center', borderRadius: 12, flex: 1, paddingVertical: 10 },
  switchOn: { backgroundColor: colors.inset },
  switchText: { color: colors.muted, fontFamily: fonts.medium, fontSize: 14 },
  switchTextOn: { color: colors.pearl },
  cardTitle: { color: colors.pearl, fontFamily: fonts.display, fontSize: 18, marginBottom: 10 },
  cardHead: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' },
  filters: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 10 },
  chipScroll: { gap: 8, marginBottom: 12 },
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
  legend: { flexDirection: 'row', gap: 14, marginBottom: 8 },
  legendItem: { alignItems: 'center', flexDirection: 'row', gap: 6 },
  legendSwatch: { borderRadius: 4, height: 8, width: 8 },
  legendText: { color: colors.muted, fontFamily: fonts.medium, fontSize: 12 },
  note: { color: colors.muted, fontFamily: fonts.body, fontSize: 12, marginTop: 8 },
  oweRow: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', marginTop: 12 },
  oweLabel: { color: colors.pearl, fontFamily: fonts.medium, fontSize: 14 },
  sheetRow: { borderTopColor: colors.hairline, borderTopWidth: 1, flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 10 },
  sheetLabel: { color: colors.muted, fontFamily: fonts.medium, fontSize: 14 },
  jump: { marginTop: 14 },
  jumpText: { color: colors.lavender, fontFamily: fonts.semibold, fontSize: 14 },
  exportBtn: { alignItems: 'center', flexDirection: 'row', gap: 4 },
  exportText: { color: colors.lavender, fontFamily: fonts.medium, fontSize: 13 },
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
