import { AESEncryptionKey, AESSealedData, aesDecryptAsync, aesEncryptAsync } from 'expo-crypto';
import { File, Paths } from 'expo-file-system';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import type { Ledger } from '../domain/types';

const KEY_NAME = 'moneymate.ledger.key';
const WEB_BLOB = 'moneymate.ledger.data';

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const size = 0x8000;
  for (let index = 0; index < bytes.length; index += size) {
    binary += String.fromCharCode(...bytes.subarray(index, index + size));
  }
  return btoa(binary);
}

function base64ToBytes(value: string): Uint8Array {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

async function loadKey(): Promise<AESEncryptionKey> {
  if (Platform.OS === 'web') {
    const existing = globalThis.localStorage.getItem(KEY_NAME);
    if (existing) return AESEncryptionKey.import(existing, 'hex');
    const created = await AESEncryptionKey.generate();
    globalThis.localStorage.setItem(KEY_NAME, await created.encoded('hex'));
    return created;
  }
  const existing = await SecureStore.getItemAsync(KEY_NAME);
  if (existing) return AESEncryptionKey.import(existing, 'hex');
  const created = await AESEncryptionKey.generate();
  await SecureStore.setItemAsync(KEY_NAME, await created.encoded('hex'));
  return created;
}

function readBlob(): Uint8Array | null {
  if (Platform.OS === 'web') {
    const stored = globalThis.localStorage.getItem(WEB_BLOB);
    return stored ? base64ToBytes(stored) : null;
  }
  const file = new File(Paths.document, 'ledger.bin');
  if (!file.exists) return null;
  return file.bytesSync();
}

function writeBlob(bytes: Uint8Array): void {
  if (Platform.OS === 'web') {
    globalThis.localStorage.setItem(WEB_BLOB, bytesToBase64(bytes));
    return;
  }
  const file = new File(Paths.document, 'ledger.bin');
  if (!file.exists) file.create();
  file.write(bytes);
}

export async function loadLedger(): Promise<Ledger | null> {
  try {
    const blob = readBlob();
    if (!blob) return null;
    const key = await loadKey();
    const plain = await aesDecryptAsync(AESSealedData.fromCombined(blob), key);
    const json = typeof plain === 'string' ? plain : new TextDecoder().decode(plain);
    const parsed = JSON.parse(json) as Ledger;
    return parsed?.version === 1 ? parsed : null;
  } catch {
    return null;
  }
}

export async function saveLedger(ledger: Ledger): Promise<void> {
  const key = await loadKey();
  const sealed = await aesEncryptAsync(new TextEncoder().encode(JSON.stringify(ledger)), key);
  const combined = await sealed.combined('bytes');
  writeBlob(combined);
}

export async function deleteStoredLedger(): Promise<void> {
  if (Platform.OS === 'web') {
    globalThis.localStorage.removeItem(KEY_NAME);
    globalThis.localStorage.removeItem(WEB_BLOB);
    return;
  }
  await SecureStore.deleteItemAsync(KEY_NAME).catch(() => undefined);
  const file = new File(Paths.document, 'ledger.bin');
  if (file.exists) file.delete();
}
