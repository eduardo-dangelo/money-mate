import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Reveal, RevealScrollView } from '../components/StaggerEnter';
import { Money } from '../components/ui';
import { useLedger } from '../data/LedgerContext';
import { formatMonthName } from '../domain/dates';
import { buildHealthAnalysis, type HealthBand } from '../domain/engine/health';
import { formatGBP } from '../domain/money';
import { fonts } from '../theme/fonts';
import { colors } from '../theme/tokens';

function bandLabel(band: HealthBand | null): string {
  if (band === 'thriving') return 'Thriving';
  if (band === 'steady') return 'Steady';
  if (band === 'tight') return 'Tight';
  if (band === 'needs_care') return 'Needs care';
  return 'Unavailable';
}

function bandColor(band: HealthBand | null): string {
  if (band === 'thriving') return colors.mint;
  if (band === 'steady') return colors.lavender;
  return colors.amber;
}

function accountTypeLabel(type: string): string {
  if (type === 'current') return 'Current account';
  if (type === 'savings') return 'Savings';
  if (type === 'investment') return 'Investment';
  return type;
}

export default function HealthAnalysisScreen() {
  const insets = useSafeAreaInsets();
  const { ledger, asOfISO } = useLedger();
  const analysis = useMemo(() => buildHealthAnalysis(ledger, asOfISO), [asOfISO, ledger]);
  const score = analysis.score ?? 0;
  const windowLabel =
    analysis.windowMonths.length > 0
      ? `${formatMonthName(analysis.windowMonths[analysis.windowMonths.length - 1]!)} – ${formatMonthName(analysis.windowMonths[0]!)}`
      : 'No months on file yet';

  return (
    <RevealScrollView contentContainerStyle={[styles.content, { paddingTop: insets.top + 8, paddingBottom: 48 }]}>
      <Pressable onPress={() => router.back()} style={styles.back}>
        <Ionicons color={colors.lavender} name="chevron-back" size={22} />
        <Text style={styles.backText}>Snapshot</Text>
      </Pressable>

      <Text style={styles.title}>Full health analysis</Text>
      <Text style={styles.subtitle}>
        A plain-English walkthrough of the numbers behind your account health score.
      </Text>

      <Reveal style={styles.hero}>
        <Text style={styles.heroScore}>{analysis.needsIncome ? '—' : score}</Text>
        <Text style={styles.heroOutOf}>out of 100</Text>
        <View style={[styles.bandPill, { backgroundColor: `${bandColor(analysis.band)}22`, borderColor: bandColor(analysis.band) }]}>
          <Text style={[styles.bandText, { color: bandColor(analysis.band) }]}>{bandLabel(analysis.band)}</Text>
        </View>
        <Text style={styles.heroSentence}>{analysis.sentence}</Text>
      </Reveal>

      <Text style={styles.section}>How the score is built</Text>
      <Text style={styles.body}>
        We blend four ingredients from your last {analysis.monthCount} complete months ({windowLabel}). Each part is scored from 0–100, then
        weighted and added together.
      </Text>
      <Text style={styles.formula}>
        Score = 40% surplus + 20% months in the black + 20% essentials headroom + 20% FU runway
      </Text>

      {analysis.needsIncome ? (
        <Text style={styles.body}>Add income on a statement to unlock the full breakdown.</Text>
      ) : (
        analysis.factors.map((factor) => (
          <View key={factor.key} style={styles.factor}>
            <View style={styles.factorHead}>
              <Text style={styles.factorLabel}>{factor.label}</Text>
              <Text style={styles.factorWeight}>{Math.round(factor.weight * 100)}% · {factor.weighted} pts</Text>
            </View>
            <View style={styles.track}>
              <View style={[styles.fill, { width: `${Math.min(Math.max(factor.score, 0), 100)}%` }]} />
            </View>
            <Text style={styles.factorMeta}>Part score {factor.score} / 100</Text>
            <Text style={styles.factorDetail}>{factor.detail}</Text>
          </View>
        ))
      )}

      <Text style={styles.section}>Numbers we used</Text>
      <View style={styles.statRow}>
        <Text style={styles.statLabel}>Average monthly income</Text>
        <Money amount={analysis.averageIncomePence} size={15} />
      </View>
      <View style={styles.statRow}>
        <Text style={styles.statLabel}>Average monthly spending</Text>
        <Money amount={analysis.averageSpendingPence} size={15} />
      </View>
      <View style={styles.statRow}>
        <Text style={styles.statLabel}>Average leftover</Text>
        <Money
          amount={analysis.averageSurplusPence}
          color={analysis.averageSurplusPence >= 0 ? colors.mint : colors.coral}
          size={15}
        />
      </View>
      <View style={styles.statRow}>
        <Text style={styles.statLabel}>Essentials (avg / month)</Text>
        <Money amount={analysis.averageEssentialsPence} size={15} />
      </View>
      <View style={styles.statRow}>
        <Text style={styles.statLabel}>Agreements (avg / month)</Text>
        <Money amount={analysis.averageAgreementsPence} size={15} />
      </View>
      <View style={styles.statRow}>
        <Text style={styles.statLabel}>Months ending positive</Text>
        <Text style={styles.statValue}>
          {analysis.positiveMonths} of {analysis.monthCount}
        </Text>
      </View>
      <View style={styles.statRow}>
        <Text style={styles.statLabel}>Total balances (FU)</Text>
        <Money amount={analysis.totalBalancesPence} size={15} />
      </View>
      <View style={styles.statRow}>
        <Text style={styles.statLabel}>FU runway</Text>
        <Text style={styles.statValue}>{analysis.runwayMonths.toFixed(1)} months</Text>
      </View>

      <Text style={styles.section}>Accounts in the cushion</Text>
      <Text style={styles.body}>
        FU runway uses bank and investment balances (credit and loans are left out). Latest figures on file:
      </Text>
      {analysis.accounts.length === 0 ? (
        <Text style={styles.body}>No bank or investment accounts yet.</Text>
      ) : (
        analysis.accounts.map((account) => (
          <View key={account.id} style={styles.statRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.statLabel}>{account.name}</Text>
              <Text style={styles.accountType}>{accountTypeLabel(account.type)}</Text>
            </View>
            <Money amount={account.balancePence} size={15} />
          </View>
        ))
      )}

      <Text style={styles.section}>Month-by-month leftover</Text>
      <Text style={styles.body}>Income minus spending in each month of the health window — the trend behind “months in the black”.</Text>
      {analysis.monthlySurplus.map((item) => (
        <View key={item.month} style={styles.statRow}>
          <Text style={styles.statLabel}>{formatMonthName(item.month)}</Text>
          <Text style={[styles.statValue, { color: item.surplusPence >= 0 ? colors.mint : colors.coral }]}>
            {item.surplusPence >= 0 ? '+' : '−'}
            {formatGBP(Math.abs(item.surplusPence))}
          </Text>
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
  bandPill: { alignSelf: 'flex-start', borderRadius: 999, borderWidth: 1, paddingHorizontal: 12, paddingVertical: 4 },
  bandText: { fontFamily: fonts.semibold, fontSize: 13 },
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
  factor: {
    borderTopColor: colors.hairline,
    borderTopWidth: 1,
    gap: 6,
    paddingVertical: 12,
  },
  factorHead: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', gap: 12 },
  factorLabel: { color: colors.pearl, flex: 1, fontFamily: fonts.semibold, fontSize: 15 },
  factorWeight: { color: colors.muted, fontFamily: fonts.medium, fontSize: 12 },
  track: { backgroundColor: colors.inset, borderRadius: 999, height: 8, overflow: 'hidden' },
  fill: { backgroundColor: colors.lavender, height: '100%' },
  factorMeta: { color: colors.muted, fontFamily: fonts.medium, fontSize: 12 },
  factorDetail: { color: colors.muted, fontFamily: fonts.body, fontSize: 13, lineHeight: 19 },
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
});
