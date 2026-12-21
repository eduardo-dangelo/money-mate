import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useAddFiles } from '../hooks/useAddFiles';
import { fonts } from '../theme/fonts';
import { colors } from '../theme/tokens';
import { AddSheet } from './AddSheet';
import { StaggerEnter } from './StaggerEnter';
import { AppMark, Card, PrimaryButton } from './ui';

export function UploadEmpty() {
  const { busy, chooseFiles } = useAddFiles();
  const [samples, setSamples] = useState(false);

  return (
    <View style={styles.wrap}>
      <StaggerEnter>
        <View key="hero" style={styles.hero}>
          <View style={styles.brand}>
            <AppMark size={28} />
            <Text style={styles.brandText}>Money Mate</Text>
          </View>
          <Text style={styles.title}>Hi Sam</Text>
        </View>

        <Card key="connect" style={[styles.optionCard, styles.disabled]}>
          <View style={styles.cardHead}>
            <View style={styles.titleRow}>
              <Ionicons color={colors.lavender} name="business-outline" size={18} />
              <Text style={styles.cardTitle}>Connect your bank</Text>
            </View>
            <View style={styles.badge}>
              <Text style={styles.badgeText}>Coming soon</Text>
            </View>
          </View>
          <Text style={styles.cardBody}>Link your accounts once and we’ll keep everything up to date automatically.</Text>
          <PrimaryButton disabled label="Connect a bank" onPress={() => undefined} />
        </Card>

        <View key="or" style={styles.orRow}>
          <View style={styles.orLine} />
          <Text style={styles.orText}>or add statements yourself</Text>
          <View style={styles.orLine} />
        </View>

        <Card key="upload" style={styles.optionCard}>
          <View style={styles.cardHead}>
            <View style={styles.titleRow}>
              <Ionicons color={colors.lavender} name="cloud-upload-outline" size={18} />
              <Text style={styles.cardTitle}>{busy ? 'Reading that now…' : 'Upload a statement'}</Text>
            </View>
          </View>
          <Text style={styles.cardBody}>CSV or PDF from your banking app, up to 12 months.</Text>
          <Pressable
            accessibilityRole="button"
            disabled={busy}
            onPress={() => void chooseFiles()}
            style={[styles.secondaryBtn, busy && styles.disabled]}
          >
            <Ionicons color={colors.lavender} name="document-text-outline" size={18} />
            <Text style={styles.secondaryBtnText}>Choose files</Text>
          </Pressable>
          {Platform.OS === 'web' ? <Text style={styles.dropHint}>or drop files anywhere on this page</Text> : null}
        </Card>

        <View key="trust" style={styles.trust}>
          <Ionicons color={colors.mint} name="shield-checkmark" size={18} />
          <Text style={styles.trustText}>
            <Text style={styles.trustStrong}>Private by default. </Text>
            Your files stay encrypted, are never shared with banks or credit agencies, and delete in one tap.
          </Text>
        </View>

        <Pressable key="samples" accessibilityRole="button" onPress={() => setSamples(true)} style={styles.sampleBtn}>
          <Ionicons color={colors.lavender} name="sparkles-outline" size={18} />
          <Text style={styles.sampleBtnText}>Just exploring? Try sample UK data</Text>
        </Pressable>
      </StaggerEnter>

      <AddSheet onClose={() => setSamples(false)} samplesOnly visible={samples} />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 16 },
  hero: { gap: 10, marginBottom: 6 },
  brand: { alignItems: 'center', flexDirection: 'row', gap: 8, marginBottom: 14 },
  brandText: { color: colors.pearl, fontFamily: fonts.display, fontSize: 16 },
  title: { color: colors.pearl, fontFamily: fonts.hero, fontSize: 34, letterSpacing: -1.2, lineHeight: 40 },
  optionCard: { gap: 12 },
  disabled: { opacity: 0.55 },
  cardHead: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' },
  titleRow: { alignItems: 'center', flex: 1, flexDirection: 'row', gap: 8, paddingRight: 8 },
  cardTitle: { color: colors.pearl, flexShrink: 1, fontFamily: fonts.display, fontSize: 18 },
  cardBody: { color: colors.muted, fontFamily: fonts.body, fontSize: 14, lineHeight: 20 },
  badge: { backgroundColor: 'rgba(139,109,248,0.18)', borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2 },
  badgeText: { color: colors.lavender, fontFamily: fonts.medium, fontSize: 11 },
  orRow: { alignItems: 'center', flexDirection: 'row', gap: 10 },
  orLine: { backgroundColor: colors.hairline, flex: 1, height: 1 },
  orText: { color: colors.muted, fontFamily: fonts.medium, fontSize: 12 },
  secondaryBtn: {
    alignItems: 'center',
    borderColor: colors.violet,
    borderRadius: 999,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 8,
    justifyContent: 'center',
    paddingVertical: 13,
  },
  secondaryBtnText: { color: colors.lavender, fontFamily: fonts.semibold, fontSize: 15 },
  dropHint: { color: colors.muted, fontFamily: fonts.body, fontSize: 12, marginTop: -4, textAlign: 'center' },
  trust: {
    alignItems: 'flex-start',
    backgroundColor: colors.mintTint,
    borderRadius: 16,
    flexDirection: 'row',
    gap: 10,
    marginTop: 8,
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
