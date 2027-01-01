import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Money } from '../../components/ui';
import { useLedger } from '../../data/LedgerContext';
import { formatDayMonth } from '../../domain/dates';
import { isIncome, isSpending } from '../../domain/engine/analysis';
import { merchantKey } from '../../domain/merchants';
import { formatGBP } from '../../domain/money';
import { fonts } from '../../theme/fonts';
import { colors } from '../../theme/tokens';

export default function MerchantScreen() {
  const insets = useSafeAreaInsets();
  const { key } = useLocalSearchParams<{ key: string }>();
  const decoded = decodeURIComponent(key ?? '');
  const { ledger } = useLedger();
  const rows = useMemo(
    () =>
      ledger.transactions
        .filter((item) => merchantKey(item.merchant) === decoded && item.category !== 'transfer')
        .sort((left, right) => right.date.localeCompare(left.date)),
    [decoded, ledger.transactions],
  );
  const label = rows[0]?.merchant ?? decoded;
  const spendTotal = rows.filter(isSpending).reduce((sum, item) => sum + item.amount, 0);
  const earnTotal = rows.filter(isIncome).reduce((sum, item) => sum + item.amount, 0);
  const earningOnly = earnTotal > 0 && spendTotal === 0;
  const total = earningOnly ? earnTotal : spendTotal;

  return (
    <ScrollView contentContainerStyle={[styles.content, { paddingTop: insets.top + 8, paddingBottom: 40 }]}>
      <Pressable onPress={() => router.back()} style={styles.back}>
        <Ionicons color={colors.lavender} name="chevron-back" size={22} />
        <Text style={styles.backText}>Trends</Text>
      </Pressable>
      <Text style={styles.title}>{label}</Text>
      <Text style={styles.subtitle}>
        {rows.length} transactions · {formatGBP(total)} {earningOnly ? 'earned' : 'spent'}
      </Text>
      {rows.map((transaction) => (
        <View key={transaction.id} style={styles.row}>
          <View style={{ flex: 1 }}>
            <Text style={styles.date}>{formatDayMonth(transaction.date)}</Text>
            <Text style={styles.cat}>{transaction.category}</Text>
          </View>
          <Money amount={transaction.amount} color={transaction.direction === 'in' ? colors.mint : colors.pearl} size={15} />
        </View>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { gap: 10, paddingHorizontal: 16 },
  back: { alignItems: 'center', flexDirection: 'row', gap: 2 },
  backText: { color: colors.lavender, fontFamily: fonts.medium, fontSize: 16 },
  title: { color: colors.pearl, fontFamily: fonts.hero, fontSize: 28, letterSpacing: -0.8 },
  subtitle: { color: colors.muted, fontFamily: fonts.body, fontSize: 14, marginTop: -4 },
  row: {
    borderTopColor: colors.hairline,
    borderTopWidth: 1,
    flexDirection: 'row',
    gap: 12,
    paddingVertical: 12,
  },
  date: { color: colors.pearl, fontFamily: fonts.medium, fontSize: 15 },
  cat: { color: colors.muted, fontFamily: fonts.body, fontSize: 12, marginTop: 2 },
});
