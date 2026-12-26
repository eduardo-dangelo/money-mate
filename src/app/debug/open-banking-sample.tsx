import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { openBankingSampleById } from '../../data/openBankingSamples';
import { fonts } from '../../theme/fonts';
import { colors } from '../../theme/tokens';

const MONO = Platform.select({ ios: 'Menlo', android: 'monospace', default: 'monospace' });

/** Dev-only viewer for a bundled Open Banking sample JSON file. */
export default function OpenBankingSampleDebugScreen() {
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const sample = openBankingSampleById(id ?? 'monzo');
  const file = sample?.file ?? null;
  const [showRaw, setShowRaw] = useState(false);
  const raw = useMemo(() => (file ? JSON.stringify(file, null, 2) : ''), [file]);

  if (!__DEV__) {
    return (
      <View style={[styles.missing, { paddingTop: insets.top + 24 }]}>
        <Text style={styles.title}>Not available</Text>
        <Pressable onPress={() => router.back()}>
          <Text style={styles.link}>Back</Text>
        </Pressable>
      </View>
    );
  }

  if (!sample || !file) {
    return (
      <View style={[styles.missing, { paddingTop: insets.top + 24 }]}>
        <Text style={styles.title}>Sample not found</Text>
        <Pressable onPress={() => router.back()}>
          <Text style={styles.link}>Back</Text>
        </Pressable>
      </View>
    );
  }

  const transactions = file.transactions.Data.Transaction;

  return (
    <ScrollView
      contentContainerStyle={[styles.content, { paddingTop: insets.top + 8, paddingBottom: insets.bottom + 32 }]}
      style={styles.root}
    >
      <Pressable onPress={() => router.back()} style={styles.back}>
        <Ionicons color={colors.lavender} name="chevron-back" size={22} />
        <Text style={styles.backText}>Back</Text>
      </Pressable>
      <Text style={styles.kicker}>Dev · Open Banking JSON</Text>
      <Text style={styles.title}>{sample.title}</Text>
      <Text style={styles.meta}>
        {file.connection.provider} · {file.source.transactionCount} transactions ·{' '}
        {file.source.fromDate} – {file.source.toDate}
      </Text>
      {file.account.openingBalance ? (
        <Text style={styles.meta}>
          Opening balance £{file.account.openingBalance}
          {file.account.openingBalanceDate ? ` on ${file.account.openingBalanceDate}` : ''}
        </Text>
      ) : null}

      <Pressable onPress={() => setShowRaw((value) => !value)} style={styles.toggle}>
        <Text style={styles.toggleText}>{showRaw ? 'Show transaction list' : 'Show raw JSON'}</Text>
      </Pressable>

      {showRaw ? (
        <Text selectable style={styles.raw}>
          {raw}
        </Text>
      ) : (
        transactions.map((transaction) => {
          const signed =
            transaction.CreditDebitIndicator === 'Debit'
              ? `−£${transaction.Amount.Amount}`
              : `+£${transaction.Amount.Amount}`;
          const balance = transaction.Balance
            ? `${transaction.Balance.CreditDebitIndicator === 'Debit' ? '−' : ''}£${transaction.Balance.Amount.Amount}`
            : '—';
          return (
            <View key={transaction.TransactionId ?? transaction.BookingDateTime + signed} style={styles.row}>
              <View style={styles.rowCopy}>
                <Text style={styles.merchant}>
                  {transaction.MerchantDetails?.MerchantName ?? transaction.TransactionInformation ?? 'Transaction'}
                </Text>
                <Text style={styles.rowMeta}>
                  {transaction.BookingDateTime.slice(0, 10)} · {transaction.CreditDebitIndicator} · {transaction.Status}
                </Text>
              </View>
              <View style={styles.amounts}>
                <Text style={styles.amount}>{signed}</Text>
                <Text style={styles.balance}>{balance}</Text>
              </View>
            </View>
          );
        })
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { backgroundColor: colors.canvas, flex: 1 },
  content: { gap: 10, paddingHorizontal: 20 },
  missing: { alignItems: 'center', backgroundColor: colors.canvas, flex: 1, gap: 12 },
  back: { alignItems: 'center', alignSelf: 'flex-start', flexDirection: 'row', gap: 2, marginBottom: 4 },
  backText: { color: colors.lavender, fontFamily: fonts.medium, fontSize: 16 },
  kicker: { color: colors.muted, fontFamily: fonts.medium, fontSize: 12, letterSpacing: 0.6, textTransform: 'uppercase' },
  title: { color: colors.pearl, fontFamily: fonts.hero, fontSize: 28, letterSpacing: -0.8 },
  meta: { color: colors.muted, fontFamily: fonts.body, fontSize: 14, lineHeight: 20 },
  link: { color: colors.lavender, fontFamily: fonts.semibold, fontSize: 16 },
  toggle: {
    alignSelf: 'flex-start',
    backgroundColor: colors.inset,
    borderRadius: 999,
    marginTop: 6,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  toggleText: { color: colors.lavender, fontFamily: fonts.semibold, fontSize: 14 },
  raw: { color: colors.pearl, fontFamily: MONO, fontSize: 11, lineHeight: 16 },
  row: {
    alignItems: 'center',
    backgroundColor: colors.card,
    borderColor: colors.hairline,
    borderRadius: 16,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 12,
    padding: 12,
  },
  rowCopy: { flex: 1, gap: 2 },
  merchant: { color: colors.pearl, fontFamily: fonts.semibold, fontSize: 15 },
  rowMeta: { color: colors.muted, fontFamily: fonts.body, fontSize: 12 },
  amounts: { alignItems: 'flex-end', gap: 2 },
  amount: { color: colors.pearl, fontFamily: fonts.semibold, fontSize: 14 },
  balance: { color: colors.muted, fontFamily: fonts.body, fontSize: 12 },
});
