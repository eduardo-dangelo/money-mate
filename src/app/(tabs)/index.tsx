import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ComingUpCard } from '../../components/ComingUpCard';
import { HeroCard } from '../../components/HeroCard';
import { MonthCard } from '../../components/MonthCard';
import { AppMark, PrimaryButton, Sheet } from '../../components/ui';
import { useLedger } from '../../data/LedgerContext';
import { formatMonthName, greetingFor } from '../../domain/dates';
import { fonts } from '../../theme/fonts';
import { colors } from '../../theme/tokens';

export default function SnapshotScreen() {
  const insets = useSafeAreaInsets();
  const { ledger, month, months, setMonth, snapshot } = useLedger();
  const [picking, setPicking] = useState(false);
  const greeting = greetingFor(new Date(), ledger.profile.displayName);

  return (
    <ScrollView contentContainerStyle={[styles.content, { paddingTop: insets.top + 8, paddingBottom: 28 }]}>
      <View style={styles.header}>
        {month ? (
          <Pressable accessibilityRole="button" onPress={() => setPicking(true)} style={styles.month}>
            <Text style={styles.monthText}>{formatMonthName(month)}</Text>
            <Text style={styles.chevron}>▾</Text>
          </Pressable>
        ) : (
          <View />
        )}
        <AppMark size={40} />
      </View>
      <Text style={styles.greeting}>{greeting}</Text>

      {snapshot && ledger.documents.length > 0 ? (
        <>
          <HeroCard snapshot={snapshot} ways={ledger.tweaks.length} />
          <MonthCard snapshot={snapshot} />
          <ComingUpCard items={snapshot.comingUp} />
        </>
      ) : (
        <View style={styles.empty}>
          <Text style={styles.emptyTitle}>Nothing in the pot yet</Text>
          <Text style={styles.emptyBody}>Drop in a statement and I'll sort the month. Messy is totally fine.</Text>
          <PrimaryButton label="Drop in a file" onPress={() => router.push('/drop-in')} />
        </View>
      )}

      <Sheet onClose={() => setPicking(false)} visible={picking}>
        <Text style={styles.sheetTitle}>Which month?</Text>
        {months.map((item) => (
          <Pressable
            key={item}
            onPress={() => {
              setMonth(item);
              setPicking(false);
            }}
            style={styles.monthOption}
          >
            <Text style={[styles.monthOptionText, item === month && styles.monthOptionOn]}>{formatMonthName(item)}</Text>
          </Pressable>
        ))}
      </Sheet>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { gap: 14, paddingHorizontal: 16 },
  header: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' },
  month: {
    alignItems: 'center',
    backgroundColor: colors.card,
    borderColor: colors.hairline,
    borderRadius: 999,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  monthText: { color: colors.pearl, fontFamily: fonts.semibold, fontSize: 14 },
  chevron: { color: colors.muted, fontSize: 12 },
  greeting: { color: colors.pearl, fontFamily: fonts.hero, fontSize: 32, letterSpacing: -1 },
  empty: { backgroundColor: colors.card, borderColor: colors.hairline, borderRadius: 22, borderWidth: 1, gap: 12, padding: 18 },
  emptyTitle: { color: colors.pearl, fontFamily: fonts.display, fontSize: 22 },
  emptyBody: { color: colors.muted, fontFamily: fonts.body, fontSize: 15, lineHeight: 22 },
  sheetTitle: { color: colors.pearl, fontFamily: fonts.display, fontSize: 22 },
  monthOption: { paddingVertical: 10 },
  monthOptionText: { color: colors.muted, fontFamily: fonts.medium, fontSize: 18 },
  monthOptionOn: { color: colors.pearl },
});
