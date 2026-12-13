import { Ionicons } from '@expo/vector-icons';
import { router, Slot, usePathname } from 'expo-router';
import { useEffect, useRef } from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppMark } from '../../components/ui';
import { useLedger } from '../../data/LedgerContext';
import { fonts } from '../../theme/fonts';
import { colors } from '../../theme/tokens';

const tabs = [
  { href: '/', label: 'Snapshot', icon: 'time-outline' as const, active: 'time' as const },
  { href: '/drop-in', label: 'Drop in', icon: 'download-outline' as const, active: 'download' as const },
  { href: '/plan', label: 'Plan', icon: 'trending-up-outline' as const, active: 'trending-up' as const },
];

function isActive(pathname: string, href: string): boolean {
  if (href === '/') return pathname === '/' || pathname === '/index';
  return pathname === href || pathname.startsWith(`${href}/`);
}

export default function TabLayout() {
  const { width } = useWindowDimensions();
  const wide = width >= 720;
  const insets = useSafeAreaInsets();
  const pathname = usePathname();
  const { ready, ledger } = useLedger();
  const redirected = useRef(false);

  useEffect(() => {
    if (!ready || redirected.current) return;
    if (ledger.documents.length === 0 && (pathname === '/' || pathname === '/index')) {
      redirected.current = true;
      router.replace('/drop-in');
    }
  }, [ledger.documents.length, pathname, ready]);

  if (!ready) return <View style={styles.loading} />;

  return (
    <View style={[styles.root, wide && styles.wide]}>
      {wide ? <Rail pathname={pathname} top={insets.top} /> : null}
      <View style={[styles.stage, { paddingTop: wide ? insets.top : 0 }]}>
        <View style={[styles.column, wide && styles.columnWide]}>
          <Slot />
        </View>
      </View>
      {wide ? null : <PhoneBar bottom={insets.bottom} pathname={pathname} />}
    </View>
  );
}

function Rail({ pathname, top }: { pathname: string; top: number }) {
  return (
    <View style={[styles.rail, { paddingTop: top + 20 }]}>
      <View style={styles.brand}>
        <AppMark />
        <Text style={styles.brandText}>Money Mate</Text>
      </View>
      {tabs.map((tab) => {
        const selected = isActive(pathname, tab.href);
        return (
          <Pressable key={tab.href} onPress={() => router.push(tab.href)} style={[styles.railItem, selected && styles.railItemOn]}>
            <Ionicons color={selected ? colors.violet : colors.muted} name={selected ? tab.active : tab.icon} size={20} />
            <Text style={[styles.railLabel, selected && styles.railLabelOn]}>{tab.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function PhoneBar({ pathname, bottom }: { pathname: string; bottom: number }) {
  return (
    <View style={[styles.bar, { paddingBottom: Math.max(bottom, 10) }]}>
      {tabs.map((tab) => {
        const selected = isActive(pathname, tab.href);
        return (
          <Pressable key={tab.href} onPress={() => router.push(tab.href)} style={styles.barItem}>
            <Ionicons color={selected ? colors.violet : colors.muted} name={selected ? tab.active : tab.icon} size={22} />
            <Text style={[styles.barLabel, selected && styles.barLabelOn]}>{tab.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  loading: { backgroundColor: colors.canvas, flex: 1 },
  root: { backgroundColor: colors.canvas, flex: 1 },
  wide: { flexDirection: 'row' },
  stage: { alignItems: 'center', flex: 1 },
  column: { flex: 1, width: '100%' },
  columnWide: { maxWidth: 480 },
  rail: {
    borderRightColor: colors.hairline,
    borderRightWidth: 1,
    gap: 6,
    paddingHorizontal: 16,
    width: 220,
  },
  brand: { alignItems: 'center', flexDirection: 'row', gap: 10, marginBottom: 18, paddingHorizontal: 8 },
  brandText: { color: colors.pearl, fontFamily: fonts.display, fontSize: 18 },
  railItem: { alignItems: 'center', borderRadius: 14, flexDirection: 'row', gap: 10, paddingHorizontal: 12, paddingVertical: 12 },
  railItemOn: { backgroundColor: colors.inset },
  railLabel: { color: colors.muted, fontFamily: fonts.medium, fontSize: 15 },
  railLabelOn: { color: colors.pearl },
  bar: {
    backgroundColor: '#120F1C',
    borderTopColor: colors.hairline,
    borderTopWidth: 1,
    flexDirection: 'row',
    paddingTop: 8,
  },
  barItem: { alignItems: 'center', flex: 1, gap: 4 },
  barLabel: { color: colors.muted, fontFamily: fonts.medium, fontSize: 11 },
  barLabelOn: { color: colors.violet },
});
