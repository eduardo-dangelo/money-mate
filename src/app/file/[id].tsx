import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Reveal, RevealScrollView, StaggerEnter } from '../../components/StaggerEnter';
import { Card, Money } from '../../components/ui';
import { readDocumentText } from '../../data/documentStore';
import { useLedger } from '../../data/LedgerContext';
import { formatDayMonth, formatMonthName, monthKey } from '../../domain/dates';
import { formatGBP } from '../../domain/money';
import { fonts } from '../../theme/fonts';
import { colors } from '../../theme/tokens';

type Tab = 'original' | 'found';

export default function FileDetailScreen() {
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { ledger, removeDocument, markDocumentRead, rescan } = useLedger();
  const document = ledger.documents.find((item) => item.id === id);
  const [tab, setTab] = useState<Tab>('found');
  const [csvText, setCsvText] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (document) markDocumentRead(document.id);
  }, [document, markDocumentRead]);

  useEffect(() => {
    let live = true;
    if (document?.fileType === 'csv' && document.localUri) {
      readDocumentText(document.localUri).then((text) => {
        if (live) setCsvText(text);
      });
    }
    return () => {
      live = false;
    };
  }, [document]);

  const detail = useMemo(() => {
    const transactions = ledger.transactions
      .filter((item) => item.documentId === id)
      .sort((left, right) => right.date.localeCompare(left.date));
    const agreements = ledger.agreements.filter((item) => item.documentId === id);
    const comingIn = transactions.filter((item) => item.direction === 'in' && item.category === 'income').reduce((sum, item) => sum + item.amount, 0);
    const goingOut = transactions
      .filter((item) => item.direction === 'out' && item.category !== 'transfer')
      .reduce((sum, item) => sum + item.amount, 0);
    const month = transactions[0] ? monthKey(transactions[0].date) : null;
    return { transactions, agreements, comingIn, goingOut, month };
  }, [id, ledger.agreements, ledger.transactions]);

  if (!document) {
    return (
      <View style={[styles.missing, { paddingTop: insets.top + 24 }]}>
        <Text style={styles.title}>File not found</Text>
        <Pressable onPress={() => router.back()}>
          <Text style={styles.link}>Back to files</Text>
        </Pressable>
      </View>
    );
  }

  const csvRows = csvText
    ? csvText
        .trim()
        .split('\n')
        .map((line) => line.split(','))
    : [];

  return (
    <RevealScrollView contentContainerStyle={[styles.content, { paddingTop: insets.top + 8, paddingBottom: 40 }]}>
      <Pressable onPress={() => router.back()} style={styles.back}>
        <Ionicons color={colors.lavender} name="chevron-back" size={22} />
        <Text style={styles.backText}>Files</Text>
      </Pressable>
      <Text style={styles.title}>{document.filename}</Text>
      {detail.month ? <Text style={styles.subtitle}>{formatMonthName(detail.month)}</Text> : null}

      <View style={styles.tabs}>
        <Pressable onPress={() => setTab('original')} style={[styles.tab, tab === 'original' && styles.tabOn]}>
          <Text style={[styles.tabText, tab === 'original' && styles.tabTextOn]}>Original</Text>
        </Pressable>
        <Pressable onPress={() => setTab('found')} style={[styles.tab, tab === 'found' && styles.tabOn]}>
          <Text style={[styles.tabText, tab === 'found' && styles.tabTextOn]}>What we found</Text>
        </Pressable>
      </View>

      {tab === 'original' ? (
        <Reveal>
          <Card>
            {!document.localUri ? <Text style={styles.empty}>Original file isn’t available on this device.</Text> : null}
            {document.fileType === 'csv' && csvRows.length > 0 ? (
              <ScrollView horizontal>
                <View>
                  {csvRows.slice(0, 80).map((row, index) => (
                    <View key={index} style={styles.csvRow}>
                      {row.map((cell, cellIndex) => (
                        <Text key={cellIndex} style={[styles.csvCell, index === 0 && styles.csvHead]}>
                          {cell}
                        </Text>
                      ))}
                    </View>
                  ))}
                </View>
              </ScrollView>
            ) : null}
            {(document.fileType === 'image' || document.fileType === 'pdf') && document.localUri ? (
              document.fileType === 'image' ? (
                <ScrollView maximumZoomScale={3} minimumZoomScale={1}>
                  <Image resizeMode="contain" source={{ uri: document.localUri }} style={styles.image} />
                </ScrollView>
              ) : (
                <Text style={styles.empty}>
                  PDF saved on device. Open from Files if your OS viewer is needed — parsed details are on What we found.
                </Text>
              )
            ) : null}
          </Card>
        </Reveal>
      ) : (
        <StaggerEnter>
          <View style={styles.metrics}>
            <Metric label="Money in" amount={detail.comingIn} color={colors.mint} />
            <Metric label="Money out" amount={detail.goingOut} color={colors.pearl} />
          </View>
          {detail.agreements.length > 0 ? (
            <Card>
              <Text style={styles.cardTitle}>Agreements</Text>
              {detail.agreements.map((agreement) => (
                <View key={agreement.id} style={styles.agreement}>
                  <Text style={styles.agreementTitle}>{agreement.provider}</Text>
                  <Text style={styles.agreementBody}>
                    {agreement.type.replace('_', ' ')}
                    {agreement.monthlyPayment > 0 ? ` · ${formatGBP(agreement.monthlyPayment)} / mo` : ''}
                  </Text>
                </View>
              ))}
            </Card>
          ) : null}
          <Card>
            <Text style={styles.cardTitle}>Transactions</Text>
            {detail.transactions.length === 0 ? <Text style={styles.empty}>No line items on this file.</Text> : null}
            {detail.transactions.map((transaction) => (
              <View key={transaction.id} style={styles.tx}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.txMerchant}>{transaction.merchant}</Text>
                  <Text style={styles.txDate}>
                    {formatDayMonth(transaction.date)} · {transaction.category}
                  </Text>
                </View>
                <Money amount={transaction.amount} color={transaction.direction === 'in' ? colors.mint : colors.pearl} size={15} />
              </View>
            ))}
          </Card>
        </StaggerEnter>
      )}

      <Pressable
        disabled={busy}
        onPress={() => {
          setBusy(true);
          void rescan(document.id).finally(() => setBusy(false));
        }}
        style={styles.secondary}
      >
        <Text style={styles.secondaryText}>{busy ? 'Re-scanning…' : 'Re-scan'}</Text>
      </Pressable>
      <Pressable
        onPress={() => {
          removeDocument(document.id);
          router.replace('/');
        }}
        style={styles.delete}
      >
        <Text style={styles.deleteText}>Delete</Text>
      </Pressable>
    </RevealScrollView>
  );
}

function Metric({ label, amount, color }: { label: string; amount: number; color: string }) {
  return (
    <View style={styles.metric}>
      <Text style={styles.metricLabel}>{label}</Text>
      <Money amount={amount} color={color} size={18} weight="display" />
    </View>
  );
}

const styles = StyleSheet.create({
  content: { gap: 14, paddingHorizontal: 16 },
  missing: { backgroundColor: colors.canvas, flex: 1, gap: 12, paddingHorizontal: 16 },
  back: { alignItems: 'center', flexDirection: 'row', gap: 2 },
  backText: { color: colors.lavender, fontFamily: fonts.medium, fontSize: 16 },
  title: { color: colors.pearl, fontFamily: fonts.hero, fontSize: 26, letterSpacing: -0.8 },
  subtitle: { color: colors.muted, fontFamily: fonts.body, fontSize: 14, marginTop: -8 },
  link: { color: colors.lavender, fontFamily: fonts.semibold, fontSize: 15 },
  tabs: { flexDirection: 'row', gap: 8 },
  tab: {
    backgroundColor: colors.card,
    borderColor: colors.hairline,
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  tabOn: { backgroundColor: colors.inset, borderColor: colors.violet },
  tabText: { color: colors.muted, fontFamily: fonts.medium, fontSize: 13 },
  tabTextOn: { color: colors.pearl },
  metrics: { flexDirection: 'row', gap: 8 },
  metric: { backgroundColor: colors.card, borderColor: colors.hairline, borderRadius: 16, borderWidth: 1, flex: 1, gap: 4, padding: 12 },
  metricLabel: { color: colors.muted, fontFamily: fonts.medium, fontSize: 12 },
  cardTitle: { color: colors.pearl, fontFamily: fonts.display, fontSize: 18, marginBottom: 8 },
  agreement: { borderTopColor: colors.hairline, borderTopWidth: 1, gap: 2, paddingVertical: 10 },
  agreementTitle: { color: colors.pearl, fontFamily: fonts.semibold, fontSize: 15 },
  agreementBody: { color: colors.muted, fontFamily: fonts.body, fontSize: 13 },
  empty: { color: colors.muted, fontFamily: fonts.body, fontSize: 14 },
  tx: { borderTopColor: colors.hairline, borderTopWidth: 1, flexDirection: 'row', gap: 12, paddingVertical: 10 },
  txMerchant: { color: colors.pearl, fontFamily: fonts.medium, fontSize: 15 },
  txDate: { color: colors.muted, fontFamily: fonts.body, fontSize: 12, marginTop: 2 },
  csvRow: { flexDirection: 'row' },
  csvCell: { color: colors.pearl, fontFamily: fonts.body, fontSize: 12, minWidth: 90, paddingHorizontal: 6, paddingVertical: 4 },
  csvHead: { color: colors.lavender, fontFamily: fonts.semibold },
  image: { height: 420, width: '100%' },
  secondary: { alignItems: 'center', backgroundColor: colors.inset, borderRadius: 16, paddingVertical: 14 },
  secondaryText: { color: colors.pearl, fontFamily: fonts.semibold, fontSize: 15 },
  delete: { alignItems: 'center', backgroundColor: colors.amberTint, borderRadius: 16, paddingVertical: 14 },
  deleteText: { color: colors.amber, fontFamily: fonts.semibold, fontSize: 15 },
});
