import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { Tweak } from '../domain/types';
import { formatGBP } from '../domain/money';
import { fonts } from '../theme/fonts';
import { colors } from '../theme/tokens';
import { Card, Sheet, Toggle } from './ui';

export function TweakList({ tweaks, onToggle }: { tweaks: Tweak[]; onToggle: (id: string, active: boolean) => void }) {
  const [open, setOpen] = useState<Tweak | null>(null);
  const active = tweaks.filter((tweak) => tweak.isActive).length;
  return (
    <View style={styles.wrap}>
      <View style={styles.header}>
        <Text style={styles.title}>Tweaks for you</Text>
        <Text style={styles.count}>{active} of {tweaks.length} active</Text>
      </View>
      {tweaks.length === 0 ? (
        <Card>
          <Text style={styles.empty}>Nothing to tweak yet. Drop in a few months and I'll look for easy wins.</Text>
        </Card>
      ) : (
        tweaks.map((tweak) => {
          const tone = tweak.category === 'broadband' ? colors.amber : colors.mint;
          const tint = tweak.category === 'broadband' ? colors.amberTint : colors.mintTint;
          return (
            <Card key={tweak.id} style={styles.card}>
              <View style={styles.top}>
                <View style={{ flex: 1, gap: 8 }}>
                  <View style={[styles.saving, { backgroundColor: tint }]}>
                    <Text style={[styles.savingText, { color: tone }]}>Saves {formatGBP(tweak.monthlySaving)}/mo</Text>
                  </View>
                  <Text style={styles.tweakTitle}>{tweak.title}</Text>
                  <Text style={styles.description}>{tweak.description}</Text>
                  <Pressable accessibilityRole="button" onPress={() => setOpen(tweak)}>
                    <Text style={styles.details}>Details ›</Text>
                  </Pressable>
                </View>
                <Toggle onValueChange={(next) => onToggle(tweak.id, next)} value={tweak.isActive} />
              </View>
            </Card>
          );
        })
      )}
      <Sheet onClose={() => setOpen(null)} visible={open !== null}>
        {open ? (
          <View style={styles.sheet}>
            <Text style={styles.sheetKicker}>How this was worked out</Text>
            <Text style={styles.sheetTitle}>{open.title}</Text>
            <Text style={styles.sheetBody}>{open.details}</Text>
            <Text style={styles.sheetStep}>Next step</Text>
            <Text style={styles.sheetBody}>{open.nextStep}</Text>
            <Pressable onPress={() => setOpen(null)} style={styles.close}>
              <Text style={styles.closeText}>Got it</Text>
            </Pressable>
          </View>
        ) : null}
      </Sheet>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 10 },
  header: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 4 },
  title: { color: colors.pearl, fontFamily: fonts.display, fontSize: 20 },
  count: { color: colors.mint, fontFamily: fonts.semibold, fontSize: 14 },
  empty: { color: colors.muted, fontFamily: fonts.body, fontSize: 14, lineHeight: 20 },
  card: { gap: 8 },
  top: { alignItems: 'flex-start', flexDirection: 'row', gap: 12 },
  saving: { alignSelf: 'flex-start', borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  savingText: { fontFamily: fonts.semibold, fontSize: 12, fontVariant: ['tabular-nums'] },
  tweakTitle: { color: colors.pearl, fontFamily: fonts.semibold, fontSize: 16 },
  description: { color: colors.muted, fontFamily: fonts.body, fontSize: 14, lineHeight: 20 },
  details: { color: colors.lavender, fontFamily: fonts.semibold, fontSize: 14 },
  sheet: { gap: 8 },
  sheetKicker: { color: colors.muted, fontFamily: fonts.medium, fontSize: 13 },
  sheetTitle: { color: colors.pearl, fontFamily: fonts.display, fontSize: 22 },
  sheetBody: { color: colors.pearl, fontFamily: fonts.body, fontSize: 15, lineHeight: 22 },
  sheetStep: { color: colors.lavender, fontFamily: fonts.semibold, fontSize: 13, marginTop: 8 },
  close: { alignItems: 'center', marginTop: 8, paddingVertical: 12 },
  closeText: { color: colors.lavender, fontFamily: fonts.semibold, fontSize: 16 },
});
