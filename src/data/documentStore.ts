import { Directory, File, Paths } from 'expo-file-system';

const FOLDER = 'money-mate-files';

function root(): Directory {
  const dir = new Directory(Paths.document, FOLDER);
  if (!dir.exists) dir.create();
  return dir;
}

export async function saveDocumentBytes(documentId: string, filename: string, bytes: Uint8Array): Promise<string> {
  const safe = filename.replace(/[^a-zA-Z0-9._-]+/g, '_');
  const file = new File(root(), `${documentId}-${safe}`);
  if (file.exists) file.delete();
  file.create();
  // SDK 56 FileSystemFile.write accepts string | Uint8Array
  (file as File & { write: (content: string | Uint8Array) => void }).write(bytes);
  return file.uri;
}

export async function saveDocumentText(documentId: string, filename: string, text: string): Promise<string> {
  return saveDocumentBytes(documentId, filename, new TextEncoder().encode(text));
}

export async function readDocumentBytes(localUri: string): Promise<Uint8Array | null> {
  try {
    const file = new File(localUri);
    if (!file.exists) return null;
    return await file.bytes();
  } catch {
    return null;
  }
}

export async function readDocumentText(localUri: string): Promise<string | null> {
  const bytes = await readDocumentBytes(localUri);
  if (!bytes) return null;
  return new TextDecoder().decode(bytes);
}

export async function deleteDocumentFile(localUri: string | null | undefined): Promise<void> {
  if (!localUri) return;
  try {
    const file = new File(localUri);
    if (file.exists) file.delete();
  } catch {
    /* ignore */
  }
}

