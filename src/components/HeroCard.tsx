import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { formatDayMonth, formatMonthShort } from '../domain/dates';
import type { MonthSnapshot } from '../domain/engine/snapshot';
import { formatGBP } from '../domain/money';
import { fonts } from '../theme/fonts';
import { colors } from '../theme/tokens';
import { Card } from './ui';

export function HeroCard({ snapshot, ways }: { snapshot: MonthSnapshot; ways: number }) {
  const tone = snapshot.onTrack ? colors.mint : colors.amber;
  const monthShort = formatMonthShort(snapshot.month);
  const paydayLabel = formatDayMonth(snapshot.payday);
  const wayLabel = ways === 1 ? '1 way to close the gap' : `${ways} ways to close the gap`;

  return (
    <Card>
      <View style={styles.top}>
        <Text style={styles.label}>{snapshot.onTrack ? `Safe to spend until ${paydayLabel}` : `Before payday on ${paydayLabel}`}</Text>
        <View style={[styles.pill, { backgroundColor: snapshot.onTrack ? colors.mintTint : colors.amberTint }]}>
          <View style={[styles.dot, { backgroundColor: tone }]} />
          <Text style={[styles.pillText, { color: tone }]}>{snapshot.onTrack ? 'On track' : 'Tight month'}</Text>
        </View>
      </View>

      <View style={styles.figureRow}>
        <Text style={[styles.figure, { color: snapshot.onTrack ? colors.pearl : colors.amber }]}>
          {formatGBP(Math.abs(snapshot.surplus))}
        </Text>
        {snapshot.onTrack ? (
          <Text style={styles.daily}>{formatGBP(snapshot.dailyAllowance)} / day</Text>
        ) : (
          <Text style={styles.short}>short</Text>
        )}
      </View>

      <View style={styles.track}>
        <View style={[styles.fill, { width: `${Math.round(snapshot.pacing * 100)}%`, backgroundColor: snapshot.onTrack ? colors.violet : colors.amber }]} />
        <View style={[styles.knob, { left: `${Math.round(snapshot.pacing * 100)}%`, borderColor: snapshot.onTrack ? colors.lavender : colors.amber }]} />
      </View>
      <View style={styles.scale}>
        <Text style={styles.scaleText}>1 {monthShort}</Text>
        <Text style={styles.scaleText}>Today</Text>
        <Text style={styles.scaleText}>{paydayLabel}</Text>
      </View>

      {snapshot.onTrack ? (
        <View style={styles.note}>
          <Ionicons color={colors.mint} name="checkmark-circle" size={16} />
          <Text style={styles.noteText}>Bills and minimum payments are already set aside.</Text>
        </View>
      ) : (
        <View style={styles.callout}>
          <Ionicons color={colors.amber} name="alert-circle-outline" size={18} />
          <View style={styles.calloutCopy}>
            <Text style={styles.calloutText}>
              Upcoming bills are {formatGBP(Math.abs(snapshot.surplus))} above what's left — no panic.
            </Text>
            {ways > 0 ? (
              <Pressable accessibilityRole="link" onPress={() => router.push('/plan')}>
                <Text style={styles.calloutLink}>{wayLabel} →</Text>
              </Pressable>
            ) : null}
          </View>
        </View>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  top: { alignItems: 'center', flexDirection: 'row', gap: 12, justifyContent: 'space-between' },
  label: { color: colors.muted, flex: 1, fontFamily: fonts.medium, fontSize: 14 },
  pill: { alignItems: 'center', borderRadius: 999, flexDirection: 'row', gap: 6, paddingHorizontal: 10, paddingVertical: 5 },
  dot: { borderRadius: 4, height: 7, width: 7 },
  pillText: { fontFamily: fonts.semibold, fontSize: 13 },
  figureRow: { alignItems: 'flex-end', flexDirection: 'row', gap: 8, marginTop: 14 },
  figure: { fontFamily: fonts.hero, fontSize: 56, fontVariant: ['tabular-nums'], letterSpacing: -1.8 },
  daily: { color: colors.muted, fontFamily: fonts.medium, fontSize: 16, fontVariant: ['tabular-nums'], marginBottom: 10 },
  short: { color: colors.amber, fontFamily: fonts.display, fontSize: 22, marginBottom: 10 },
  track: { backgroundColor: colors.track, borderRadius: 999, height: 8, marginTop: 16 },
  fill: { borderRadius: 999, height: 8 },
  knob: {
    backgroundColor: colors.pearl,
    borderRadius: 8,
    borderWidth: 3,
    height: 16,
    marginLeft: -8,
    position: 'absolute',
    top: -4,
    width: 16,
  },
  scale: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 10 },
  scaleText: { color: colors.muted, fontFamily: fonts.medium, fontSize: 12 },
  note: { alignItems: 'center', flexDirection: 'row', gap: 8, marginTop: 14 },
  noteText: { color: colors.pearl, flex: 1, fontFamily: fonts.body, fontSize: 14 },
  callout: {
    backgroundColor: colors.amberTint,
    borderColor: 'rgba(242, 163, 89, 0.28)',
    borderRadius: 16,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 10,
    marginTop: 16,
    padding: 12,
  },
  calloutCopy: { flex: 1, gap: 6 },
  calloutText: { color: colors.pearl, fontFamily: fonts.medium, fontSize: 14, lineHeight: 20 },
  calloutLink: { color: colors.amber, fontFamily: fonts.semibold, fontSize: 14 },
});
