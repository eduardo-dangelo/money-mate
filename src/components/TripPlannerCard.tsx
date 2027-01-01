import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { withTiming } from 'react-native-reanimated';
import { cardEntering } from './StaggerEnter';
import { Card, HighlightPressable, titleIconButtonStyle } from './ui';
import { SAMPLE_TRIP_PLAN } from '../data/sampleTripPlan';
import { fonts } from '../theme/fonts';
import { colors } from '../theme/tokens';

const SIMULATED_THINKING_MS = 1200;
const summaryEntering = cardEntering();
const SUMMARY_EXIT_MS = 200;

/** Fade + slight shrink when the summary is dismissed. */
function summaryExiting() {
  'worklet';
  return {
    initialValues: { opacity: 1, transform: [{ scale: 1 }] },
    animations: {
      opacity: withTiming(0, { duration: SUMMARY_EXIT_MS }),
      transform: [{ scale: withTiming(0.96, { duration: SUMMARY_EXIT_MS }) }],
    },
  };
}

type PlannerStatus = 'idle' | 'thinking' | 'done';

/** Simulated AI trip planner — tap to "speak", get a sample Portugal plan. */
export function TripPlannerCard() {
  const [status, setStatus] = useState<PlannerStatus>('idle');
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => {
    if (timerRef.current) clearTimeout(timerRef.current);
  }, []);

  const simulatePlan = () => {
    if (status === 'thinking') return;
    setStatus('thinking');
    timerRef.current = setTimeout(() => setStatus('done'), SIMULATED_THINKING_MS);
  };

  const isThinking = status === 'thinking';

  return (
    <Card>
      <View style={styles.cardHead}>
        <View style={styles.titleRow}>
          <Ionicons color={colors.lavender} name="airplane-outline" size={18} />
          <Text style={styles.title}>Trip planner</Text>
        </View>
        <HighlightPressable
          accessibilityLabel="Trip planner tip"
          accessibilityRole="button"
          onPress={() => {}}
          style={titleIconButtonStyle}
        >
          <Ionicons color={colors.muted} name="information-circle-outline" size={20} />
        </HighlightPressable>
      </View>
      <Text style={styles.lead}>Say where you’d like to go, or type it in — we’ll sketch how the cost spreads across months.</Text>

      <Pressable
        accessibilityLabel="Tap to speak your trip"
        accessibilityRole="button"
        disabled={isThinking}
        onPress={simulatePlan}
        style={({ pressed }) => [styles.aiBox, pressed && styles.pressed]}
      >
        <View style={styles.micBadge}>
          {isThinking ? (
            <ActivityIndicator color={colors.pearl} size="small" />
          ) : (
            <Ionicons color={colors.pearl} name="mic" size={20} />
          )}
        </View>
        <View style={styles.aiCopy}>
          <Text style={styles.aiTitle}>{isThinking ? 'Planning your trip…' : 'Tap to speak'}</Text>
          <Text style={styles.aiPrompt}>{SAMPLE_TRIP_PLAN.prompt}</Text>
        </View>
        <Ionicons color={colors.lavender} name="sparkles" size={18} />
      </Pressable>

      {status === 'done' ? (
        <Animated.View entering={summaryEntering} exiting={summaryExiting} style={styles.result}>
          <View style={styles.resultHead}>
            <View style={styles.resultEyebrowRow}>
              <Ionicons color={colors.lavender} name="sparkles" size={14} />
              <Text style={styles.resultEyebrow}>Your trip plan</Text>
            </View>
            <Pressable
              accessibilityLabel="Dismiss trip plan"
              accessibilityRole="button"
              hitSlop={8}
              onPress={() => setStatus('idle')}
              style={({ pressed }) => [pressed && styles.pressed]}
            >
              <Ionicons color={colors.muted} name="close" size={20} />
            </Pressable>
          </View>
          <Text style={styles.destination}>{SAMPLE_TRIP_PLAN.destination}</Text>
          <Text style={styles.dates}>
            {SAMPLE_TRIP_PLAN.datesLabel} · {SAMPLE_TRIP_PLAN.nights} nights · {SAMPLE_TRIP_PLAN.travellers} people
          </Text>

          <View style={styles.figures}>
            <View style={styles.figure}>
              <Text style={styles.figureLabel}>Estimated cost</Text>
              <Text style={styles.figureValue}>{SAMPLE_TRIP_PLAN.totalLabel}</Text>
            </View>
            <View style={styles.figure}>
              <Text style={styles.figureLabel}>Save over {SAMPLE_TRIP_PLAN.monthsToSave} months</Text>
              <Text style={[styles.figureValue, styles.figureMint]}>{SAMPLE_TRIP_PLAN.perMonthLabel}</Text>
            </View>
          </View>

          <View style={styles.highlights}>
            {SAMPLE_TRIP_PLAN.highlights.map((highlight) => (
              <View key={highlight} style={styles.highlightRow}>
                <Ionicons color={colors.mint} name="checkmark-circle" size={16} />
                <Text style={styles.highlightText}>{highlight}</Text>
              </View>
            ))}
          </View>

          <Pressable
            accessibilityRole="button"
            onPress={() => router.push('/trip-breakdown')}
            style={({ pressed }) => [styles.breakdownButton, pressed && styles.pressed]}
          >
            <Text style={styles.breakdownText}>Full breakdown</Text>
            <Ionicons color={colors.pearl} name="arrow-forward" size={16} />
          </Pressable>
        </Animated.View>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  cardHead: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', marginBottom: 10 },
  titleRow: { alignItems: 'center', flex: 1, flexDirection: 'row', gap: 8, paddingRight: 8 },
  title: { color: colors.pearl, flexShrink: 1, fontFamily: fonts.display, fontSize: 18 },
  lead: { color: colors.muted, fontFamily: fonts.body, fontSize: 14, lineHeight: 20, marginBottom: 14 },
  aiBox: {
    alignItems: 'center',
    backgroundColor: colors.inset,
    borderColor: colors.hairline,
    borderRadius: 16,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 12,
    overflow: 'hidden',
    padding: 14,
  },
  pressed: { opacity: 0.78 },
  micBadge: {
    alignItems: 'center',
    backgroundColor: colors.violet,
    borderRadius: 22,
    height: 44,
    justifyContent: 'center',
    width: 44,
  },
  aiCopy: { flex: 1, gap: 2 },
  aiTitle: { color: colors.pearl, fontFamily: fonts.semibold, fontSize: 15 },
  aiPrompt: { color: colors.muted, fontFamily: fonts.body, fontSize: 13 },
  result: {
    backgroundColor: colors.inset,
    borderColor: colors.hairline,
    borderRadius: 16,
    borderWidth: 1,
    gap: 10,
    marginTop: 12,
    padding: 14,
  },
  resultHead: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' },
  resultEyebrowRow: { alignItems: 'center', flexDirection: 'row', gap: 6 },
  resultEyebrow: {
    color: colors.lavender,
    fontFamily: fonts.medium,
    fontSize: 12,
    letterSpacing: 0.4,
    textTransform: 'uppercase',
  },
  destination: { color: colors.pearl, fontFamily: fonts.display, fontSize: 18 },
  dates: { color: colors.muted, fontFamily: fonts.body, fontSize: 13, marginTop: -6 },
  figures: { flexDirection: 'row', gap: 12 },
  figure: { flex: 1, gap: 2 },
  figureLabel: { color: colors.muted, fontFamily: fonts.body, fontSize: 12 },
  figureValue: { color: colors.pearl, fontFamily: fonts.hero, fontSize: 22, fontVariant: ['tabular-nums'] },
  figureMint: { color: colors.mint },
  highlights: { gap: 6 },
  highlightRow: { alignItems: 'center', flexDirection: 'row', gap: 8 },
  highlightText: { color: colors.pearl, flex: 1, fontFamily: fonts.body, fontSize: 14 },
  breakdownButton: {
    alignItems: 'center',
    backgroundColor: colors.violet,
    borderRadius: 14,
    flexDirection: 'row',
    gap: 6,
    justifyContent: 'center',
    marginTop: 4,
    paddingVertical: 12,
  },
  breakdownText: { color: colors.pearl, fontFamily: fonts.semibold, fontSize: 15 },
});
