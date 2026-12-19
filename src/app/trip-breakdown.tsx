import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Reveal, RevealScrollView } from '../components/StaggerEnter';
import { SAMPLE_TRIP_PLAN } from '../data/sampleTripPlan';
import { fonts } from '../theme/fonts';
import { colors } from '../theme/tokens';

/** Full simulated trip plan — linked from the Trip planner card’s “Full breakdown”. */
export default function TripBreakdownScreen() {
  const insets = useSafeAreaInsets();
  const plan = SAMPLE_TRIP_PLAN;

  return (
    <RevealScrollView contentContainerStyle={[styles.content, { paddingTop: insets.top + 8, paddingBottom: 48 }]}>
      <Pressable onPress={() => router.back()} style={styles.back}>
        <Ionicons color={colors.lavender} name="chevron-back" size={22} />
        <Text style={styles.backText}>Snapshot</Text>
      </Pressable>

      <Text style={styles.title}>Trip breakdown</Text>
      <Text style={styles.subtitle}>A sample plan for {plan.prompt} — real AI planning is coming soon.</Text>

      <Reveal style={styles.hero}>
        <Text style={styles.heroEyebrow}>{plan.destination}</Text>
        <Text style={styles.heroDates}>
          {plan.datesLabel} · {plan.nights} nights · {plan.travellers} people
        </Text>
        <View style={styles.heroFigures}>
          <View style={styles.heroFigure}>
            <Text style={styles.heroLabel}>Estimated cost</Text>
            <Text style={styles.heroValue}>{plan.totalLabel}</Text>
          </View>
          <View style={styles.heroFigure}>
            <Text style={styles.heroLabel}>Put aside</Text>
            <Text style={[styles.heroValue, styles.mint]}>{plan.perMonthLabel}</Text>
          </View>
        </View>
      </Reveal>

      <Text style={styles.section}>Costs</Text>
      {plan.costs.map((cost) => (
        <View key={cost.label} style={styles.row}>
          <View style={{ flex: 1 }}>
            <Text style={styles.rowLabel}>{cost.label}</Text>
            <Text style={styles.rowDetail}>{cost.detail}</Text>
          </View>
          <Text style={styles.rowValue}>{cost.amountLabel}</Text>
        </View>
      ))}
      <View style={[styles.row, styles.totalRow]}>
        <Text style={styles.rowLabel}>Total</Text>
        <Text style={styles.rowValue}>{plan.totalLabel}</Text>
      </View>

      <Text style={styles.section}>Itinerary</Text>
      {plan.itinerary.map((stop) => (
        <View key={stop.day} style={styles.row}>
          <Text style={styles.day}>{stop.day}</Text>
          <View style={{ flex: 1 }}>
            <Text style={styles.rowLabel}>{stop.title}</Text>
            <Text style={styles.rowDetail}>{stop.detail}</Text>
          </View>
        </View>
      ))}

      <Text style={styles.section}>Savings plan</Text>
      <Text style={styles.body}>
        Put aside {plan.perMonthLabel} for {plan.monthsToSave} months to cover {plan.totalLabel} before you fly.
      </Text>
      {plan.savingsPlan.map((step) => (
        <View key={step.month} style={styles.splitRow}>
          <Text style={styles.splitMonth}>{step.month}</Text>
          <View style={styles.track}>
            <View style={styles.fill} />
          </View>
          <Text style={styles.rowValue}>{step.amountLabel}</Text>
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
    gap: 12,
    marginTop: 8,
    padding: 16,
  },
  heroEyebrow: { color: colors.pearl, fontFamily: fonts.display, fontSize: 18 },
  heroDates: { color: colors.muted, fontFamily: fonts.body, fontSize: 13, marginTop: -8 },
  heroFigures: { flexDirection: 'row', gap: 14 },
  heroFigure: { flex: 1, gap: 4 },
  heroLabel: { color: colors.muted, fontFamily: fonts.body, fontSize: 14 },
  heroValue: { color: colors.pearl, fontFamily: fonts.hero, fontSize: 28, fontVariant: ['tabular-nums'] },
  mint: { color: colors.mint },
  section: { color: colors.pearl, fontFamily: fonts.display, fontSize: 18, marginTop: 16 },
  body: { color: colors.muted, fontFamily: fonts.body, fontSize: 14, lineHeight: 21 },
  row: {
    alignItems: 'center',
    borderTopColor: colors.hairline,
    borderTopWidth: 1,
    flexDirection: 'row',
    gap: 12,
    paddingVertical: 12,
  },
  totalRow: { justifyContent: 'space-between' },
  rowLabel: { color: colors.pearl, fontFamily: fonts.medium, fontSize: 14 },
  rowDetail: { color: colors.muted, fontFamily: fonts.body, fontSize: 12, marginTop: 2 },
  rowValue: { color: colors.pearl, fontFamily: fonts.semibold, fontSize: 15, fontVariant: ['tabular-nums'] },
  day: { color: colors.lavender, fontFamily: fonts.semibold, fontSize: 13, width: 58 },
  splitRow: { alignItems: 'center', flexDirection: 'row', gap: 10, paddingVertical: 4 },
  splitMonth: { color: colors.muted, fontFamily: fonts.medium, fontSize: 13, width: 32 },
  track: { backgroundColor: colors.track, borderRadius: 99, flex: 1, height: 6, overflow: 'hidden' },
  fill: { backgroundColor: colors.violet, borderRadius: 99, height: 6, width: '100%' },
});
