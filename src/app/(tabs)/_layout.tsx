import { Ionicons } from '@expo/vector-icons';
import { type Href, router, Slot, usePathname } from 'expo-router';
import { useEffect } from 'react';
import { Platform, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppMark } from '../../components/ui';
import { useLedger } from '../../data/LedgerContext';
import { useAddFiles } from '../../hooks/useAddFiles';
import { fonts } from '../../theme/fonts';
import { colors } from '../../theme/tokens';

const tabs = [
  { path: '/', label: 'Snapshot', icon: 'sunny-outline' as const, active: 'sunny' as const },
  { path: '/trends', label: 'Trends', icon: 'bar-chart-outline' as const, active: 'bar-chart' as const },
  { path: '/plan', label: 'Plan', icon: 'disc-outline' as const, active: 'disc' as const },
  { path: '/files', label: 'Accounts', icon: 'folder-outline' as const, active: 'folder' as const },
] as const;

function isActive(pathname: string, path: string): boolean {
  if (path === '/') return pathname === '/' || pathname === '/index';
  return pathname === path || pathname.startsWith(`${path}/`);
}

export default function TabLayout() {
  const { width } = useWindowDimensions();
  const wide = width >= 720;
  const insets = useSafeAreaInsets();
  const pathname = usePathname();
  const { ready } = useLedger();
  const { takePayloads } = useAddFiles();

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    const onDragOver = (event: DragEvent) => {
      event.preventDefault();
    };
    const onDrop = (event: DragEvent) => {
      event.preventDefault();
      const files = event.dataTransfer?.files;
      if (!files?.length) return;
      void (async () => {
        const payloads = [];
        for (const file of Array.from(files)) {
          if (file.type.startsWith('image/')) {
            payloads.push({ filename: file.name, mimeType: file.type, imageBase64: await blobToBase64(file) });
          } else if (file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')) {
            payloads.push({ filename: file.name, mimeType: file.type, bytes: new Uint8Array(await file.arrayBuffer()) });
          } else {
            payloads.push({ filename: file.name, mimeType: file.type, text: await file.text() });
          }
        }
        await takePayloads(payloads);
      })();
    };
    document.addEventListener('dragover', onDragOver);
    document.addEventListener('drop', onDrop);
    return () => {
      document.removeEventListener('dragover', onDragOver);
      document.removeEventListener('drop', onDrop);
    };
  }, [takePayloads]);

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

async function blobToBase64(file: Blob): Promise<string> {
  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let index = 0; index < bytes.length; index += 1) binary += String.fromCharCode(bytes[index]!);
  return btoa(binary);
}

function Rail({ pathname, top }: { pathname: string; top: number }) {
  return (
    <View style={[styles.rail, { paddingTop: top + 20 }]}>
      <View style={styles.brand}>
        <AppMark />
        <Text style={styles.brandText}>Money Mate</Text>
      </View>
      {tabs.map((tab) => {
        const selected = isActive(pathname, tab.path);
        return (
          <Pressable key={tab.path} onPress={() => router.push(tab.path as Href)} style={[styles.railItem, selected && styles.railItemOn]}>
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
        const selected = isActive(pathname, tab.path);
        return (
          <Pressable key={tab.path} onPress={() => router.push(tab.path as Href)} style={styles.barItem}>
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
  stage: { flex: 1 },
  column: { flex: 1, width: '100%' },
  columnWide: { alignSelf: 'center', maxWidth: 480, width: '100%' },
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
