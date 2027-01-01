import { Ionicons } from '@expo/vector-icons';
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { asISODate, daysBetween, formatDayMonth, parseISODate, todayISO } from '../domain/dates';
import { formatGBP, gbp } from '../domain/money';
import { fonts } from '../theme/fonts';
import { colors } from '../theme/tokens';
import { cardEntering, Reveal } from './StaggerEnter';
import { Card, HighlightPressable, IconBubble, titleIconButtonStyle } from './ui';

const DUE_SOON_DAYS = 3;
const PREVIEW_COUNT = 3;

type Frequency = 'Weekly' | 'Monthly' | 'Yearly';

type RecurringPayment = {
  id: string;
  merchant: string;
  icon: keyof typeof Ionicons.glyphMap;
  amountPence: number;
  frequency: Frequency;
  dueInDays: number;
};

/** Mock data until bank connections provide real mandates; due dates are offsets from today. */
const RECURRING_PAYMENTS: RecurringPayment[] = [
  { id: 'dd-insurance', merchant: 'Aviva Home Insurance', icon: 'shield-checkmark-outline', amountPence: gbp(24.5), frequency: 'Monthly', dueInDays: 16 },
  { id: 'dd-energy', merchant: 'Octopus Energy', icon: 'flash-outline', amountPence: gbp(96), frequency: 'Monthly', dueInDays: 22 },
  { id: 'dd-gym', merchant: 'PureGym', icon: 'barbell-outline', amountPence: gbp(29.99), frequency: 'Monthly', dueInDays: 29 },
  { id: 'dd-netflix', merchant: 'Netflix', icon: 'tv-outline', amountPence: gbp(10.99), frequency: 'Monthly', dueInDays: 9 },
  { id: 'dd-spotify', merchant: 'Spotify', icon: 'musical-notes-outline', amountPence: gbp(11.99), frequency: 'Monthly', dueInDays: 3 },
  { id: 'dd-tv', merchant: 'TV Licence', icon: 'radio-outline', amountPence: gbp(169.5), frequency: 'Yearly', dueInDays: 102 },
  { id: 'so-rent', merchant: 'Rent — Oak Lettings', icon: 'home-outline', amountPence: gbp(1150), frequency: 'Monthly', dueInDays: 12 },
  { id: 'so-savings', merchant: 'Savings pot', icon: 'wallet-outline', amountPence: gbp(200), frequency: 'Monthly', dueInDays: 6 },
  { id: 'so-cleaner', merchant: 'Cleaner — M. Silva', icon: 'sparkles-outline', amountPence: gbp(40), frequency: 'Weekly', dueInDays: 1 },
];

function addDays(iso: string, days: number): string {
  const date = parseISODate(iso);
  date.setUTCDate(date.getUTCDate() + days);
  return asISODate(date);
}

function plural(count: number, unit: string): string {
  return `in ${count} ${unit}${count === 1 ? '' : 's'}`;
}

function relativeDueLabel(daysUntil: number): string {
  if (daysUntil <= 0) return 'Today';
  if (daysUntil === 1) return 'Tomorrow';
  if (daysUntil < 14) return plural(daysUntil, 'day');
  if (daysUntil < 60) return plural(Math.round(daysUntil / 7), 'week');
  return plural(Math.round(daysUntil / 30), 'month');
}

/** Upcoming standing orders & direct debits, soonest first (mock data for now). */
export function StandingOrdersCard() {
  const [playId, setPlayId] = useState(0);
  const [expanded, setExpanded] = useState(false);
  const replayEntrance = useCallback(() => setPlayId((current) => current + 1), []);
  const toggleExpanded = useCallback(() => setExpanded((current) => !current), []);
  const today = todayISO();
  const upcoming = RECURRING_PAYMENTS.map((item) => {
    const dueISO = addDays(today, item.dueInDays);
    return { ...item, dueISO, daysUntil: daysBetween(today, dueISO) };
  }).sort((a, b) => a.daysUntil - b.daysUntil);
  const visible = expanded ? upcoming : upcoming.slice(0, PREVIEW_COUNT);
  const hiddenCount = upcoming.length - PREVIEW_COUNT;

  return (
    <Card>
      <Reveal onReveal={replayEntrance}>
        <View style={styles.cardHead}>
          <View style={styles.titleRow}>
            <Ionicons color={colors.lavender} name="calendar-outline" size={18} />
            <Text style={styles.title}>Scheduled</Text>
          </View>
          <HighlightPressable
            accessibilityLabel="Scheduled tip"
            accessibilityRole="button"
            onPress={() => {}}
            style={titleIconButtonStyle}
          >
            <Ionicons color={colors.muted} name="information-circle-outline" size={20} />
          </HighlightPressable>
        </View>
        <Text style={styles.sub}>{upcoming.length} upcoming payments · soonest first · sample data</Text>

        <View style={styles.timeline}>
          {visible.map((item, index) => {
            const isDueSoon = item.daysUntil <= DUE_SOON_DAYS;
            const staggerIndex = index >= PREVIEW_COUNT ? index - PREVIEW_COUNT : index;
            return (
              <Animated.View
                entering={cardEntering(staggerIndex)}
                key={`${playId}-${item.id}`}
                style={[styles.row, index > 0 && styles.rowDivider]}
              >
                <IconBubble name={item.icon} />
                <View style={styles.rowCopy}>
                  <Text numberOfLines={1} style={styles.merchant}>
                    {item.merchant}
                  </Text>
                  <Text style={styles.meta}>
                    {item.frequency} · {formatDayMonth(item.dueISO)}
                  </Text>
                </View>
                <View style={styles.rowEnd}>
                  <Text style={styles.amount}>{formatGBP(item.amountPence)}</Text>
                  <Text style={[styles.due, isDueSoon && styles.dueSoon]}>{relativeDueLabel(item.daysUntil)}</Text>
                </View>
              </Animated.View>
            );
          })}
          {hiddenCount > 0 ? (
            <Pressable
              accessibilityRole="button"
              onPress={toggleExpanded}
              style={styles.toggleRow}
            >
              <Text style={styles.toggleLabel}>{expanded ? 'Show less' : 'See all →'}</Text>
            </Pressable>
          ) : null}
        </View>
      </Reveal>
    </Card>
  );
}

const styles = StyleSheet.create({
  cardHead: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', marginBottom: 10 },
  titleRow: { alignItems: 'center', flex: 1, flexDirection: 'row', gap: 8, paddingRight: 8 },
  title: { color: colors.pearl, flexShrink: 1, fontFamily: fonts.display, fontSize: 18 },
  sub: { color: colors.muted, fontFamily: fonts.body, fontSize: 13, marginTop: 6 },
  timeline: { marginTop: 14 },
  row: { alignItems: 'center', flexDirection: 'row', gap: 12, paddingVertical: 10 },
  rowDivider: { borderTopColor: colors.hairline, borderTopWidth: 1 },
  rowCopy: { flex: 1, gap: 2 },
  rowEnd: { alignItems: 'flex-end', gap: 2 },
  merchant: { color: colors.pearl, fontFamily: fonts.medium, fontSize: 14 },
  meta: { color: colors.muted, fontFamily: fonts.body, fontSize: 12 },
  amount: { color: colors.pearl, fontFamily: fonts.semibold, fontSize: 15, fontVariant: ['tabular-nums'] },
  due: { color: colors.muted, fontFamily: fonts.medium, fontSize: 12 },
  dueSoon: { color: colors.amber },
  toggleRow: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'flex-start',
    paddingBottom: 2,
    paddingTop: 12,
  },
  toggleLabel: { color: colors.lavender, fontFamily: fonts.semibold, fontSize: 14 },
});
