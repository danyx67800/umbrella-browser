import { inflateRawSync } from 'node:zlib';
import { CHROME_WEB_STORE_EXTENSION_ID_PATTERN } from './chrome-web-store-urls.ts';

export { parseChromeWebStoreExtensionId } from './chrome-web-store-urls.ts';

// Chrome Web Store extensions can be downloaded as CRX packages from the
// official update service. The CRX is a small header followed by a regular ZIP.
const CRX_MAGIC = 'Cr24';
const ZIP_LOCAL_HEADER_SIGNATURE = 0x04034b50;
const ZIP_CENTRAL_HEADER_SIGNATURE = 0x02014b50;
const ZIP_END_OF_CENTRAL_DIRECTORY_SIGNATURE = 0x06054b50;

export const MAX_EXTENSION_BYTES = 80 * 1024 * 1024;
const MAX_SINGLE_FILE_BYTES = 40 * 1024 * 1024;

export type ZipEntry = { path: string; data: Buffer };

export function buildCrxDownloadUrl(extensionId: string, chromeVersion = '130.0.0.0'): string {
  if (!CHROME_WEB_STORE_EXTENSION_ID_PATTERN.test(extensionId)) throw new Error('Identificatore estensione non valido.');
  const query = new URLSearchParams({
    response: 'redirect',
    prodversion: chromeVersion,
    acceptformat: 'crx2,crx3',
    x: `id=${extensionId}&uc`
  });
  return `https://clients2.google.com/service/update2/crx?${query.toString()}`;
}

/** Strips the CRX header (v2 or v3) and returns the embedded ZIP archive. */
export function extractZipFromCrx(crx: Buffer): Buffer {
  if (crx.length < 16 || crx.toString('latin1', 0, 4) !== CRX_MAGIC) {
    throw new Error('Il file scaricato non è un pacchetto CRX valido.');
  }
  const version = crx.readUInt32LE(4);
  let zipOffset: number;
  if (version === 3) {
    const headerSize = crx.readUInt32LE(8);
    if (headerSize > crx.length) throw new Error('Intestazione CRX non valida.');
    zipOffset = 12 + headerSize;
  } else if (version === 2) {
    const publicKeySize = crx.readUInt32LE(8);
    const signatureSize = crx.readUInt32LE(12);
    zipOffset = 16 + publicKeySize + signatureSize;
  } else {
    throw new Error(`Versione CRX ${version} non supportata.`);
  }
  if (zipOffset + 4 > crx.length || crx.toString('latin1', zipOffset, zipOffset + 4) !== 'PK\u0003\u0004') {
    throw new Error('Il pacchetto CRX non contiene un archivio ZIP.');
  }
  return crx.subarray(zipOffset);
}

/** Resolves `__MSG_name__` placeholders using the extension's locale files. */
export function resolveExtensionDisplayName(
  manifest: { name?: unknown; default_locale?: unknown },
  files: ZipEntry[]
): string {
  const rawName = typeof manifest.name === 'string' ? manifest.name.trim() : '';
  const placeholder = /^__MSG_(.+)__$/.exec(rawName);
  if (!placeholder) return rawName;
  const locale = typeof manifest.default_locale === 'string' ? manifest.default_locale : 'en';
  const candidates = [...files].reverse();
  const messages = candidates.find((entry) => entry.path.toLowerCase() === `_locales/${locale.toLowerCase()}/messages.json`);
  if (!messages) return rawName;
  try {
    const parsed = JSON.parse(messages.data.toString('utf8')) as Record<string, { message?: unknown }>;
    const key = Object.keys(parsed).find((entry) => entry.toLowerCase() === placeholder[1].toLowerCase());
    const message = key ? parsed[key]?.message : undefined;
    return typeof message === 'string' && message.trim() ? message.trim() : rawName;
  } catch {
    return rawName;
  }
}

function safeEntryPath(name: string): string {
  const normalized = name.replace(/\\/g, '/');
  if (!normalized || normalized.startsWith('/') || normalized.includes('\u0000') || /^[a-zA-Z]:/.test(normalized)) {
    throw new Error('Il pacchetto contiene un percorso non sicuro.');
  }
  const segments = normalized.split('/');
  if (segments.some((segment) => segment === '..' || segment === '.')) {
    throw new Error('Il pacchetto contiene un percorso non sicuro.');
  }
  return segments.filter(Boolean).join('/');
}

/** Reads a ZIP archive into memory, enforcing size limits and path safety. */
export function readZipEntries(
  zip: Buffer,
  limits: { maxEntryBytes?: number; maxTotalBytes?: number } = {}
): ZipEntry[] {
  const maxEntryBytes = limits.maxEntryBytes ?? MAX_SINGLE_FILE_BYTES;
  const maxTotalBytes = limits.maxTotalBytes ?? MAX_EXTENSION_BYTES;
  if (zip.length < 22) throw new Error('Archivio ZIP vuoto o danneggiato.');

  const searchStart = Math.max(0, zip.length - 66_000);
  let endOfCentralDirectory = -1;
  for (let offset = zip.length - 22; offset >= searchStart; offset -= 1) {
    if (zip.readUInt32LE(offset) === ZIP_END_OF_CENTRAL_DIRECTORY_SIGNATURE) {
      endOfCentralDirectory = offset;
      break;
    }
  }
  if (endOfCentralDirectory < 0) throw new Error('Archivio ZIP non valido.');

  const entryCount = zip.readUInt16LE(endOfCentralDirectory + 10);
  const directorySize = zip.readUInt32LE(endOfCentralDirectory + 12);
  const directoryOffset = zip.readUInt32LE(endOfCentralDirectory + 16);
  if (entryCount === 0xffff || directoryOffset === 0xffffffff || directorySize === 0xffffffff) {
    throw new Error('Gli archivi ZIP64 non sono supportati.');
  }
  if (directoryOffset + directorySize > zip.length) throw new Error('Archivio ZIP troncato.');

  const entries: ZipEntry[] = [];
  let totalBytes = 0;
  let cursor = directoryOffset;
  for (let index = 0; index < entryCount; index += 1) {
    if (cursor + 46 > zip.length || zip.readUInt32LE(cursor) !== ZIP_CENTRAL_HEADER_SIGNATURE) {
      throw new Error('Indice dell’archivio ZIP danneggiato.');
    }
    const method = zip.readUInt16LE(cursor + 10);
    const compressedSize = zip.readUInt32LE(cursor + 20);
    const uncompressedSize = zip.readUInt32LE(cursor + 24);
    const nameLength = zip.readUInt16LE(cursor + 28);
    const extraLength = zip.readUInt16LE(cursor + 30);
    const commentLength = zip.readUInt16LE(cursor + 32);
    const localHeaderOffset = zip.readUInt32LE(cursor + 42);
    const nameStart = cursor + 46;
    if (nameStart + nameLength > zip.length) throw new Error('Indice dell’archivio ZIP danneggiato.');
    const rawName = zip.toString('utf8', nameStart, nameStart + nameLength);
    cursor = nameStart + nameLength + extraLength + commentLength;

    if (rawName.endsWith('/')) continue;
    const entryPath = safeEntryPath(rawName);

    if (localHeaderOffset + 30 > zip.length || zip.readUInt32LE(localHeaderOffset) !== ZIP_LOCAL_HEADER_SIGNATURE) {
      throw new Error('Contenuto dell’archivio ZIP danneggiato.');
    }
    const localNameLength = zip.readUInt16LE(localHeaderOffset + 26);
    const localExtraLength = zip.readUInt16LE(localHeaderOffset + 28);
    const dataStart = localHeaderOffset + 30 + localNameLength + localExtraLength;
    const dataEnd = dataStart + compressedSize;
    if (dataEnd > zip.length) throw new Error('Contenuto dell’archivio ZIP troncato.');

    const raw = zip.subarray(dataStart, dataEnd);
    let data: Buffer;
    if (method === 0) {
      data = Buffer.from(raw);
    } else if (method === 8) {
      data = inflateRawSync(raw, { maxOutputLength: Math.max(1, Math.min(maxEntryBytes, uncompressedSize || maxEntryBytes)) });
    } else {
      throw new Error(`Metodo di compressione ZIP ${method} non supportato.`);
    }
    if (data.length > maxEntryBytes) throw new Error('Un file dell’estensione è troppo grande.');
    totalBytes += data.length;
    if (totalBytes > maxTotalBytes) throw new Error('L’estensione supera la dimensione massima consentita.');
    entries.push({ path: entryPath, data });
  }
  return entries;
}
