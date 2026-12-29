import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { AddSheet } from './AddSheet';
import { Card, HighlightPressable } from './ui';
import { useLedger } from '../data/LedgerContext';
import { loadedOpenBankingSamples } from '../data/openBankingSamples';
import { formatMonthName, monthKey } from '../domain/dates';
import { BANK_CONNECTIONS_ENABLED, type Document, type DocumentType } from '../domain/types';
import { fonts } from '../theme/fonts';
import { colors } from '../theme/tokens';

type Filter = 'all' | 'bank' | 'card' | 'agreements';

function matchesFilter(document: Document, filter: Filter): boolean {
  if (filter === 'all') return true;
  if (filter === 'bank') return document.documentType === 'bank_statement';
  if (filter === 'card') return document.documentType === 'credit_card';
  return document.documentType === 'car_finance' || document.documentType === 'mortgage';
}

function typeLabel(type: DocumentType): string {
  if (type === 'bank_statement') return 'Bank statement';
  if (type === 'credit_card') return 'Credit card';
  if (type === 'car_finance') return 'Car finance';
  if (type === 'mortgage') return 'Mortgage';
  return 'Document';
}

function initials(filename: string): string {
  const token = filename.replace(/\.[^.]+$/, '').split(/[_\s-]/)[0] ?? 'F';
  return token.slice(0, 2).toUpperCase();
}

/** Full accounts & sources library for the dedicated `/accounts` screen (no outer ScrollView). */
export function AccountsSection() {
  const { ledger } = useLedger();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [addOpen, setAddOpen] = useState(false);

  const groups = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const docs = ledger.documents.filter((document) => {
      if (!matchesFilter(document, filter)) return false;
      if (!needle) return true;
      return document.filename.toLowerCase().includes(needle) || document.summaryLabel.toLowerCase().includes(needle);
    });
    const map = new Map<string, Document[]>();
    for (const document of docs) {
      const month = document.periodEnd ? monthKey(document.periodEnd) : monthKey(document.uploadedAt);
      const list = map.get(month) ?? [];
      list.push(document);
      map.set(month, list);
    }
    return [...map.entries()].sort((left, right) => right[0].localeCompare(left[0]));
  }, [filter, ledger.documents, query]);

  return (
    <View style={styles.section}>
      <View style={styles.titleRow}>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>Accounts & sources</Text>
          <Text style={styles.subtitle}>Banks, files, and anything you’ve added by hand.</Text>
        </View>
        <Pressable onPress={() => setAddOpen(true)} style={styles.addBtn}>
          <Ionicons color={colors.pearl} name="add" size={18} />
          <Text style={styles.addBtnText}>Add files</Text>
        </Pressable>
      </View>

      <Card>
        <Text style={styles.connTitle}>Bank connections</Text>
        {ledger.connections.length > 0 ? (
          ledger.connections.map((connection) => {
            const sample = loadedOpenBankingSamples().find((item) => item.file.connection.id === connection.id);
            return (
              <View key={connection.id} style={styles.connRow}>
                <Text style={styles.connName}>{connection.provider}</Text>
                <Text style={styles.connBody}>
                  {connection.status === 'connected' ? 'Connected' : connection.status}
                  {sample ? ` · ${sample.file.source.transactionCount} transactions` : ''}
                </Text>
                {__DEV__ && sample ? (
                  <Pressable
                    onPress={() =>
                      router.push({ pathname: '/debug/open-banking-sample', params: { id: sample.id } })
                    }
                  >
                    <Text style={styles.connJson}>View Open Banking JSON</Text>
                  </Pressable>
                ) : null}
              </View>
            );
          })
        ) : (
          <Text style={styles.connBody}>Coming soon: connect your bank to skip uploads.</Text>
        )}
        {BANK_CONNECTIONS_ENABLED ? (
          <Pressable style={styles.connBtn}>
            <Text style={styles.connBtnText}>Connect a bank</Text>
          </Pressable>
        ) : null}
      </Card>

      {ledger.documents.length === 0 ? (
        ledger.connections.length === 0 ? (
          <Text style={styles.empty}>No files yet — tap Add files to get started.</Text>
        ) : null
      ) : (
        <>
          <View style={styles.search}>
            <Ionicons color={colors.muted} name="search" size={18} />
            <TextInput
              onChangeText={setQuery}
              placeholder="Search files"
              placeholderTextColor={colors.muted}
              style={styles.searchInput}
              value={query}
            />
          </View>

          <View style={styles.filters}>
            {(
              [
                ['all', 'All'],
                ['bank', 'Bank'],
                ['card', 'Credit card'],
                ['agreements', 'Agreements'],
              ] as const
            ).map(([id, label]) => (
              <Pressable key={id} onPress={() => setFilter(id)} style={[styles.chip, filter === id && styles.chipOn]}>
                <Text style={[styles.chipText, filter === id && styles.chipTextOn]}>{label}</Text>
              </Pressable>
            ))}
          </View>

          {groups.map(([month, documents]) => (
            <View key={month} style={styles.group}>
              <Text style={styles.groupTitle}>
                {formatMonthName(month)} {month.slice(0, 4)}
              </Text>
              {documents.map((document) => {
                const count = ledger.transactions.filter((item) => item.documentId === document.id).length;
                return (
                  <HighlightPressable
                    key={document.id}
                    onPress={() => router.push(`/file/${document.id}`)}
                    style={styles.row}
                  >
                    <View style={styles.icon}>
                      <Text style={styles.initials}>{initials(document.filename)}</Text>
                    </View>
                    <View style={styles.rowCopy}>
                      <Text numberOfLines={1} style={styles.filename}>
                        {document.filename}
                      </Text>
                      <Text style={styles.meta}>
                        {typeLabel(document.documentType)}
                        {document.periodStart && document.periodEnd
                          ? ` · ${document.periodStart.slice(5)}–${document.periodEnd.slice(5)}`
                          : ''}
                        {document.readAt ? ' · Read' : ' · New'}
                      </Text>
                      <Text style={styles.meta}>{document.summaryLabel || `${count} transactions`}</Text>
                    </View>
                    <Ionicons color={colors.muted} name="chevron-forward" size={18} />
                  </HighlightPressable>
                );
              })}
            </View>
          ))}
        </>
      )}
      <AddSheet onClose={() => setAddOpen(false)} visible={addOpen} />
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: 14 },
  titleRow: { alignItems: 'flex-start', flexDirection: 'row', gap: 12 },
  title: { color: colors.pearl, fontFamily: fonts.hero, fontSize: 28, letterSpacing: -0.8 },
  subtitle: { color: colors.muted, fontFamily: fonts.body, fontSize: 15, lineHeight: 22, marginTop: -6 },
  empty: { color: colors.muted, fontFamily: fonts.body, fontSize: 14, lineHeight: 20 },
  addBtn: {
    alignItems: 'center',
    backgroundColor: colors.violet,
    borderRadius: 999,
    flexDirection: 'row',
    gap: 4,
    marginTop: 6,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  addBtnText: { color: colors.pearl, fontFamily: fonts.semibold, fontSize: 13 },
  connTitle: { color: colors.pearl, fontFamily: fonts.display, fontSize: 18 },
  connBody: { color: colors.muted, fontFamily: fonts.body, fontSize: 14, marginTop: 6 },
  connRow: { gap: 2, marginTop: 10 },
  connName: { color: colors.pearl, fontFamily: fonts.semibold, fontSize: 16 },
  connJson: { color: colors.lavender, fontFamily: fonts.semibold, fontSize: 13, marginTop: 6 },
  connBtn: {
    alignSelf: 'flex-start',
    backgroundColor: colors.violet,
    borderRadius: 999,
    marginTop: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  connBtnText: { color: colors.pearl, fontFamily: fonts.semibold, fontSize: 14 },
  search: {
    alignItems: 'center',
    backgroundColor: colors.card,
    borderColor: colors.hairline,
    borderRadius: 14,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  searchInput: { color: colors.pearl, flex: 1, fontFamily: fonts.body, fontSize: 15, padding: 0 },
  filters: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    backgroundColor: colors.card,
    borderColor: colors.hairline,
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  chipOn: { backgroundColor: colors.inset, borderColor: colors.violet },
  chipText: { color: colors.muted, fontFamily: fonts.medium, fontSize: 13 },
  chipTextOn: { color: colors.pearl },
  group: { gap: 8 },
  groupTitle: {
    color: colors.muted,
    fontFamily: fonts.medium,
    fontSize: 12,
    letterSpacing: 0.6,
    textTransform: 'uppercase',
  },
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
  icon: {
    alignItems: 'center',
    backgroundColor: colors.inset,
    borderRadius: 12,
    height: 40,
    justifyContent: 'center',
    width: 40,
  },
  initials: { color: colors.lavender, fontFamily: fonts.semibold, fontSize: 13 },
  rowCopy: { flex: 1, gap: 2 },
  filename: { color: colors.pearl, fontFamily: fonts.semibold, fontSize: 15 },
  meta: { color: colors.muted, fontFamily: fonts.body, fontSize: 12 },
});
