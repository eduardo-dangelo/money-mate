import { Slot } from 'expo-router';
import { useEffect } from 'react';
import { Platform, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLedger } from '../../data/LedgerContext';
import { useAddFiles } from '../../hooks/useAddFiles';
import { colors } from '../../theme/tokens';

/** Single continuous scroll app — no tab bar or rail. */
export default function AppLayout() {
  const { width } = useWindowDimensions();
  const wide = width >= 720;
  const insets = useSafeAreaInsets();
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
      <View style={[styles.stage, { paddingTop: wide ? insets.top : 0 }]}>
        <View style={[styles.column, wide && styles.columnWide]}>
          <Slot />
        </View>
      </View>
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

const styles = StyleSheet.create({
  loading: { backgroundColor: colors.canvas, flex: 1 },
  root: { backgroundColor: colors.canvas, flex: 1 },
  wide: { flexDirection: 'row' },
  stage: { flex: 1 },
  column: { flex: 1, width: '100%' },
  columnWide: { alignSelf: 'center', maxWidth: 480, width: '100%' },
});
