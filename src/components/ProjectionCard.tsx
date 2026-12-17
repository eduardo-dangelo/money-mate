import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Defs, LinearGradient, Path, Stop, Text as SvgText } from 'react-native-svg';
import type { CashflowProjection, Horizon } from '../domain/engine/projection';
import { formatGBP, formatGBPCompact } from '../domain/money';
import { fonts } from '../theme/fonts';
import { colors } from '../theme/tokens';
import { Card } from './ui';

export function ProjectionCard({ projection, horizon, onHorizon }: { projection: CashflowProjection; horizon: Horizon; onHorizon: (horizon: Horizon) => void }) {
  const [width, setWidth] = useState(0);
  return (
    <Card>
      <Text style={styles.title}>Your next {horizon} months</Text>
      <View style={styles.pill}>
        <Ionicons color={colors.mint} name="trending-up" size={14} />
        <Text style={styles.pillText}>
          +{formatGBP(projection.improvedBy)} better off by {projection.targetLabel}
        </Text>
      </View>
      <Text style={styles.metric}>Projected cash saved · month-end balance</Text>
      <View style={styles.legend}>
        <View style={styles.legendItem}>
          <View style={styles.legendSwatch} />
          <Text style={styles.legendText}>With your tweaks</Text>
        </View>
        <View style={styles.legendItem}>
          <View style={styles.legendDash} />
          <Text style={styles.legendText}>Current path</Text>
        </View>
      </View>
      <View onLayout={(event) => setWidth(event.nativeEvent.layout.width)}>
        {width > 0 ? <Chart projection={projection} width={width} /> : <View style={{ height: 210 }} />}
      </View>
      <View style={styles.segment}>
        {([3, 6] as const).map((option) => {
          const selected = option === horizon;
          return (
            <Pressable key={option} onPress={() => onHorizon(option)} style={[styles.segmentItem, selected && styles.segmentOn]}>
              <Text style={[styles.segmentText, selected && styles.segmentTextOn]}>{option} months</Text>
            </Pressable>
          );
        })}
      </View>
    </Card>
  );
}

function Chart({ projection, width }: { projection: CashflowProjection; width: number }) {
  const height = 210;
  const pad = { left: 46, right: 8, top: 18, bottom: 28 };
  const innerW = width - pad.left - pad.right;
  const innerH = height - pad.top - pad.bottom;
  const values = projection.points.flatMap((point) => [point.baselinePence, point.tweakedPence]);
  const { max, step } = axis(values);
  const xAt = (index: number) => pad.left + (projection.points.length === 1 ? innerW / 2 : (index / (projection.points.length - 1)) * innerW);
  const yAt = (pence: number) => pad.top + innerH - (pence / max) * innerH;
  const tweaked = projection.points.map((point) => ({ x: xAt(point.index), y: yAt(point.tweakedPence) }));
  const baseline = projection.points.map((point) => ({ x: xAt(point.index), y: yAt(point.baselinePence) }));
  const lastTweaked = tweaked[tweaked.length - 1];
  const lastBase = baseline[baseline.length - 1];
  const ticks: number[] = [];
  for (let value = 0; value <= max; value += step) ticks.push(value);

  return (
    <Svg height={height} width={width}>
      <Defs>
        <LinearGradient id="line" x1="0" x2="1" y1="0" y2="0">
          <Stop offset="0" stopColor={colors.violet} />
          <Stop offset="1" stopColor={colors.mint} />
        </LinearGradient>
        <LinearGradient id="fill" x1="0" x2="0" y1="0" y2="1">
          <Stop offset="0" stopColor={colors.violet} stopOpacity="0.35" />
          <Stop offset="1" stopColor={colors.mint} stopOpacity="0.02" />
        </LinearGradient>
      </Defs>
      {ticks.map((tick) => (
        <SvgText fill={colors.muted} fontSize="11" key={tick} x={0} y={yAt(tick) + 4}>
          {formatGBPCompact(tick)}
        </SvgText>
      ))}
      <Path d={areaPath(tweaked, yAt(0))} fill="url(#fill)" />
      <Path d={linePath(baseline)} fill="none" stroke={colors.muted} strokeDasharray="5 5" strokeWidth="2" />
      <Path d={linePath(tweaked)} fill="none" stroke="url(#line)" strokeWidth="3" />
      <Circle cx={tweaked[0].x} cy={tweaked[0].y} fill={colors.card} r="4" stroke={colors.pearl} strokeWidth="2" />
      <Circle cx={lastBase.x} cy={lastBase.y} fill={colors.card} r="4" stroke={colors.muted} strokeWidth="2" />
      <Circle cx={lastTweaked.x} cy={lastTweaked.y} fill={colors.mint} r="5" />
      <SvgText fill={colors.pearl} fontFamily={fonts.display} fontSize="12" textAnchor="end" x={lastTweaked.x - 8} y={lastTweaked.y - 8}>
        {formatGBP(projection.tweakedEnd)}
      </SvgText>
      <SvgText fill={colors.muted} fontSize="12" textAnchor="end" x={lastBase.x - 8} y={lastBase.y + 16}>
        {formatGBP(projection.baselineEnd)}
      </SvgText>
      {projection.points.map((point) => (
        <SvgText fill={colors.muted} fontSize="11" key={point.label} textAnchor="middle" x={xAt(point.index)} y={height - 6}>
          {point.label}
        </SvgText>
      ))}
    </Svg>
  );
}

function axis(values: number[]): { max: number; step: number } {
  const topPounds = Math.max(1, ...values) / 100;
  const stepPounds = topPounds <= 200 ? 50 : topPounds <= 600 ? 100 : topPounds <= 1600 ? 400 : 500;
  const rounded = Math.ceil(topPounds / stepPounds) * stepPounds;
  const maxPounds = rounded === topPounds ? rounded + stepPounds : rounded;
  return { max: maxPounds * 100, step: stepPounds * 100 };
}

function linePath(points: { x: number; y: number }[]): string {
  return points.map((point, index) => `${index === 0 ? 'M' : 'L'}${point.x},${point.y}`).join(' ');
}

function areaPath(points: { x: number; y: number }[], base: number): string {
  const first = points[0];
  const last = points[points.length - 1];
  return `${linePath(points)} L${last.x},${base} L${first.x},${base} Z`;
}

const styles = StyleSheet.create({
  title: { color: colors.pearl, fontFamily: fonts.display, fontSize: 20, marginBottom: 12 },
  pill: {
    alignItems: 'center',
    alignSelf: 'flex-start',
    backgroundColor: colors.mintTint,
    borderRadius: 999,
    flexDirection: 'row',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  pillText: { color: colors.mint, fontFamily: fonts.semibold, fontSize: 13, fontVariant: ['tabular-nums'] },
  metric: { color: colors.pearl, fontFamily: fonts.semibold, fontSize: 14, marginTop: 14 },
  legend: { flexDirection: 'row', gap: 16, marginTop: 8 },
  legendItem: { alignItems: 'center', flexDirection: 'row', gap: 6 },
  legendSwatch: { backgroundColor: colors.violet, borderRadius: 2, height: 3, width: 16 },
  legendDash: { borderColor: colors.muted, borderStyle: 'dashed', borderTopWidth: 1.5, width: 16 },
  legendText: { color: colors.muted, fontFamily: fonts.body, fontSize: 12 },
  segment: { backgroundColor: colors.inset, borderRadius: 999, flexDirection: 'row', marginTop: 8, padding: 4 },
  segmentItem: { alignItems: 'center', borderRadius: 999, flex: 1, paddingVertical: 8 },
  segmentOn: { backgroundColor: '#2A2640' },
  segmentText: { color: colors.muted, fontFamily: fonts.medium, fontSize: 14 },
  segmentTextOn: { color: colors.pearl },
});
