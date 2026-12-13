import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { ComingUpItem } from '../domain/engine/snapshot';
import { formatGBP } from '../domain/money';
import { isEnergy } from '../domain/merchants';
import { fonts } from '../theme/fonts';
import { colors } from '../theme/tokens';
import { Card, IconBubble, Sheet } from './ui';

const icons = {
  car: 'car-outline',
  card: 'card-outline',
  energy: 'flash-outline',
  bnpl: 'bag-outline',
  loan: 'cash-outline',
} as const;

export function ComingUpCard({ items }: { items: ComingUpItem[] }) {
  const [open, setOpen] = useState(false);
  const preview = items.slice(0, 3);
  return (
    <View style={styles.wrap}>
      <View style={styles.header}>
        <Text style={styles.title}>Coming up</Text>
        {items.length > 0 ? (
          <Pressable accessibilityRole="button" onPress={() => setOpen(true)}>
            <Text style={styles.link}>See all</Text>
          </Pressable>
        ) : null}
      </View>
      <Card style={styles.list}>
        {preview.length === 0 ? <Text style={styles.empty}>Nothing due from here to payday.</Text> : preview.map((item) => <ComingRow item={item} key={item.id} />)}
      </Card>
      <Sheet onClose={() => setOpen(false)} visible={open}>
        <Text style={styles.sheetTitle}>Coming up</Text>
        {items.map((item) => (
          <ComingRow item={item} key={item.id} />
        ))}
      </Sheet>
    </View>
  );
}

function ComingRow({ item }: { item: ComingUpItem }) {
  const jump = item.priceDeltaMonthly && item.priceDeltaMonthly > 0 ? item.priceDeltaMonthly : null;
  return (
    <View style={styles.row}>
      <IconBubble name={icons[item.icon]} />
      <View style={styles.copy}>
        <Text style={styles.provider}>{item.provider}</Text>
        <View style={styles.detailRow}>
          <Text style={styles.detail}>{item.detail}</Text>
          {jump ? <Text style={styles.jump}>+{formatGBP(jump)} {isEnergy(item.provider) ? 'winter jump' : 'jump'}</Text> : null}
        </View>
      </View>
      <Text style={styles.amount}>{formatGBP(item.amount)}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 10 },
  header: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 4 },
  title: { color: colors.pearl, fontFamily: fonts.display, fontSize: 20 },
  link: { color: colors.mint, fontFamily: fonts.semibold, fontSize: 14 },
  list: { gap: 14 },
  empty: { color: colors.muted, fontFamily: fonts.body, fontSize: 14 },
  row: { alignItems: 'center', flexDirection: 'row', gap: 12 },
  copy: { flex: 1, gap: 2 },
  provider: { color: colors.pearl, fontFamily: fonts.semibold, fontSize: 15 },
  detailRow: { alignItems: 'center', flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  detail: { color: colors.muted, fontFamily: fonts.body, fontSize: 13 },
  jump: { color: colors.amber, fontFamily: fonts.semibold, fontSize: 12 },
  amount: { color: colors.pearl, fontFamily: fonts.semibold, fontSize: 16, fontVariant: ['tabular-nums'] },
  sheetTitle: { color: colors.pearl, fontFamily: fonts.display, fontSize: 22, marginBottom: 8 },
});
