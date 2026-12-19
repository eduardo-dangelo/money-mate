import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Reveal, RevealScrollView } from '../components/StaggerEnter';
import { Money } from '../components/ui';
import { useLedger } from '../data/LedgerContext';
import { formatMonthName } from '../domain/dates';
import { buildFuBreakdown } from '../domain/engine/fuMoney';
import { formatGBP } from '../domain/money';
import { fonts } from '../theme/fonts';
import { colors } from '../theme/tokens';

function accountTypeLabel(type: string): string {
  if (type === 'current') return 'Current account';
  if (type === 'savings') return 'Savings';
  if (type === 'investment') return 'Investment';
  return type;
}

export default function FuBreakdownScreen() {
  const insets = useSafeAreaInsets();
  const { ledger, asOfISO } = useLedger();
  const breakdown = useMemo(() => buildFuBreakdown(ledger, asOfISO), [asOfISO, ledger]);
  const windowLabel =
    breakdown.windowMonths.length > 0
      ? `${formatMonthName(breakdown.windowMonths[breakdown.windowMonths.length - 1]!)} – ${formatMonthName(breakdown.windowMonths[0]!)}`
      : 'No months on file yet';

  return (
    <RevealScrollView contentContainerStyle={[styles.content, { paddingTop: insets.top + 8, paddingBottom: 48 }]}>
      <Pressable onPress={() => router.back()} style={styles.back}>
        <Ionicons color={colors.lavender} name="chevron-back" size={22} />
        <Text style={styles.backText}>Snapshot</Text>
      </Pressable>

      <Text style={styles.title}>FU money breakdown</Text>
      <Text style={styles.subtitle}>
        A plain-English walkthrough of the numbers behind your FU runway — how many months your balances would cover.
      </Text>

      <Reveal style={styles.hero}>
        <Text style={styles.heroScore}>{breakdown.runwayMonths.toFixed(1)}</Text>
        <Text style={styles.heroOutOf}>months of runway</Text>
        <Text style={styles.heroSentence}>
          {formatGBP(breakdown.totalBalancesPence)} across your cushion ÷ {formatGBP(breakdown.stressAdjustedMonthlySpendingPence)}{' '}
          stress-adjusted monthly spending.
        </Text>
      </Reveal>

      <Text style={styles.section}>How FU months are worked out</Text>
      <Text style={styles.body}>
        We add up the money you hold in bank and investment accounts from the last {breakdown.monthCount} complete months ({windowLabel}). While
        income is still coming in, we keep your normal average spend. Once income stops and the cushion is draining, we assume you’d spend a
        little less — then divide balances by that stress-adjusted rate.
      </Text>
      <Text style={styles.formula}>
        FU months = total balances ÷ stress-adjusted spend ({breakdown.stressSpendReductionPct}% below average)
      </Text>

      <Text style={styles.section}>Numbers we used</Text>
      <View style={styles.statRow}>
        <Text style={styles.statLabel}>Total balances</Text>
        <Money amount={breakdown.totalBalancesPence} size={15} />
      </View>
      <View style={styles.statRow}>
        <Text style={styles.statLabel}>Bank balances</Text>
        <Money amount={breakdown.bankBalancesPence} size={15} />
      </View>
      <View style={styles.statRow}>
        <Text style={styles.statLabel}>Investment balances</Text>
        <Money amount={breakdown.investmentBalancesPence} size={15} />
      </View>
      <View style={styles.statRow}>
        <Text style={styles.statLabel}>Average monthly spending</Text>
        <Money amount={breakdown.averageMonthlySpendingPence} size={15} />
      </View>
      <View style={styles.statRow}>
        <Text style={styles.statLabel}>Stress-adjusted spend</Text>
        <Money amount={breakdown.stressAdjustedMonthlySpendingPence} size={15} />
      </View>
      <View style={styles.statRow}>
        <Text style={styles.statLabel}>Average monthly income</Text>
        <Money amount={breakdown.averageIncomePence} size={15} />
      </View>
      <View style={styles.statRow}>
        <Text style={styles.statLabel}>Average leftover</Text>
        <Money
          amount={breakdown.surplusPence}
          color={breakdown.surplusPence >= 0 ? colors.mint : colors.coral}
          size={15}
        />
      </View>
      <View style={styles.statRow}>
        <Text style={styles.statLabel}>FU runway</Text>
        <Text style={styles.statValue}>{breakdown.runwayMonths.toFixed(1)} months</Text>
      </View>

      <Text style={styles.section}>Accounts in the cushion</Text>
      <Text style={styles.body}>
        Only bank and investment balances count. Credit cards and loans are left out. Latest figures on file:
      </Text>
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

      <Text style={styles.section}>Month-by-month</Text>
      <Text style={styles.body}>
        Spending in each month of the FU window — the figures behind the average — plus leftover (income minus spending) for context. The
        stress-adjusted line is an assumption for a no-income drain, not what you actually spent.
      </Text>
      <Text style={styles.assumption}>
        Assumption — stress-adjusted spend: {breakdown.stressSpendReductionPct}% below average (
        {formatGBP(breakdown.stressAdjustedMonthlySpendingPence)} / month)
      </Text>
      {breakdown.monthly.map((item) => (
        <View key={item.month} style={styles.monthBlock}>
          <Text style={styles.monthTitle}>{formatMonthName(item.month)}</Text>
          <View style={styles.statRow}>
            <Text style={styles.statLabel}>Spending</Text>
            <Money amount={item.spendingPence} size={15} />
          </View>
          <View style={styles.statRow}>
            <Text style={styles.statLabel}>Stress-adjusted spend: {breakdown.stressSpendReductionPct}% below average</Text>
            <Money amount={item.stressAdjustedSpendingPence} size={15} />
          </View>
          <View style={styles.statRow}>
            <Text style={styles.statLabel}>Income</Text>
            <Money amount={item.incomePence} size={15} />
          </View>
          <View style={styles.statRow}>
            <Text style={styles.statLabel}>Leftover</Text>
            <Text style={[styles.statValue, { color: item.leftoverPence >= 0 ? colors.mint : colors.coral }]}>
              {item.leftoverPence >= 0 ? '+' : '−'}
              {formatGBP(Math.abs(item.leftoverPence))}
            </Text>
          </View>
        </View>
      ))}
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
  assumption: {
    color: colors.lavender,
    fontFamily: fonts.medium,
    fontSize: 13,
    lineHeight: 19,
    marginTop: 2,
  },
  monthBlock: { marginTop: 4 },
  monthTitle: { color: colors.lavender, fontFamily: fonts.semibold, fontSize: 13, marginTop: 8 },
});
