import { useMemo, useState } from 'react';
import { router } from 'expo-router';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ProjectionCard } from '../../components/ProjectionCard';
import { TweakList } from '../../components/TweakList';
import { PrimaryButton } from '../../components/ui';
import { useLedger } from '../../data/LedgerContext';
import { projectCashflow, type Horizon } from '../../domain/engine/projection';
import { fonts } from '../../theme/fonts';
import { colors } from '../../theme/tokens';

export default function PlanScreen() {
  const insets = useSafeAreaInsets();
  const { ledger, asOfISO, setTweakActive } = useLedger();
  const [horizon, setHorizon] = useState<Horizon>(6);
  const projection = useMemo(() => projectCashflow(ledger, horizon, asOfISO), [asOfISO, horizon, ledger]);

  return (
    <ScrollView contentContainerStyle={[styles.content, { paddingTop: insets.top + 12, paddingBottom: 28 }]}>
      <Text style={styles.title}>Your next {horizon} months</Text>
      <Text style={styles.subtitle}>Small shifts that build real breathing room.</Text>
      {ledger.documents.length === 0 ? (
        <View style={styles.empty}>
          <Text style={styles.emptyTitle}>The plan starts with a statement</Text>
          <Text style={styles.emptyBody}>Drop in what you have, and I'll show the next few months from your own numbers.</Text>
          <PrimaryButton label="Drop in a file" onPress={() => router.push('/drop-in')} />
        </View>
      ) : (
        <>
          <ProjectionCard horizon={horizon} onHorizon={setHorizon} projection={projection} />
          <TweakList onToggle={setTweakActive} tweaks={ledger.tweaks} />
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { gap: 14, paddingHorizontal: 16 },
  title: { color: colors.pearl, fontFamily: fonts.hero, fontSize: 32, letterSpacing: -1 },
  subtitle: { color: colors.muted, fontFamily: fonts.body, fontSize: 15, marginTop: -6 },
  empty: { backgroundColor: colors.card, borderColor: colors.hairline, borderRadius: 22, borderWidth: 1, gap: 12, padding: 18 },
  emptyTitle: { color: colors.pearl, fontFamily: fonts.display, fontSize: 22 },
  emptyBody: { color: colors.muted, fontFamily: fonts.body, fontSize: 15, lineHeight: 22 },
});
