import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useAddFiles } from '../hooks/useAddFiles';
import { fonts } from '../theme/fonts';
import { colors } from '../theme/tokens';
import { AddSheet } from './AddSheet';
import { AppMark, PrimaryButton } from './ui';

export function UploadEmpty({ title, subtitle }: { title: string; subtitle: string }) {
  const { busy, chooseFiles, snapPhoto } = useAddFiles();
  const [samples, setSamples] = useState(false);

  return (
    <View style={styles.wrap}>
      <View style={styles.brand}>
        <AppMark size={32} />
        <Text style={styles.brandText}>Money Mate</Text>
      </View>
      <Text style={styles.title}>{title}</Text>
      <Text style={styles.subtitle}>{subtitle}</Text>

      <View style={styles.drop}>
        <Text style={styles.dropTitle}>{busy ? 'Reading that now…' : 'Add files, snap a photo, or drop them here'}</Text>
        <PrimaryButton label="Choose files" onPress={() => void chooseFiles()} />
        <Pressable onPress={() => void snapPhoto()}>
          <Text style={styles.snap}>or snap a photo</Text>
        </Pressable>
        <Text style={styles.helper}>PDF, CSV, or photos — up to 12 months</Text>
      </View>

      <View style={styles.trust}>
        <Ionicons color={colors.mint} name="shield-checkmark" size={18} />
        <Text style={styles.trustText}>
          <Text style={styles.trustStrong}>Private by default. </Text>
          Your files stay encrypted, are never shared with banks or credit agencies, and delete in one tap.
        </Text>
      </View>

      <Pressable onPress={() => setSamples(true)} style={styles.sampleBtn}>
        <Ionicons color={colors.lavender} name="sparkles-outline" size={18} />
        <Text style={styles.sampleBtnText}>Try with sample UK data</Text>
      </Pressable>

      <AddSheet onClose={() => setSamples(false)} samplesOnly visible={samples} />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 14 },
  brand: { alignItems: 'center', flexDirection: 'row', gap: 10 },
  brandText: { color: colors.pearl, fontFamily: fonts.display, fontSize: 18 },
  title: { color: colors.pearl, fontFamily: fonts.hero, fontSize: 32, letterSpacing: -1 },
  subtitle: { color: colors.muted, fontFamily: fonts.body, fontSize: 15, lineHeight: 22, marginTop: -6 },
  drop: {
    alignItems: 'center',
    backgroundColor: colors.card,
    borderColor: colors.hairline,
    borderRadius: 22,
    borderStyle: 'dashed',
    borderWidth: 1,
    gap: 10,
    padding: 22,
  },
  dropTitle: { color: colors.pearl, fontFamily: fonts.semibold, fontSize: 16, textAlign: 'center' },
  snap: { color: colors.lavender, fontFamily: fonts.medium, fontSize: 14 },
  helper: { color: colors.muted, fontFamily: fonts.body, fontSize: 13 },
  trust: {
    alignItems: 'flex-start',
    backgroundColor: colors.mintTint,
    borderRadius: 16,
    flexDirection: 'row',
    gap: 10,
    padding: 14,
  },
  trustText: { color: colors.muted, flex: 1, fontFamily: fonts.body, fontSize: 13, lineHeight: 19 },
  trustStrong: { color: colors.mint, fontFamily: fonts.semibold },
  sampleBtn: {
    alignItems: 'center',
    borderColor: colors.hairline,
    borderRadius: 16,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 8,
    justifyContent: 'center',
    paddingVertical: 14,
  },
  sampleBtnText: { color: colors.lavender, fontFamily: fonts.semibold, fontSize: 15 },
});
