import { Ionicons } from '@expo/vector-icons';
import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';
import * as ImagePicker from 'expo-image-picker';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppMark, PrimaryButton, Sheet } from '../../components/ui';
import { useLedger } from '../../data/LedgerContext';
import type { AgreementType } from '../../domain/types';
import { parseUkDate } from '../../domain/dates';
import { parsePoundsToPence } from '../../domain/money';
import { ingestUpload, type UploadPayload } from '../../ingest/ingest';
import { fonts } from '../../theme/fonts';
import { colors } from '../../theme/tokens';

const agreementTypes: { id: AgreementType; label: string }[] = [
  { id: 'car_finance', label: 'Car finance' },
  { id: 'credit_card', label: 'Credit card' },
  { id: 'bnpl', label: 'BNPL' },
  { id: 'loan', label: 'Loan' },
  { id: 'utility', label: 'Utility' },
];

export default function DropInScreen() {
  const insets = useSafeAreaInsets();
  const { ledger, addDraft, removeDocument, loadPreset, setDisplayName, deleteAll, completeManual } = useLedger();
  const [busy, setBusy] = useState(false);
  const [help, setHelp] = useState(false);
  const [samples, setSamples] = useState(false);
  const [armed, setArmed] = useState(false);
  const [manualId, setManualId] = useState<string | null>(null);
  const [provider, setProvider] = useState('');
  const [kind, setKind] = useState<AgreementType>('loan');
  const [payment, setPayment] = useState('');
  const [balance, setBalance] = useState('');
  const [due, setDue] = useState('');
  const readyCount = ledger.documents.filter((document) => document.status === 'ready').length;

  const takeBrowserFilesRef = useRef<(files: globalThis.File[]) => Promise<void>>(async () => undefined);
  takeBrowserFilesRef.current = takeBrowserFiles;

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    const node = document.getElementById('mate-drop');
    if (!node) return;
    const allow = (event: Event) => event.preventDefault();
    const drop = (event: Event) => {
      event.preventDefault();
      const transfer = (event as DragEvent).dataTransfer;
      const files = Array.from(transfer?.files ?? []);
      if (files.length > 0) void takeBrowserFilesRef.current(files);
    };
    node.addEventListener('dragover', allow);
    node.addEventListener('drop', drop);
    return () => {
      node.removeEventListener('dragover', allow);
      node.removeEventListener('drop', drop);
    };
  }, []);

  async function takePayloads(payloads: UploadPayload[]) {
    setBusy(true);
    try {
      for (const payload of payloads) {
        const draft = await ingestUpload(payload);
        addDraft(draft);
        if (draft.needsManual) {
          setManualId(draft.document.id);
          setProvider('');
          setKind(guessType(payload.filename));
          setPayment('');
          setBalance('');
          setDue('');
        }
      }
    } catch {
      setBusy(false);
    } finally {
      setBusy(false);
    }
  }

  async function takeBrowserFiles(files: globalThis.File[]) {
    const payloads: UploadPayload[] = [];
    for (const file of files) {
      if (file.type.startsWith('image/')) {
        payloads.push({ filename: file.name, mimeType: file.type, imageBase64: await blobToBase64(file) });
      } else if (file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')) {
        payloads.push({ filename: file.name, mimeType: file.type, bytes: new Uint8Array(await file.arrayBuffer()) });
      } else {
        payloads.push({ filename: file.name, mimeType: file.type, text: await file.text() });
      }
    }
    await takePayloads(payloads);
  }

  async function chooseFiles() {
    const result = await DocumentPicker.getDocumentAsync({
      copyToCacheDirectory: true,
      multiple: true,
      type: ['application/pdf', 'text/csv', 'text/comma-separated-values', 'text/plain', 'image/*'],
    });
    if (result.canceled) return;
    const payloads: UploadPayload[] = [];
    for (const asset of result.assets) {
      payloads.push(await payloadFromAsset(asset));
    }
    await takePayloads(payloads);
  }

  async function snapPhoto() {
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) return;
    const result = await ImagePicker.launchCameraAsync({ base64: true, mediaTypes: ['images'], quality: 0.5 });
    if (result.canceled) return;
    const asset = result.assets[0];
    await takePayloads([
      {
        filename: asset.fileName ?? 'statement.jpg',
        mimeType: asset.mimeType ?? 'image/jpeg',
        imageBase64: asset.base64 ?? undefined,
      },
    ]);
  }

  function saveManual() {
    if (!manualId || !provider.trim()) return;
    const dueDate = parseUkDate(due);
    const monthlyPayment = parsePoundsToPence(payment) ?? 0;
    const balancePence = parsePoundsToPence(balance) ?? 0;
    if (!dueDate || (monthlyPayment <= 0 && balancePence <= 0)) return;
    completeManual({
      documentId: manualId,
      provider,
      type: kind,
      monthlyPayment: Math.abs(monthlyPayment),
      balance: Math.abs(balancePence),
      dueDate,
      apr: null,
    });
    setManualId(null);
  }

  return (
    <View style={styles.screen}>
      <ScrollView style={styles.scroller} contentContainerStyle={[styles.content, { paddingTop: insets.top + 8 }]}>
        <View style={styles.header}>
          <View style={styles.brand}>
            <AppMark size={32} />
            <Text style={styles.brandText}>Money Mate</Text>
          </View>
          <Pressable accessibilityLabel="Help" onPress={() => { setArmed(false); setHelp(true); }} style={styles.help}>
            <Ionicons color={colors.lavender} name="help-circle-outline" size={22} />
          </Pressable>
        </View>

        <Text style={styles.title}>Drop in what you have</Text>
        <Text style={styles.subtitle}>Bank statements, credit cards, or finance agreements. Messy is totally fine.</Text>

        <View nativeID="mate-drop" style={styles.drop}>
          <FilesArt />
          <Text style={styles.dropTitle}>{busy ? 'Reading that now…' : 'Add files, snap a photo, or drop them here'}</Text>
          <Pressable accessibilityRole="button" onPress={() => void chooseFiles()} style={styles.choose}>
            <Text style={styles.chooseText}>Choose files</Text>
          </Pressable>
          <Pressable onPress={() => void snapPhoto()}>
            <Text style={styles.snap}>or snap a photo</Text>
          </Pressable>
          <Text style={styles.helper}>PDF, CSV, or photos — up to 12 months</Text>
        </View>

        <Pressable onPress={() => setSamples(true)}>
          <Text style={styles.sample}>Try with sample UK data</Text>
        </Pressable>

        <View style={styles.listHeader}>
          <Text style={styles.kicker}>ADDED SO FAR</Text>
          <Text style={styles.kicker}>{ledger.documents.length} {ledger.documents.length === 1 ? 'file' : 'files'}</Text>
        </View>
        {ledger.documents.map((document) => (
          <View key={document.id} style={styles.file}>
            <Pressable
              disabled={document.status !== 'needs_input'}
              onPress={() => setManualId(document.id)}
              style={styles.fileBody}
            >
              <Ionicons color={colors.lavender} name="document-text-outline" size={22} />
              <View style={styles.fileCopy}>
                <Text numberOfLines={1} style={styles.filename}>{document.filename}</Text>
                <Text style={[styles.summary, document.status === 'needs_input' && styles.summaryWait]}>{document.summaryLabel}</Text>
              </View>
              {document.status === 'ready' ? <Ionicons color={colors.mint} name="checkmark-circle" size={22} /> : null}
            </Pressable>
            <Pressable accessibilityLabel={`Remove ${document.filename}`} hitSlop={8} onPress={() => removeDocument(document.id)}>
              <Ionicons color={colors.muted} name="close" size={18} />
            </Pressable>
          </View>
        ))}
        <Pressable onPress={() => void chooseFiles()} style={styles.addRow}>
          <Ionicons color={colors.muted} name="add" size={18} />
          <Text style={styles.addText}>Add car finance, energy, or BNPL?</Text>
        </Pressable>

        <View style={styles.trust}>
          <Ionicons color={colors.mint} name="shield-checkmark" size={18} />
          <Text style={styles.trustText}>
            <Text style={styles.trustStrong}>Private by default. </Text>
            Your files stay encrypted, are never shared with banks or credit agencies, and delete in one tap.
          </Text>
        </View>
      </ScrollView>

      <View style={[styles.footer, { paddingBottom: 12 }]}>
        <PrimaryButton disabled={readyCount === 0} label="See my snapshot →" onPress={() => router.push('/')} />
      </View>

      <Sheet onClose={() => setHelp(false)} visible={help}>
        <Text style={styles.sheetTitle}>A quiet word</Text>
        <Text style={styles.sheetBody}>
          Statements stay on this device, encrypted. Nothing is sent to a bank or a credit agency. If a file is too messy to read, you can type the few numbers that matter.
        </Text>
        <Text style={styles.fieldLabel}>What should I call you?</Text>
        <TextInput
          onChangeText={setDisplayName}
          placeholder="Sam"
          placeholderTextColor={colors.muted}
          style={styles.input}
          value={ledger.profile.displayName}
        />
        <Pressable
          onPress={() => {
            if (!armed) {
              setArmed(true);
              return;
            }
            void deleteAll();
            setArmed(false);
            setHelp(false);
          }}
          style={styles.delete}
        >
          <Text style={styles.deleteText}>{armed ? 'Tap again to delete' : 'Delete all data'}</Text>
        </Pressable>
      </Sheet>

      <Sheet onClose={() => setSamples(false)} visible={samples}>
        <Text style={styles.sheetTitle}>Try a sample month</Text>
        <Text style={styles.sheetBody}>Realistic UK numbers, so you can see both a calm month and a tight one. This replaces what's here.</Text>
        <Pressable onPress={() => { loadPreset('on-track'); setSamples(false); }} style={styles.sampleChoice}>
          <Text style={styles.sampleChoiceTitle}>On-track month</Text>
          <Text style={styles.sampleChoiceBody}>£312 left over, with a few easy tweaks.</Text>
        </Pressable>
        <Pressable onPress={() => { loadPreset('tight'); setSamples(false); }} style={styles.sampleChoice}>
          <Text style={styles.sampleChoiceTitle}>Tight month</Text>
          <Text style={styles.sampleChoiceBody}>£65 short, with a gentle way through it.</Text>
        </Pressable>
      </Sheet>

      <Sheet onClose={() => setManualId(null)} visible={manualId !== null}>
        <Text style={styles.sheetTitle}>A quick look</Text>
        <Text style={styles.sheetBody}>I couldn't read this one cleanly. Pop in the provider and the monthly number and I'll take it from there.</Text>
        <TextInput onChangeText={setProvider} placeholder="Provider" placeholderTextColor={colors.muted} style={styles.input} value={provider} />
        <View style={styles.chips}>
          {agreementTypes.map((option) => (
            <Pressable key={option.id} onPress={() => setKind(option.id)} style={[styles.chip, kind === option.id && styles.chipOn]}>
              <Text style={[styles.chipText, kind === option.id && styles.chipTextOn]}>{option.label}</Text>
            </Pressable>
          ))}
        </View>
        <TextInput keyboardType="decimal-pad" onChangeText={setPayment} placeholder="Monthly payment" placeholderTextColor={colors.muted} style={styles.input} value={payment} />
        <TextInput keyboardType="decimal-pad" onChangeText={setBalance} placeholder="Balance, if you know it" placeholderTextColor={colors.muted} style={styles.input} value={balance} />
        <TextInput onChangeText={setDue} placeholder="Due date, e.g. 22/12/2026" placeholderTextColor={colors.muted} style={styles.input} value={due} />
        <PrimaryButton label="Add it" onPress={saveManual} />
      </Sheet>
    </View>
  );
}

function FilesArt() {
  return (
    <View style={styles.art}>
      <View style={[styles.sheet, styles.sheetBack]} />
      <View style={[styles.sheet, styles.sheetFront]}>
        <View style={styles.line} />
        <View style={styles.lineShort} />
      </View>
      <View style={styles.badge}>
        <Ionicons color={colors.pearl} name="arrow-down" size={14} />
      </View>
    </View>
  );
}

async function payloadFromAsset(asset: DocumentPicker.DocumentPickerAsset): Promise<UploadPayload> {
  const webFile = (asset as DocumentPicker.DocumentPickerAsset & { file?: globalThis.File }).file;
  if (webFile) {
    if (webFile.type.startsWith('image/')) {
      return { filename: asset.name, mimeType: asset.mimeType, imageBase64: await blobToBase64(webFile) };
    }
    if (asset.name.toLowerCase().endsWith('.pdf') || asset.mimeType === 'application/pdf') {
      return { filename: asset.name, mimeType: asset.mimeType, bytes: new Uint8Array(await webFile.arrayBuffer()) };
    }
    return { filename: asset.name, mimeType: asset.mimeType, text: await webFile.text() };
  }
  const file = new File(asset.uri);
  if (asset.name.toLowerCase().endsWith('.csv') || asset.mimeType?.includes('csv') || asset.mimeType?.startsWith('text/')) {
    return { filename: asset.name, mimeType: asset.mimeType, text: await file.text() };
  }
  return { filename: asset.name, mimeType: asset.mimeType, bytes: await file.bytes() };
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? '').split(',')[1] ?? '');
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

function guessType(filename: string): AgreementType {
  const name = filename.toLowerCase();
  if (name.includes('card')) return 'credit_card';
  if (name.includes('car') || name.includes('horse') || name.includes('pcp')) return 'car_finance';
  if (name.includes('klarna') || name.includes('bnpl')) return 'bnpl';
  if (name.includes('energy') || name.includes('octopus') || name.includes('gas')) return 'utility';
  return 'loan';
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  scroller: { flex: 1 },
  content: { gap: 12, paddingBottom: 16, paddingHorizontal: 16 },
  header: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' },
  brand: { alignItems: 'center', flexDirection: 'row', gap: 10 },
  brandText: { color: colors.pearl, fontFamily: fonts.display, fontSize: 18 },
  help: {
    alignItems: 'center',
    backgroundColor: colors.card,
    borderColor: colors.hairline,
    borderRadius: 18,
    borderWidth: 1,
    height: 36,
    justifyContent: 'center',
    width: 36,
  },
  title: { color: colors.pearl, fontFamily: fonts.hero, fontSize: 32, letterSpacing: -1, marginTop: 8 },
  subtitle: { color: colors.muted, fontFamily: fonts.body, fontSize: 15, lineHeight: 22 },
  drop: {
    alignItems: 'center',
    borderColor: 'rgba(196, 181, 253, 0.35)',
    borderRadius: 22,
    borderStyle: 'dashed',
    borderWidth: 1.5,
    gap: 8,
    marginTop: 6,
    paddingHorizontal: 16,
    paddingVertical: 22,
  },
  dropTitle: { color: colors.pearl, fontFamily: fonts.semibold, fontSize: 16, textAlign: 'center' },
  choose: {
    backgroundColor: colors.violet,
    borderRadius: 999,
    marginTop: 6,
    paddingHorizontal: 22,
    paddingVertical: 12,
  },
  chooseText: { color: colors.pearl, fontFamily: fonts.semibold, fontSize: 15 },
  snap: { color: colors.lavender, fontFamily: fonts.medium, fontSize: 14 },
  helper: { color: colors.muted, fontFamily: fonts.body, fontSize: 13 },
  sample: { color: colors.lavender, fontFamily: fonts.semibold, fontSize: 14, textAlign: 'center' },
  listHeader: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 6 },
  kicker: { color: colors.muted, fontFamily: fonts.semibold, fontSize: 12, letterSpacing: 0.6 },
  file: {
    alignItems: 'center',
    backgroundColor: colors.card,
    borderColor: colors.hairline,
    borderRadius: 18,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 12,
  },
  fileBody: { alignItems: 'center', flex: 1, flexDirection: 'row', gap: 10 },
  fileCopy: { flex: 1, gap: 2 },
  filename: { color: colors.pearl, fontFamily: fonts.semibold, fontSize: 14 },
  summary: { color: colors.mint, fontFamily: fonts.medium, fontSize: 13 },
  summaryWait: { color: colors.amber },
  addRow: {
    alignItems: 'center',
    borderColor: colors.hairline,
    borderRadius: 18,
    borderStyle: 'dashed',
    borderWidth: 1,
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 14,
  },
  addText: { color: colors.muted, fontFamily: fonts.medium, fontSize: 14 },
  trust: {
    alignItems: 'flex-start',
    backgroundColor: colors.mintTint,
    borderRadius: 16,
    flexDirection: 'row',
    gap: 10,
    padding: 12,
  },
  trustText: { color: colors.pearl, flex: 1, fontFamily: fonts.body, fontSize: 13, lineHeight: 19 },
  trustStrong: { fontFamily: fonts.semibold },
  footer: { paddingHorizontal: 16, paddingTop: 8 },
  sheetTitle: { color: colors.pearl, fontFamily: fonts.display, fontSize: 22 },
  sheetBody: { color: colors.muted, fontFamily: fonts.body, fontSize: 15, lineHeight: 22 },
  fieldLabel: { color: colors.lavender, fontFamily: fonts.semibold, fontSize: 13 },
  input: {
    backgroundColor: colors.inset,
    borderColor: colors.hairline,
    borderRadius: 12,
    borderWidth: 1,
    color: colors.pearl,
    fontFamily: fonts.medium,
    fontSize: 16,
    paddingHorizontal: 12,
    paddingVertical: 12,
  },
  delete: { alignItems: 'center', paddingVertical: 12 },
  deleteText: { color: colors.amber, fontFamily: fonts.semibold, fontSize: 15 },
  sampleChoice: { backgroundColor: colors.inset, borderRadius: 16, gap: 4, padding: 14 },
  sampleChoiceTitle: { color: colors.pearl, fontFamily: fonts.semibold, fontSize: 16 },
  sampleChoiceBody: { color: colors.muted, fontFamily: fonts.body, fontSize: 14 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { borderColor: colors.hairline, borderRadius: 999, borderWidth: 1, paddingHorizontal: 12, paddingVertical: 8 },
  chipOn: { backgroundColor: colors.violet, borderColor: colors.violet },
  chipText: { color: colors.muted, fontFamily: fonts.medium, fontSize: 13 },
  chipTextOn: { color: colors.pearl },
  art: { height: 78, marginBottom: 4, width: 92 },
  sheet: { borderRadius: 10, height: 58, position: 'absolute', width: 46 },
  sheetBack: { backgroundColor: '#2A2440', left: 8, top: 8, transform: [{ rotate: '-10deg' }] },
  sheetFront: { backgroundColor: '#3A3260', gap: 6, left: 28, padding: 8, top: 4, transform: [{ rotate: '8deg' }] },
  line: { backgroundColor: colors.lavender, borderRadius: 2, height: 4, opacity: 0.7 },
  lineShort: { backgroundColor: colors.lavender, borderRadius: 2, height: 4, opacity: 0.45, width: '70%' },
  badge: {
    alignItems: 'center',
    backgroundColor: colors.violet,
    borderRadius: 12,
    bottom: 4,
    height: 24,
    justifyContent: 'center',
    position: 'absolute',
    right: 6,
    width: 24,
  },
});
