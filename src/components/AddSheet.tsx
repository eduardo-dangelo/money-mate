import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useLedger, type SamplePreset } from '../data/LedgerContext';
import { OPEN_BANKING_SAMPLES } from '../data/openBankingSamples';
import { useAddFiles } from '../hooks/useAddFiles';
import { fonts } from '../theme/fonts';
import { colors } from '../theme/tokens';
import { HighlightPressable, Sheet } from './ui';

type Props = {
  visible: boolean;
  onClose: () => void;
  samplesOnly?: boolean;
};

export function AddSheet({ visible, onClose, samplesOnly = false }: Props) {
  const { loadPreset, loadOpenBankingSample, loadOpenBankingGroup } = useLedger();
  const { busy, chooseFiles } = useAddFiles();
  const [samples, setSamples] = useState(samplesOnly);
  const [loading, setLoading] = useState(false);
  const [sheetVisible, setSheetVisible] = useState(visible);
  const [sheetSamplesOnly, setSheetSamplesOnly] = useState(samplesOnly);

  if (visible !== sheetVisible || samplesOnly !== sheetSamplesOnly) {
    setSheetVisible(visible);
    setSheetSamplesOnly(samplesOnly);
    if (visible) setSamples(samplesOnly);
  }

  async function pickFiles() {
    await chooseFiles();
    onClose();
  }

  async function pickSample(preset: SamplePreset) {
    setLoading(true);
    try {
      await loadPreset(preset);
      setSamples(false);
      onClose();
    } finally {
      setLoading(false);
    }
  }

  async function pickOpenBankingSample(sampleId: string) {
    setLoading(true);
    try {
      await loadOpenBankingSample(sampleId);
      setSamples(false);
      onClose();
    } finally {
      setLoading(false);
    }
  }

  async function pickOpenBankingGroup() {
    setLoading(true);
    try {
      await loadOpenBankingGroup();
      setSamples(false);
      onClose();
    } finally {
      setLoading(false);
    }
  }

  const showMain = visible && !samples && !samplesOnly;
  const showSamples = visible && (samples || samplesOnly);

  return (
    <>
      <Sheet
        onClose={onClose}
        visible={showMain}
      >
        <View style={styles.handle} />
        <Text style={styles.title}>Add to Money Mate</Text>
        <Text style={styles.body}>Statements, bills or agreements — messy is fine.</Text>
        <View style={styles.list}>
          <Row
            description={busy ? 'Reading that now…' : 'PDF or CSV from your banking app.'}
            icon="document-text-outline"
            label="Upload files"
            onPress={() => void pickFiles()}
          />
          <Row
            badge="Coming soon"
            description="Automatic updates from your accounts."
            disabled
            icon="business-outline"
            label="Connect a bank"
            onPress={() => undefined}
          />
        </View>
        <Pressable onPress={() => setSamples(true)} style={styles.sampleLink}>
          <Text style={styles.sampleLinkText}>Try UK sample data</Text>
        </Pressable>
        <Pressable onPress={onClose} style={styles.cancel}>
          <Text style={styles.cancelText}>Cancel</Text>
        </Pressable>
      </Sheet>

      <Sheet
        onClose={() => {
          if (samplesOnly) onClose();
          else setSamples(false);
        }}
        visible={showSamples}
      >
        <Text style={styles.title}>UK sample data</Text>
        <Text style={styles.body}>
          {loading ? 'Loading sample…' : 'Pick a dataset to load. Bank connections in a group stay separate.'}
        </Text>
        <View style={styles.sampleGroup}>
          <HighlightPressable disabled={loading} onPress={() => void pickOpenBankingGroup()}>
            <Text style={styles.sampleGroupTitle}>John Doe sample data</Text>
            <Text style={styles.sampleChoiceBody}>Load every bank in this group together. Each stays its own account.</Text>
          </HighlightPressable>
          {OPEN_BANKING_SAMPLES.map((sample) => (
            <View key={sample.id} style={styles.sampleSubChoice}>
              <HighlightPressable
                disabled={loading || !sample.file}
                onPress={() => void pickOpenBankingSample(sample.id)}
                style={!sample.file ? styles.sampleDisabled : undefined}
              >
                <Text style={styles.sampleChoiceTitle}>{sample.title}</Text>
                <Text style={styles.sampleChoiceBody}>{sample.body}</Text>
              </HighlightPressable>
              {__DEV__ && sample.file ? (
                <Pressable
                  onPress={() => {
                    onClose();
                    router.push({ pathname: '/debug/open-banking-sample', params: { id: sample.id } });
                  }}
                >
                  <Text style={styles.sampleViewJson}>View JSON</Text>
                </Pressable>
              ) : null}
            </View>
          ))}
        </View>
        <HighlightPressable
          disabled={loading}
          onPress={() => void pickSample('one_bank')}
          style={styles.sampleChoice}
        >
          <Text style={styles.sampleChoiceTitle}>One bank</Text>
          <Text style={styles.sampleChoiceBody}>Monzo only — six CSV statements. FU runway under a month.</Text>
        </HighlightPressable>
        <HighlightPressable
          disabled={loading}
          onPress={() => void pickSample('several_banks')}
          style={styles.sampleChoice}
        >
          <Text style={styles.sampleChoiceTitle}>Several banks</Text>
          <Text style={styles.sampleChoiceBody}>Monzo, Revolut and NatWest with transfers between them.</Text>
        </HighlightPressable>
        <HighlightPressable
          disabled={loading}
          onPress={() => void pickSample('full')}
          style={styles.sampleChoice}
        >
          <Text style={styles.sampleChoiceTitle}>Banks plus cards & mortgage</Text>
          <Text style={styles.sampleChoiceBody}>All three banks, Barclaycard, Amex, Black Horse and a NatWest mortgage.</Text>
        </HighlightPressable>
      </Sheet>
    </>
  );
}

function Row({
  icon,
  label,
  description,
  onPress,
  disabled,
  badge,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  description: string;
  onPress: () => void;
  disabled?: boolean;
  badge?: string;
}) {
  return (
    <HighlightPressable
      disabled={disabled}
      onPress={onPress}
      style={[styles.row, disabled && styles.rowDisabled]}
    >
      <View style={styles.iconWrap}>
        <Ionicons color={colors.lavender} name={icon} size={20} />
      </View>
      <View style={styles.rowCopy}>
        <View style={styles.rowTitleRow}>
          <Text style={styles.rowTitle}>{label}</Text>
          {badge ? (
            <View style={styles.badge}>
              <Text style={styles.badgeText}>{badge}</Text>
            </View>
          ) : null}
        </View>
        <Text style={styles.rowBody}>{description}</Text>
      </View>
      {disabled ? null : <Ionicons color={colors.muted} name="chevron-forward" size={18} />}
    </HighlightPressable>
  );
}

const styles = StyleSheet.create({
  handle: { alignSelf: 'center', backgroundColor: colors.hairline, borderRadius: 99, height: 4, marginBottom: 12, width: 42 },
  title: { color: colors.pearl, fontFamily: fonts.display, fontSize: 24 },
  body: { color: colors.muted, fontFamily: fonts.body, fontSize: 15, lineHeight: 22, marginBottom: 14, marginTop: 4 },
  list: { backgroundColor: colors.inset, borderRadius: 18, overflow: 'hidden' },
  row: { alignItems: 'center', borderBottomColor: colors.hairline, borderBottomWidth: 1, flexDirection: 'row', gap: 12, paddingHorizontal: 14, paddingVertical: 14 },
  rowDisabled: { opacity: 0.55 },
  iconWrap: { alignItems: 'center', backgroundColor: colors.card, borderRadius: 12, height: 40, justifyContent: 'center', width: 40 },
  rowCopy: { flex: 1, gap: 2 },
  rowTitleRow: { alignItems: 'center', flexDirection: 'row', gap: 8 },
  rowTitle: { color: colors.pearl, fontFamily: fonts.semibold, fontSize: 16 },
  rowBody: { color: colors.muted, fontFamily: fonts.body, fontSize: 13 },
  badge: { backgroundColor: 'rgba(139,109,248,0.18)', borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2 },
  badgeText: { color: colors.lavender, fontFamily: fonts.medium, fontSize: 11 },
  sampleLink: { marginTop: 16, paddingVertical: 8 },
  sampleLinkText: { color: colors.lavender, fontFamily: fonts.semibold, fontSize: 14, textAlign: 'center' },
  cancel: { alignItems: 'center', backgroundColor: colors.inset, borderRadius: 999, marginTop: 8, paddingVertical: 14 },
  cancelText: { color: colors.pearl, fontFamily: fonts.semibold, fontSize: 16 },
  sampleChoice: { backgroundColor: colors.inset, borderRadius: 16, gap: 4, marginBottom: 10, padding: 14 },
  sampleGroup: { backgroundColor: colors.inset, borderRadius: 16, gap: 8, marginBottom: 10, padding: 14 },
  sampleGroupTitle: { color: colors.pearl, fontFamily: fonts.semibold, fontSize: 16 },
  sampleSubChoice: { backgroundColor: colors.card, borderRadius: 14, gap: 4, padding: 12 },
  sampleChoiceTitle: { color: colors.pearl, fontFamily: fonts.semibold, fontSize: 16 },
  sampleChoiceBody: { color: colors.muted, fontFamily: fonts.body, fontSize: 14 },
  sampleViewJson: { color: colors.lavender, fontFamily: fonts.semibold, fontSize: 13, marginTop: 8 },
  sampleDisabled: { opacity: 0.55 },
});
