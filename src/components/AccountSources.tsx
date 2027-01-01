import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { Easing, FadeInRight } from 'react-native-reanimated';
import type { DocumentType, Ledger } from '../domain/types';
import { fonts } from '../theme/fonts';
import { colors, radii } from '../theme/tokens';
import { BankLogo } from './BankLogo';
import { Reveal } from './StaggerEnter';
import { HighlightPressable, IconBubble } from './ui';

/** Soft horizontal cascade for the logo chip row (mirrors StaggerEnter, from the right). */
const CHIP_ENTER_MS = 360;
const CHIP_STAGGER_MS = 48;
const CHIP_SLIDE_X = 10;

export type AccountSourceKind = 'bank' | 'file' | 'manual';

export type AccountSourceItem = {
  id: string;
  kind: AccountSourceKind;
  title: string;
  subtitle: string;
  documentId?: string;
};

function documentTypeLabel(type: DocumentType): string {
  if (type === 'bank_statement') return 'Bank statement';
  if (type === 'credit_card') return 'Credit card';
  if (type === 'car_finance') return 'Car finance';
  if (type === 'mortgage') return 'Mortgage';
  return 'File';
}

export function buildAccountSources(ledger: Ledger): AccountSourceItem[] {
  const banks: AccountSourceItem[] =
    ledger.connections.length > 0
      ? ledger.connections.map((connection) => ({
          id: connection.id,
          kind: 'bank',
          title: connection.provider,
          subtitle: connection.status === 'connected' ? 'Connected' : 'Bank connection',
        }))
      : [
          ...new Set(
            ledger.accounts
              .filter((account) => account.type === 'current' || account.type === 'savings')
              .map((account) => account.provider),
          ),
        ].map((provider) => ({
          id: `provider-${provider}`,
          kind: 'bank' as const,
          title: provider,
          subtitle: 'Account',
        }));

  const files: AccountSourceItem[] = ledger.documents
    .filter((document) => document.parserSource !== 'manual')
    .map((document) => ({
      id: document.id,
      kind: 'file' as const,
      title: document.filename,
      subtitle: documentTypeLabel(document.documentType),
      documentId: document.id,
    }));

  const manuals: AccountSourceItem[] = ledger.documents
    .filter((document) => document.parserSource === 'manual')
    .map((document) => ({
      id: document.id,
      kind: 'manual' as const,
      title: document.filename,
      subtitle: 'Manual input',
      documentId: document.id,
    }));

  return [...banks, ...files, ...manuals];
}

export function AccountSourceIcon({ item, muted }: { item: AccountSourceItem; muted?: boolean }) {
  if (item.kind === 'bank') return <BankLogo muted={muted} provider={item.title} />;
  if (item.kind === 'manual') return <IconBubble muted={muted} name="create-outline" tint={colors.amber} />;
  return <IconBubble muted={muted} name="document-text-outline" />;
}

/** Row of source logo chips with a light right→left cascade-in. */
export function AccountSourcesChips({
  hiddenIds = [],
  onPress,
  onToggle,
  playId = 0,
  sources,
}: {
  hiddenIds?: string[];
  onPress?: () => void;
  onToggle?: (sourceId: string) => void;
  /** Bump to replay the cascade (remounts the chips). */
  playId?: number;
  sources: AccountSourceItem[];
}) {
  if (sources.length === 0) return null;
  return (
    <View style={styles.chips}>
      {sources.map((item, index) => {
        const hidden = hiddenIds.includes(item.id);
        return (
          <Animated.View
            key={`${playId}-${item.id}`}
            entering={FadeInRight.duration(CHIP_ENTER_MS)
              .delay(index * CHIP_STAGGER_MS)
              .easing(Easing.out(Easing.cubic))
              .withInitialValues({ opacity: 0, translateX: CHIP_SLIDE_X })}
          >
            <HighlightPressable
              accessibilityLabel={hidden ? `Show ${item.title}` : `Hide ${item.title}`}
              accessibilityRole="button"
              accessibilityState={{ selected: !hidden }}
              onPress={() => (onToggle ? onToggle(item.id) : onPress?.())}
              style={[styles.chip, hidden && styles.chipHidden]}
            >
              <AccountSourceIcon item={item} muted={hidden} />
            </HighlightPressable>
          </Animated.View>
        );
      })}
    </View>
  );
}

function AccountSourcesSection({
  items,
  onOpenFile,
  title,
}: {
  items: AccountSourceItem[];
  onOpenFile: (documentId: string) => void;
  title: string;
}) {
  if (items.length === 0) return null;
  return (
    <Reveal style={styles.section}>
      <Text style={styles.sectionTitle}>{title}</Text>
      {items.map((item) => {
        const row = (
          <View style={styles.row}>
            <AccountSourceIcon item={item} />
            <View style={styles.copy}>
              <Text numberOfLines={1} style={styles.rowTitle}>
                {item.title}
              </Text>
              <Text style={styles.rowMeta}>{item.subtitle}</Text>
            </View>
            {item.documentId ? <Ionicons color={colors.muted} name="chevron-forward" size={18} /> : null}
          </View>
        );
        if (!item.documentId) {
          return (
            <View key={item.id} style={styles.rowWrap}>
              {row}
            </View>
          );
        }
        return (
          <HighlightPressable
            key={item.id}
            onPress={() => onOpenFile(item.documentId!)}
            style={styles.rowWrap}
          >
            {row}
          </HighlightPressable>
        );
      })}
    </Reveal>
  );
}

/** Banks / Files / Manual inputs — each section reveals on its own when it scrolls into view. */
export function AccountSourcesSections({
  onOpenFile,
  sources,
}: {
  onOpenFile: (documentId: string) => void;
  sources: AccountSourceItem[];
}) {
  const banks = sources.filter((item) => item.kind === 'bank');
  const files = sources.filter((item) => item.kind === 'file');
  const manuals = sources.filter((item) => item.kind === 'manual');

  return (
    <View style={styles.list}>
      <AccountSourcesSection items={banks} onOpenFile={onOpenFile} title="Banks" />
      <AccountSourcesSection items={files} onOpenFile={onOpenFile} title="Files" />
      <AccountSourcesSection items={manuals} onOpenFile={onOpenFile} title="Manual inputs" />
      {sources.length === 0 ? (
        <Text style={styles.empty}>Nothing here yet — add a file to get started.</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { borderRadius: radii.control, height: 40, overflow: 'hidden', width: 40 },
  chipHidden: { opacity: 0.35 },
  list: { gap: 18 },
  section: { gap: 8 },
  sectionTitle: {
    color: colors.lavender,
    fontFamily: fonts.semibold,
    fontSize: 12,
    letterSpacing: 0.4,
    textTransform: 'uppercase',
  },
  rowWrap: {
    backgroundColor: colors.card,
    borderColor: colors.hairline,
    borderRadius: 16,
    borderWidth: 1,
    padding: 12,
  },
  row: { alignItems: 'center', flexDirection: 'row', gap: 12 },
  copy: { flex: 1, gap: 2 },
  rowTitle: { color: colors.pearl, fontFamily: fonts.medium, fontSize: 14 },
  rowMeta: { color: colors.muted, fontFamily: fonts.body, fontSize: 12 },
  empty: { color: colors.muted, fontFamily: fonts.body, fontSize: 14, lineHeight: 20 },
});
