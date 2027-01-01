import { Ionicons } from '@expo/vector-icons';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { Easing, useAnimatedProps, useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated';
import Svg, { Circle, Line, Text as SvgText } from 'react-native-svg';
import { addMonths, formatMonthShort } from '../domain/dates';
import { formatGBP } from '../domain/money';
import { fonts } from '../theme/fonts';
import { colors } from '../theme/tokens';
import { SlotMachineNumber } from './SlotMachineNumber';
import { Reveal, useScrollVisibility } from './StaggerEnter';
import { Card, HighlightPressable, titleIconButtonStyle } from './ui';

const AnimatedLine = Animated.createAnimatedComponent(Line);

const SLOT_MS = 650;
const SLOT_STAGGER_MS = 25;
const SLOT_SETTLE_STEPS = 2;
const SLOT_EASE = Easing.bezier(0.02, 0.0, 0.01, 1);
const DRAW_MS = 650;
const DRAW_EASE = Easing.bezier(0.04, 0.0, 0.02, 1);
/** The line draws once most of the chart itself is on screen. */
const CHART_VISIBLE_THRESHOLD = 0.6;

const HORIZONS = [3, 6] as const;
type TimelineMode = 'balance' | 'saved';
const TREND_TOP_Y = 20;
const TREND_BOTTOM_Y = 88;
const TREND_HEIGHT = 114;
const TREND_AXIS_Y = 110;
const TREND_DOT_R = 3;
const TREND_LABEL_GAP = 8;
const OPTIMISTIC_LINE = 'rgba(74, 222, 155, 0.24)';
const OPTIMISTIC_TEXT = 'rgba(74, 222, 155, 0.50)';
const PESSIMISTIC_LINE = 'rgba(242, 163, 89, 0.24)';
const PESSIMISTIC_TEXT = 'rgba(242, 163, 89, 0.50)';

/** “At this rate…” readout from the average monthly leftover, plus a minimal fan trend line. */
export function ProjectionCard({
  asOfISO,
  bestMonthLeftoverPence,
  currentBalancePence,
  monthlyLeftoverPence,
  worstMonthLeftoverPence,
}: {
  asOfISO: string;
  bestMonthLeftoverPence: number;
  currentBalancePence: number;
  monthlyLeftoverPence: number;
  worstMonthLeftoverPence: number;
}) {
  const [trendWidth, setTrendWidth] = useState(0);
  const [mode, setMode] = useState<TimelineMode>('balance');
  const [timelinePlayId, setTimelinePlayId] = useState(0);
  const [slotPlayId, setSlotPlayId] = useState(0);
  const startSlotRoll = useCallback(() => setSlotPlayId((current) => current + 1), []);
  const drawProgress = useSharedValue(0);

  useEffect(() => {
    if (timelinePlayId <= 0) return;
    drawProgress.set(0);
    drawProgress.set(withTiming(1, { duration: DRAW_MS, easing: DRAW_EASE }));
  }, [drawProgress, timelinePlayId]);

  const startTimelineDraw = useCallback(() => setTimelinePlayId((current) => current + 1), []);
  const resetTimelineDraw = useCallback(() => drawProgress.set(0), [drawProgress]);
  const chartRef = useRef<View>(null);
  const checkChartVisibility = useScrollVisibility(chartRef, { onEnter: startTimelineDraw, onExit: resetTimelineDraw, threshold: CHART_VISIBLE_THRESHOLD });

  const saving = monthlyLeftoverPence >= 0;
  const tone = saving ? colors.mint : colors.amber;
  const baseStart = mode === 'balance' ? currentBalancePence : 0;
  const projections = HORIZONS.map((months) => ({ months, pence: Math.abs(monthlyLeftoverPence) * months }));
  const projectedBalancePence = baseStart + monthlyLeftoverPence * 6;
  const projected3mBalancePence = baseStart + monthlyLeftoverPence * 3;
  const optimisticBalancePence = baseStart + bestMonthLeftoverPence * 6;
  const pessimisticBalancePence = baseStart + worstMonthLeftoverPence * 6;
  const formatPoint = (pence: number) => {
    if (mode === 'balance') return formatGBP(pence);
    if (pence === 0) return formatGBP(0);
    return `${pence > 0 ? '+' : '−'}${formatGBP(Math.abs(pence))}`;
  };
  const startMonth = asOfISO.slice(0, 7);
  const startISO = `${startMonth}-01`;
  const startLabel = formatMonthShort(startMonth);
  const midLabel = formatMonthShort(addMonths(startISO, 3).slice(0, 7));
  const endLabel = formatMonthShort(addMonths(startISO, 6).slice(0, 7));

  return (
    <Card>
      <Reveal onReveal={startSlotRoll}>
        <View style={styles.cardHead}>
          <View style={styles.titleRow}>
            <Ionicons color={colors.lavender} name="trending-up-outline" size={18} />
            <Text style={styles.title}>Projections</Text>
          </View>
          <HighlightPressable
            accessibilityLabel="Projections tip"
            accessibilityRole="button"
            onPress={() => {}}
            style={titleIconButtonStyle}
          >
            <Ionicons color={colors.muted} name="information-circle-outline" size={20} />
          </HighlightPressable>
        </View>

        <View style={styles.figurePair}>
          {projections.map(({ months, pence }) => (
            <View key={months} style={styles.figure}>
              <Text style={styles.figureLead}>
                At this rate, in {months} months you will have {saving ? 'saved' : 'spent'}
              </Text>
              <SlotMachineNumber
                color={tone}
                durationMs={SLOT_MS}
                easing={SLOT_EASE}
                fitToWidth
                fontFamily={fonts.hero}
                fontSize={32}
                playId={slotPlayId}
                settleSteps={SLOT_SETTLE_STEPS}
                spins={0}
                staggerMs={SLOT_STAGGER_MS}
                suffix=" est."
                suffixMuted
                text={`${saving ? '+' : '−'}${formatGBP(pence)}`}
              />
            </View>
          ))}
        </View>

        <Pressable accessibilityRole="button" onPress={() => {}} style={styles.calcLink}>
          <Text style={styles.calcLinkText}>See how we calculate this →</Text>
        </Pressable>
      </Reveal>

      <Reveal style={styles.timelineSection}>
        <View style={styles.cardHead}>
          <View style={styles.titleRow}>
            <Ionicons color={colors.lavender} name="analytics-outline" size={18} />
            <Text style={styles.title}>Projection timeline</Text>
          </View>
          <HighlightPressable
            accessibilityLabel="Projection timeline tip"
            accessibilityRole="button"
            onPress={() => {}}
            style={titleIconButtonStyle}
          >
            <Ionicons color={colors.muted} name="information-circle-outline" size={20} />
          </HighlightPressable>
        </View>
        <Text style={styles.timelineSummary}>Your current pace in grey, with your best and worst months dashed.</Text>
        <View style={styles.filters}>
          {(['balance', 'saved'] as const).map((option) => (
            <Pressable key={option} accessibilityRole="button" onPress={() => setMode(option)} style={[styles.chip, mode === option && styles.chipOn]}>
              <Text style={[styles.chipText, mode === option && styles.chipTextOn]}>{option === 'balance' ? 'Total balance' : 'Amount saved'}</Text>
            </Pressable>
          ))}
        </View>
        <View
          collapsable={false}
          onLayout={(event) => {
            setTrendWidth(event.nativeEvent.layout.width);
            checkChartVisibility();
          }}
          ref={chartRef}
          style={styles.trend}
        >
          {trendWidth > 0
            ? (() => {
                const leftX = TREND_DOT_R;
                const rightX = trendWidth - TREND_DOT_R;
                const values = [baseStart, projectedBalancePence, optimisticBalancePence, pessimisticBalancePence];
                const minVal = Math.min(...values);
                const maxVal = Math.max(...values);
                const span = maxVal - minVal;
                const yFor = (pence: number) =>
                  span === 0 ? (TREND_TOP_Y + TREND_BOTTOM_Y) / 2 : TREND_BOTTOM_Y - ((pence - minVal) / span) * (TREND_BOTTOM_Y - TREND_TOP_Y);

                const leftY = yFor(baseStart);
                const projY = yFor(projectedBalancePence);
                const optY = yFor(optimisticBalancePence);
                const pessY = yFor(pessimisticBalancePence);
                const midX = (leftX + rightX) / 2;
                const midProjY = (leftY + projY) / 2;
                const midOptY = (leftY + optY) / 2;
                const midPessY = (leftY + pessY) / 2;

                return (
                  <Svg height={TREND_HEIGHT} width={trendWidth}>
                    <Line stroke={colors.hairline} strokeDasharray="2 3" strokeWidth={1} x1={midX} x2={midX} y1={TREND_TOP_Y} y2={TREND_BOTTOM_Y} />

                    <DrawLine color={OPTIMISTIC_LINE} dashed progress={drawProgress} x1={leftX} x2={rightX} y1={leftY} y2={optY} />
                    <Circle cx={midX} cy={midOptY} fill={OPTIMISTIC_TEXT} r={2.5} />
                    <Circle cx={rightX} cy={optY} fill={OPTIMISTIC_TEXT} r={TREND_DOT_R} />
                    <SvgText fill={OPTIMISTIC_TEXT} fontFamily={fonts.medium} fontSize={12} textAnchor="end" x={rightX} y={optY - TREND_LABEL_GAP}>
                      {formatPoint(optimisticBalancePence)}
                    </SvgText>

                    <DrawLine color={PESSIMISTIC_LINE} dashed progress={drawProgress} x1={leftX} x2={rightX} y1={leftY} y2={pessY} />
                    <Circle cx={midX} cy={midPessY} fill={PESSIMISTIC_TEXT} r={2.5} />
                    <Circle cx={rightX} cy={pessY} fill={PESSIMISTIC_TEXT} r={TREND_DOT_R} />
                    <SvgText fill={PESSIMISTIC_TEXT} fontFamily={fonts.medium} fontSize={12} textAnchor="end" x={rightX} y={pessY - TREND_LABEL_GAP}>
                      {formatPoint(pessimisticBalancePence)}
                    </SvgText>

                    <DrawLine color={colors.muted} progress={drawProgress} x1={leftX} x2={rightX} y1={leftY} y2={projY} />
                    <Circle cx={leftX} cy={leftY} fill={colors.muted} r={TREND_DOT_R} />
                    <Circle cx={midX} cy={midProjY} fill={colors.muted} r={2.5} />
                    <Circle cx={rightX} cy={projY} fill={colors.muted} r={TREND_DOT_R} />
                    <SvgText fill={colors.muted} fontFamily={fonts.medium} fontSize={12} textAnchor="start" x={leftX} y={leftY - TREND_LABEL_GAP}>
                      {formatPoint(baseStart)}
                    </SvgText>
                    <SvgText fill={colors.muted} fontFamily={fonts.medium} fontSize={12} textAnchor="middle" x={midX} y={midProjY - TREND_LABEL_GAP}>
                      {formatPoint(projected3mBalancePence)}
                    </SvgText>
                    <SvgText fill={colors.muted} fontFamily={fonts.medium} fontSize={12} textAnchor="end" x={rightX} y={projY - TREND_LABEL_GAP}>
                      {formatPoint(projectedBalancePence)}
                    </SvgText>

                    <SvgText fill={colors.muted} fontFamily={fonts.medium} fontSize={11} textAnchor="start" x={leftX} y={TREND_AXIS_Y}>
                      {startLabel}
                    </SvgText>
                    <SvgText fill={colors.muted} fontFamily={fonts.medium} fontSize={11} textAnchor="middle" x={midX} y={TREND_AXIS_Y}>
                      {midLabel}
                    </SvgText>
                    <SvgText fill={colors.muted} fontFamily={fonts.medium} fontSize={11} textAnchor="end" x={rightX} y={TREND_AXIS_Y}>
                      {endLabel}
                    </SvgText>
                  </Svg>
                );
              })()
            : null}
        </View>
        <Pressable accessibilityRole="button" onPress={() => {}} style={styles.calcLink}>
          <Text style={styles.calcLinkText}>See how the scenarios are calculated →</Text>
        </Pressable>
      </Reveal>
    </Card>
  );
}

function DrawLine({
  color,
  dashed = false,
  progress,
  x1,
  x2,
  y1,
  y2,
}: {
  color: string;
  dashed?: boolean;
  progress: SharedValue<number>;
  x1: number;
  x2: number;
  y1: number;
  y2: number;
}) {
  const animatedProps = useAnimatedProps(() => ({ x2: x1 + (x2 - x1) * progress.value, y2: y1 + (y2 - y1) * progress.value }));
  return <AnimatedLine animatedProps={animatedProps} stroke={color} strokeDasharray={dashed ? '4 4' : undefined} strokeWidth={1.5} x1={x1} y1={y1} />;
}

const styles = StyleSheet.create({
  cardHead: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', marginBottom: 10 },
  titleRow: { alignItems: 'center', flex: 1, flexDirection: 'row', gap: 8, paddingRight: 8 },
  title: { color: colors.pearl, flexShrink: 1, fontFamily: fonts.display, fontSize: 18 },
  figurePair: { flexDirection: 'row', gap: 16, marginTop: 4 },
  figure: { flex: 1, gap: 6 },
  figureLead: { color: colors.muted, fontFamily: fonts.body, fontSize: 14, lineHeight: 20 },
  calcLink: { alignSelf: 'flex-start', marginTop: 12, paddingVertical: 2 },
  calcLinkText: { color: colors.lavender, fontFamily: fonts.semibold, fontSize: 14 },
  timelineSection: { borderTopColor: colors.hairline, borderTopWidth: 1, marginTop: 18, paddingTop: 16 },
  timelineSummary: { color: colors.muted, fontFamily: fonts.body, fontSize: 13, lineHeight: 18 },
  filters: { flexDirection: 'row', gap: 8, marginTop: 12 },
  chip: { backgroundColor: colors.inset, borderColor: colors.hairline, borderRadius: 999, borderWidth: 1, paddingHorizontal: 12, paddingVertical: 6 },
  chipOn: { backgroundColor: 'rgba(139,109,248,0.22)', borderColor: colors.violet },
  chipText: { color: colors.muted, fontFamily: fonts.medium, fontSize: 13 },
  chipTextOn: { color: colors.pearl },
  trend: { height: TREND_HEIGHT, marginTop: 14 },
});
