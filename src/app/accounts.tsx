import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AccountsSection } from '../components/AccountsSection';
import { RevealScrollView, StaggerEnter } from '../components/StaggerEnter';
import { useLedger } from '../data/LedgerContext';
import { fonts } from '../theme/fonts';
import { colors } from '../theme/tokens';

/** Full accounts & sources configuration — linked from Snapshot “See all”. */
export default function AccountsScreen() {
  const insets = useSafeAreaInsets();
  const { ledger, deleteAll } = useLedger();
  const [clearing, setClearing] = useState(false);

  async function handleClearAll() {
    setClearing(true);
    try {
      await deleteAll();
      router.replace('/');
    } finally {
      setClearing(false);
    }
  }

  return (
    <RevealScrollView
      contentContainerStyle={[
        styles.content,
        { paddingTop: insets.top + 8, paddingBottom: insets.bottom + 32 },
      ]}
      style={styles.root}
    >
      <Pressable onPress={() => router.back()} style={styles.back}>
        <Ionicons color={colors.lavender} name="chevron-back" size={22} />
        <Text style={styles.backText}>Snapshot</Text>
      </Pressable>
      <StaggerEnter>
        <AccountsSection />
      </StaggerEnter>
      {ledger.documents.length > 0 ? (
        <Pressable
          accessibilityRole="button"
          disabled={clearing}
          onPress={() => void handleClearAll()}
          style={[styles.clearBtn, clearing && styles.clearBtnDisabled]}
        >
          <Ionicons color={colors.coral} name="trash-outline" size={16} />
          <Text style={styles.clearBtnText}>{clearing ? 'Clearing…' : 'Clear all data'}</Text>
        </Pressable>
      ) : null}
    </RevealScrollView>
  );
}

const styles = StyleSheet.create({
  root: { backgroundColor: colors.canvas, flex: 1 },
  content: { gap: 14, paddingHorizontal: 20 },
  back: { alignItems: 'center', alignSelf: 'flex-start', flexDirection: 'row', gap: 2, marginBottom: 4 },
  backText: { color: colors.lavender, fontFamily: fonts.medium, fontSize: 16 },
  clearBtn: {
    alignItems: 'center',
    borderColor: colors.hairline,
    borderRadius: 16,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 8,
    justifyContent: 'center',
    marginTop: 8,
    paddingVertical: 14,
  },
  clearBtnDisabled: { opacity: 0.5 },
  clearBtnText: { color: colors.coral, fontFamily: fonts.semibold, fontSize: 15 },
});
