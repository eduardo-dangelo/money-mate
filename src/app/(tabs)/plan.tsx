import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { LayoutChangeEvent, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ProjectionCard } from '../../components/ProjectionCard';
import { TweakList } from '../../components/TweakList';
import { Card, Money, PrimaryButton } from '../../components/ui';
import { useLedger } from '../../data/LedgerContext';
import { saveSimulation, simpleSpendingLimit, suggestedSavingsTarget } from '../../domain/engine/budget';
import { buildAverages } from '../../domain/engine/averages';
import { projectCashflow, type Horizon } from '../../domain/engine/projection';
import { formatGBP, gbp } from '../../domain/money';
import { fonts } from '../../theme/fonts';
import { colors } from '../../theme/tokens';

const SLIDER_MAX = 1000;

export default function PlanScreen() {
  const insets = useSafeAreaInsets();
  const { ledger, asOfISO, setTweakActive, updateSettings } = useLedger();
  const [horizon, setHorizon] = useState<Horizon>(6);
  const [draftPounds, setDraftPounds] = useState<number | null>(null);
  const averages = useMemo(() => buildAverages(ledger, asOfISO, 'month'), [asOfISO, ledger]);
  const suggested = useMemo(
    () =>
      suggestedSavingsTarget(
        averages.leftoverPence,
        averages.incomePence,
        averages.categories.find((item) => item.key === 'essentials')?.amountPence ?? 0,
      ),
    [averages],
  );
  const stored = ledger.settings.savingsTargetMonthly;
  const savePence =
    draftPounds !== null
      ? gbp(draftPounds)
      : ledger.settings.savingsTargetSetByUser && stored !== null
        ? stored
        : suggested;
  const sliderPounds = Math.round(savePence / 100);
  const monthlySave = savePence;
  const limit = simpleSpendingLimit(averages.incomePence, monthlySave);
  const everyday =
    (averages.categories.find((item) => item.key === 'everyday')?.amountPence ?? 0) +
    (averages.categories.find((item) => item.key === 'subscriptions')?.amountPence ?? 0);
  const primary = useMemo(
    () =>
      saveSimulation(
        averages.incomePence,
        averages.categories.find((item) => item.key === 'essentials')?.amountPence ?? 0,
        averages.categories.find((item) => item.key === 'agreements')?.amountPence ?? 0,
        everyday,
        averages.leftoverPence,
        monthlySave,
        `£${sliderPounds}`,
      ),
    [averages, everyday, monthlySave, sliderPounds],
  );
  const projection = useMemo(() => projectCashflow(ledger, horizon, asOfISO), [asOfISO, horizon, ledger]);

  function setSave(pounds: number) {
    setDraftPounds(pounds);
    updateSettings({ savingsTargetMonthly: gbp(pounds), savingsTargetSetByUser: true });
  }

  if (ledger.documents.length === 0) {
    return (
      <ScrollView contentContainerStyle={[styles.content, { paddingTop: insets.top + 12, paddingBottom: 40 }]}>
        <Text style={styles.title}>Plan</Text>
        <Text style={styles.subtitle}>Small shifts that build real breathing room.</Text>
        <View style={styles.empty}>
          <Text style={styles.emptyTitle}>The plan starts with a statement</Text>
          <Text style={styles.emptyBody}>Add a file from Files, and I’ll show the next few months from your own numbers.</Text>
          <PrimaryButton label="Go to Files" onPress={() => router.push('/files')} />
        </View>
      </ScrollView>
    );
  }

  return (
    <ScrollView contentContainerStyle={[styles.content, { paddingTop: insets.top + 12, paddingBottom: 110 }]}>
      <Text style={styles.title}>Plan</Text>
      <Text style={styles.subtitle}>Small shifts that build real breathing room.</Text>

      <Card>
        <Text style={styles.cardTitle}>Savings calculator</Text>
        <Text style={styles.calcLead}>If you put aside</Text>
        <Money amount={monthlySave} color={colors.mint} size={36} weight="hero" />
        <Text style={styles.calcUnit}>a month</Text>
        <SaveSlider onChange={setSave} value={sliderPounds} />
        {!ledger.settings.savingsTargetSetByUser ? (
          <Text style={styles.suggestNote}>Suggested from your surplus — move the slider when you’re ready to set your own target.</Text>
        ) : null}
        <View style={styles.limitBox}>
          <Text style={styles.limitLabel}>Spending limit</Text>
          <Money amount={limit} size={28} weight="display" />
          <Text style={styles.limitFoot}>
            {formatGBP(primary.weeklyPence)} a week · {formatGBP(primary.dailyPence)} a day
          </Text>
          <Text style={styles.versus}>
            {primary.versusEverydayPence >= 0
              ? `${formatGBP(primary.versusEverydayPence)} more room than usual Everyday`
              : `${formatGBP(Math.abs(primary.versusEverydayPence))} tighter than usual Everyday`}
          </Text>
        </View>
      </Card>

      <Text style={styles.section}>Your next {horizon} months</Text>
      <ProjectionCard horizon={horizon} onHorizon={setHorizon} projection={projection} />
      <TweakList onToggle={setTweakActive} tweaks={ledger.tweaks} />
    </ScrollView>
  );
}

function SaveSlider({ value, onChange }: { value: number; onChange: (next: number) => void }) {
  const [width, setWidth] = useState(0);
  const ratio = Math.min(Math.max(value / SLIDER_MAX, 0), 1);
  const setFromX = (x: number) => {
    if (width <= 0) return;
    const next = (Math.round((Math.min(Math.max(x, 0), width) / width) * SLIDER_MAX) / 10) * 10;
    onChange(next);
  };
  return (
    <View
      onLayout={(event: LayoutChangeEvent) => setWidth(event.nativeEvent.layout.width)}
      onMoveShouldSetResponder={() => true}
      onResponderGrant={(event) => setFromX(event.nativeEvent.locationX)}
      onResponderMove={(event) => setFromX(event.nativeEvent.locationX)}
      onStartShouldSetResponder={() => true}
      style={styles.slider}
    >
      <View style={styles.sliderTrack}>
        <View style={[styles.sliderFill, { width: `${ratio * 100}%` }]} />
      </View>
      <View style={[styles.sliderThumb, { left: Math.max(ratio * width - 12, 0) }]} />
      <View style={styles.sliderLabels}>
        <Text style={styles.sliderLabel}>£0</Text>
        <Text style={styles.sliderLabel}>£1,000</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  content: { gap: 14, paddingHorizontal: 16 },
  title: { color: colors.pearl, fontFamily: fonts.hero, fontSize: 32, letterSpacing: -1 },
  subtitle: { color: colors.muted, fontFamily: fonts.body, fontSize: 15, marginTop: -6 },
  section: { color: colors.pearl, fontFamily: fonts.display, fontSize: 20, marginTop: 4 },
  empty: { backgroundColor: colors.card, borderColor: colors.hairline, borderRadius: 22, borderWidth: 1, gap: 12, padding: 18 },
  emptyTitle: { color: colors.pearl, fontFamily: fonts.display, fontSize: 22 },
  emptyBody: { color: colors.muted, fontFamily: fonts.body, fontSize: 15, lineHeight: 22 },
  cardTitle: { color: colors.pearl, fontFamily: fonts.display, fontSize: 20 },
  calcLead: { color: colors.muted, fontFamily: fonts.body, fontSize: 14, marginTop: 8 },
  calcUnit: { color: colors.muted, fontFamily: fonts.body, fontSize: 14, marginBottom: 8 },
  suggestNote: { color: colors.muted, fontFamily: fonts.body, fontSize: 12, lineHeight: 17, marginBottom: 8 },
  slider: { height: 44, justifyContent: 'center', marginBottom: 8, marginTop: 4 },
  sliderTrack: { backgroundColor: colors.inset, borderRadius: 999, height: 8, overflow: 'hidden' },
  sliderFill: { backgroundColor: colors.violet, height: '100%' },
  sliderThumb: { backgroundColor: colors.pearl, borderRadius: 12, height: 24, position: 'absolute', top: 10, width: 24 },
  sliderLabels: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 18 },
  sliderLabel: { color: colors.muted, fontFamily: fonts.medium, fontSize: 12 },
  limitBox: { backgroundColor: colors.inset, borderRadius: 16, gap: 4, marginTop: 8, padding: 14 },
  limitLabel: { color: colors.muted, fontFamily: fonts.medium, fontSize: 12 },
  limitFoot: { color: colors.muted, fontFamily: fonts.body, fontSize: 13, marginTop: 4 },
  versus: { color: colors.lavender, fontFamily: fonts.medium, fontSize: 13, marginTop: 4 },
});
