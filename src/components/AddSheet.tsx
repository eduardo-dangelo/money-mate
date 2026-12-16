import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useLedger, type SamplePreset } from '../data/LedgerContext';
import { useAddFiles } from '../hooks/useAddFiles';
import { fonts } from '../theme/fonts';
import { colors } from '../theme/tokens';
import { Sheet } from './ui';

type Props = {
  visible: boolean;
  onClose: () => void;
  samplesOnly?: boolean;
};

export function AddSheet({ visible, onClose, samplesOnly = false }: Props) {
  const { loadPreset } = useLedger();
  const { busy, chooseFiles, snapPhoto } = useAddFiles();
  const [samples, setSamples] = useState(samplesOnly);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (visible) setSamples(samplesOnly);
  }, [samplesOnly, visible]);

  async function pickFiles() {
    await chooseFiles();
    onClose();
  }

  async function pickPhoto() {
    await snapPhoto();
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
          <Row description="Paper statements or letters." icon="camera-outline" label="Snap a photo" onPress={() => void pickPhoto()} />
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
          <Text style={styles.sampleLinkText}>Try with sample UK data</Text>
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
        <Text style={styles.title}>Try sample UK data</Text>
        <Text style={styles.body}>
          {loading ? 'Building Sam’s six months…' : 'Three datasets — each with surplus months and short ones. This replaces what’s here.'}
        </Text>
        <Pressable disabled={loading} onPress={() => void pickSample('one_bank')} style={styles.sampleChoice}>
          <Text style={styles.sampleChoiceTitle}>One bank</Text>
          <Text style={styles.sampleChoiceBody}>Monzo only — six CSV statements. FU runway under a month.</Text>
        </Pressable>
        <Pressable disabled={loading} onPress={() => void pickSample('several_banks')} style={styles.sampleChoice}>
          <Text style={styles.sampleChoiceTitle}>Several banks</Text>
          <Text style={styles.sampleChoiceBody}>Monzo, Revolut and NatWest with transfers between them.</Text>
        </Pressable>
        <Pressable disabled={loading} onPress={() => void pickSample('full')} style={styles.sampleChoice}>
          <Text style={styles.sampleChoiceTitle}>Banks plus cards & mortgage</Text>
          <Text style={styles.sampleChoiceBody}>All three banks, Barclaycard, Amex, Black Horse and a NatWest mortgage.</Text>
        </Pressable>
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
    <Pressable disabled={disabled} onPress={onPress} style={[styles.row, disabled && styles.rowDisabled]}>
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
    </Pressable>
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
  sampleChoiceTitle: { color: colors.pearl, fontFamily: fonts.semibold, fontSize: 16 },
  sampleChoiceBody: { color: colors.muted, fontFamily: fonts.body, fontSize: 14 },
});
