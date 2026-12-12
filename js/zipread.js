// Lecture d'un ZIP d'images (sans serveur). Gère les ZIP sans compression et deflate (Windows, macOS, Android).
import {t} from './i18n.js';
import {crc32} from './png.js';

const dec = new TextDecoder();
const MAX_BYTES = 300e6;

/** Décompresse du deflate « brut » avec le navigateur (aucune bibliothèque). */
async function inflateWithBrowser(bytes) {
  const flux = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(flux).arrayBuffer());
}

/** Faut-il importer ce fichier du ZIP ? Images seulement, sans les fichiers cachés de macOS ni Windows. */
export function isZipImage(entryPath) {
  if (/(^|\/)__MACOSX\//.test(entryPath)) return false;
  const name = entryPath.split('/').pop();
  if (!name || name.startsWith('.')) return false;
  return /\.(png|jpe?g|webp|svg)$/i.test(name);
}

/** Index of the "end of central directory" record (searched from the end), or -1. */
function findEndOfDirectory(view, length) {
  for (let i = length - 22; i >= Math.max(0, length - 22 - 65535); i--)
    if (view.getUint32(i, true) === 0x06054b50) return i;
  return -1;
}

/** Reads one central-directory entry at offset p. */
function readDirectoryEntry(view, bytes, p) {
  if (p + 46 > bytes.length || view.getUint32(p, true) !== 0x02014b50)
    throw new Error(t('zipread.damagedDirectory'));
  const nameLength = view.getUint16(p + 28, true),
    extraLength = view.getUint16(p + 30, true),
    commentLength = view.getUint16(p + 32, true);
  return {
    method: view.getUint16(p + 10, true),
    crc: view.getUint32(p + 16, true),
    compressedSize: view.getUint32(p + 20, true),
    size: view.getUint32(p + 24, true),
    localOffset: view.getUint32(p + 42, true),
    name: dec.decode(bytes.subarray(p + 46, p + 46 + nameLength)),
    next: p + 46 + nameLength + extraLength + commentLength
  };
}

/** Extracts and verifies the data of one entry (stored or deflated). */
async function readEntryData(view, bytes, entry, inflate) {
  const {localOffset: local, name, method, crc, size, compressedSize} = entry;
  if (local + 30 > bytes.length || view.getUint32(local, true) !== 0x04034b50)
    throw new Error(t('zipread.damagedEntry', {name}));
  const dataStart = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true),
    raw = bytes.subarray(dataStart, dataStart + compressedSize);
  if (method !== 0 && method !== 8) throw new Error(t('zipread.unsupportedCompression', {name}));
  const data = method === 0 ? raw.slice() : await inflate(raw);
  if (data.length !== size || crc32(data) !== crc) throw new Error(t('zipread.corrupt', {name}));
  return data;
}

/**
 * @param {Uint8Array} bytes content of the .zip
 * @param {(Uint8Array) => Promise<Uint8Array>} inflate raw deflate decompression (injectable for tests)
 * @returns {Promise<{name: string, data: Uint8Array}[]>} the files (folders excluded)
 */
export async function readZip(bytes, inflate = inflateWithBrowser) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength),
    eocdIndex = findEndOfDirectory(view, bytes.length);
  if (eocdIndex < 0) throw new Error(t('zipread.notReadable'));
  const count = view.getUint16(eocdIndex + 10, true);
  let p = view.getUint32(eocdIndex + 16, true);
  if (count === 0xffff || p === 0xffffffff) throw new Error(t('zipread.tooBigOrZip64'));
  const files = [];
  let total = 0;
  for (let k = 0; k < count; k++) {
    const entry = readDirectoryEntry(view, bytes, p);
    p = entry.next;
    if (entry.name.endsWith('/')) continue;
    total += entry.size;
    if (total > MAX_BYTES) throw new Error(t('zipread.tooMuchData'));
    files.push({name: entry.name, data: await readEntryData(view, bytes, entry, inflate)});
  }
  return files;
}
