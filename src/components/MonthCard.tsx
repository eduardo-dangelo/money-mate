import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { MonthSnapshot } from '../domain/engine/snapshot';
import { formatGBP } from '../domain/money';
import { fonts } from '../theme/fonts';
import { colors } from '../theme/tokens';
import { Card } from './ui';

const segments = [
  { key: 'essentials', label: 'Essentials', color: colors.violet },
  { key: 'agreements', label: 'Agreements', color: colors.amber },
  { key: 'everyday', label: 'Everyday', color: colors.lavender },
] as const;

export function MonthCard({ snapshot }: { snapshot: MonthSnapshot }) {
  const scale = Math.max(snapshot.comingIn, snapshot.goingOut, 1);
  const tone = snapshot.onTrack ? colors.mint : colors.amber;
  const header = snapshot.onTrack ? `${formatGBP(snapshot.surplus)} left over` : `${formatGBP(Math.abs(snapshot.surplus))} gap`;

  return (
    <Card>
      <View style={styles.header}>
        <Text style={styles.title}>This month</Text>
        <Text style={[styles.headerValue, { color: tone }]}>{header}</Text>
      </View>

      <BarRow amount={snapshot.comingIn} label="Coming in" width={snapshot.comingIn / scale}>
        <View style={[styles.solid, { backgroundColor: colors.mint, flex: 1 }]} />
      </BarRow>
      <BarRow amount={snapshot.goingOut} label="Going out" width={snapshot.goingOut / scale}>
        {segments.map((segment) => (
          <View key={segment.key} style={{ backgroundColor: segment.color, flex: Math.max(snapshot[segment.key], 0.001) }} />
        ))}
      </BarRow>

      <View style={styles.tiles}>
        {segments.map((segment) => (
          <View key={segment.key} style={styles.tile}>
            <View style={styles.tileLabel}>
              <View style={[styles.dot, { backgroundColor: segment.color }]} />
              <Text style={styles.tileName}>{segment.label}</Text>
            </View>
            <Text style={styles.tileValue}>{formatGBP(snapshot[segment.key])}</Text>
          </View>
        ))}
      </View>
    </Card>
  );
}

function BarRow({ label, amount, width, children }: { label: string; amount: number; width: number; children: ReactNode }) {
  return (
    <View style={styles.row}>
      <View style={styles.rowTop}>
        <Text style={styles.rowLabel}>{label}</Text>
        <Text style={styles.rowAmount}>{formatGBP(amount)}</Text>
      </View>
      <View style={styles.track}>
        <View style={[styles.bar, { width: `${Math.max(4, Math.round(width * 100))}%` }]}>{children}</View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  header: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' },
  title: { color: colors.pearl, fontFamily: fonts.semibold, fontSize: 16 },
  headerValue: { fontFamily: fonts.semibold, fontSize: 14, fontVariant: ['tabular-nums'] },
  row: { marginTop: 14 },
  rowTop: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 },
  rowLabel: { color: colors.pearl, fontFamily: fonts.medium, fontSize: 14 },
  rowAmount: { color: colors.pearl, fontFamily: fonts.semibold, fontSize: 14, fontVariant: ['tabular-nums'] },
  track: { backgroundColor: colors.track, borderRadius: 999, height: 10, overflow: 'hidden' },
  bar: { borderRadius: 999, flexDirection: 'row', height: 10, overflow: 'hidden' },
  solid: { height: 10 },
  tiles: { flexDirection: 'row', gap: 8, marginTop: 14 },
  tile: { backgroundColor: colors.inset, borderRadius: 14, flex: 1, gap: 6, padding: 10 },
  tileLabel: { alignItems: 'center', flexDirection: 'row', gap: 6 },
  dot: { borderRadius: 4, height: 8, width: 8 },
  tileName: { color: colors.muted, fontFamily: fonts.medium, fontSize: 11 },
  tileValue: { color: colors.pearl, fontFamily: fonts.semibold, fontSize: 14, fontVariant: ['tabular-nums'] },
});
