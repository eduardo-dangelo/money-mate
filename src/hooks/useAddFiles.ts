import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';
import * as ImagePicker from 'expo-image-picker';
import { useCallback, useState } from 'react';
import { useLedger } from '../data/LedgerContext';
import { ingestUpload, type UploadPayload } from '../ingest/ingest';

export function useAddFiles() {
  const { addDraft } = useLedger();
  const [busy, setBusy] = useState(false);
  const [manualId, setManualId] = useState<string | null>(null);

  const takePayloads = useCallback(
    async (payloads: UploadPayload[]) => {
      setBusy(true);
      try {
        for (const payload of payloads) {
          const draft = await ingestUpload(payload);
          addDraft(draft);
          if (draft.needsManual) setManualId(draft.document.id);
        }
      } finally {
        setBusy(false);
      }
    },
    [addDraft],
  );

  const chooseFiles = useCallback(async () => {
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
  }, [takePayloads]);

  const snapPhoto = useCallback(async () => {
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
  }, [takePayloads]);

  return { busy, chooseFiles, snapPhoto, takePayloads, manualId, setManualId };
}

async function payloadFromAsset(asset: DocumentPicker.DocumentPickerAsset): Promise<UploadPayload> {
  const webFile = (asset as DocumentPicker.DocumentPickerAsset & { file?: globalThis.File }).file;
  if (webFile) {
    if (webFile.type.startsWith('image/')) {
      return { filename: webFile.name, mimeType: webFile.type, imageBase64: await blobToBase64(webFile) };
    }
    if (webFile.type === 'application/pdf' || webFile.name.toLowerCase().endsWith('.pdf')) {
      return { filename: webFile.name, mimeType: webFile.type, bytes: new Uint8Array(await webFile.arrayBuffer()) };
    }
    return { filename: webFile.name, mimeType: webFile.type, text: await webFile.text() };
  }
  const mimeType = asset.mimeType ?? 'application/octet-stream';
  const filename = asset.name;
  if (mimeType.startsWith('image/')) {
    const file = new File(asset.uri);
    const bytes = await file.bytes();
    let binary = '';
    for (let index = 0; index < bytes.length; index += 1) binary += String.fromCharCode(bytes[index]!);
    return { filename, mimeType, imageBase64: btoa(binary) };
  }
  if (mimeType === 'application/pdf' || filename.toLowerCase().endsWith('.pdf')) {
    const file = new File(asset.uri);
    return { filename, mimeType, bytes: await file.bytes() };
  }
  const file = new File(asset.uri);
  return { filename, mimeType, text: await file.text() };
}

async function blobToBase64(file: Blob): Promise<string> {
  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let index = 0; index < bytes.length; index += 1) binary += String.fromCharCode(bytes[index]!);
  return btoa(binary);
}
