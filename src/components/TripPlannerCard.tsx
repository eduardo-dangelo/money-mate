import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Card } from './ui';
import { fonts } from '../theme/fonts';
import { colors } from '../theme/tokens';

/** Sample monthly split — visual only until AI / cost logic lands. */
const PLACEHOLDER_SPLIT = [
  { month: 'Jan', amountLabel: '£300' },
  { month: 'Feb', amountLabel: '£300' },
  { month: 'Mar', amountLabel: '£300' },
  { month: 'Apr', amountLabel: '£300' },
] as const;

/** Looks-only trip planner card — mic + manual fields + sample month split. */
export function TripPlannerCard() {
  const [destination, setDestination] = useState('Lisbon');
  const [cost, setCost] = useState('1200');

  return (
    <Card>
      <Text style={styles.title}>Trip planner</Text>
      <Text style={styles.lead}>Say where you’d like to go, or type it in — we’ll sketch how the cost spreads across months.</Text>

      <Pressable
        accessibilityLabel="Record destination"
        accessibilityRole="button"
        onPress={() => {}}
        style={styles.micRow}
      >
        <View style={styles.micButton}>
          <Ionicons color={colors.pearl} name="mic" size={22} />
        </View>
        <View style={styles.micCopy}>
          <Text style={styles.micTitle}>Tap to speak</Text>
          <Text style={styles.micHint}>“A week in Lisbon next spring…”</Text>
        </View>
        <Ionicons color={colors.muted} name="chevron-forward" size={18} />
      </Pressable>

      <Text style={styles.orLabel}>Or enter manually</Text>

      <Text style={styles.fieldLabel}>Destination</Text>
      <TextInput
        onChangeText={setDestination}
        placeholder="Where to?"
        placeholderTextColor={colors.muted}
        style={styles.input}
        value={destination}
      />

      <Text style={styles.fieldLabel}>Trip cost</Text>
      <View style={styles.costRow}>
        <Text style={styles.currency}>£</Text>
        <TextInput
          keyboardType="number-pad"
          onChangeText={setCost}
          placeholder="0"
          placeholderTextColor={colors.muted}
          style={[styles.input, styles.costInput]}
          value={cost}
        />
      </View>

      <View style={styles.preview}>
        <Text style={styles.previewTitle}>Month-by-month split</Text>
        <Text style={styles.previewFoot}>Sample preview — £1,200 across 4 months</Text>
        {PLACEHOLDER_SPLIT.map((item) => (
          <View key={item.month} style={styles.splitRow}>
            <Text style={styles.splitMonth}>{item.month}</Text>
            <View style={styles.splitTrack}>
              <View style={styles.splitFill} />
            </View>
            <Text style={styles.splitAmount}>{item.amountLabel}</Text>
          </View>
        ))}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  title: { color: colors.pearl, fontFamily: fonts.display, fontSize: 20 },
  lead: { color: colors.muted, fontFamily: fonts.body, fontSize: 14, lineHeight: 20, marginTop: 6 },
  micRow: {
    alignItems: 'center',
    backgroundColor: colors.inset,
    borderRadius: 16,
    flexDirection: 'row',
    gap: 12,
    marginTop: 14,
    padding: 12,
  },
  micButton: {
    alignItems: 'center',
    backgroundColor: colors.violet,
    borderRadius: 22,
    height: 44,
    justifyContent: 'center',
    width: 44,
  },
  micCopy: { flex: 1, gap: 2 },
  micTitle: { color: colors.pearl, fontFamily: fonts.semibold, fontSize: 15 },
  micHint: { color: colors.muted, fontFamily: fonts.body, fontSize: 12 },
  orLabel: {
    color: colors.muted,
    fontFamily: fonts.medium,
    fontSize: 12,
    letterSpacing: 0.4,
    marginBottom: 8,
    marginTop: 16,
    textTransform: 'uppercase',
  },
  fieldLabel: { color: colors.muted, fontFamily: fonts.medium, fontSize: 12, marginBottom: 6, marginTop: 8 },
  input: {
    backgroundColor: colors.inset,
    borderColor: colors.hairline,
    borderRadius: 14,
    borderWidth: 1,
    color: colors.pearl,
    fontFamily: fonts.body,
    fontSize: 16,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  costRow: { alignItems: 'center', flexDirection: 'row', gap: 8 },
  currency: { color: colors.muted, fontFamily: fonts.semibold, fontSize: 18 },
  costInput: { flex: 1 },
  preview: {
    backgroundColor: colors.inset,
    borderRadius: 16,
    gap: 10,
    marginTop: 16,
    padding: 14,
  },
  previewTitle: { color: colors.pearl, fontFamily: fonts.semibold, fontSize: 14 },
  previewFoot: { color: colors.muted, fontFamily: fonts.body, fontSize: 12, marginTop: -4 },
  splitRow: { alignItems: 'center', flexDirection: 'row', gap: 10 },
  splitMonth: { color: colors.muted, fontFamily: fonts.medium, fontSize: 13, width: 32 },
  splitTrack: {
    backgroundColor: colors.track,
    borderRadius: 99,
    flex: 1,
    height: 6,
    overflow: 'hidden',
  },
  splitFill: { backgroundColor: colors.sky, borderRadius: 99, height: 6, width: '100%' },
  splitAmount: {
    color: colors.pearl,
    fontFamily: fonts.semibold,
    fontSize: 13,
    fontVariant: ['tabular-nums'],
    minWidth: 44,
    textAlign: 'right',
  },
});
