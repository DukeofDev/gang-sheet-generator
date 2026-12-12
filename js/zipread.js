// Lecture d'un ZIP d'images (sans serveur). Gère les ZIP sans compression et deflate (Windows, macOS, Android).
import {crc32} from './png.js';

const dec = new TextDecoder();
const MAX_OCTETS = 300e6;

/** Décompresse du deflate « brut » avec le navigateur (aucune bibliothèque). */
export async function inflateNavigateur(bytes) {
  const flux = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(flux).arrayBuffer());
}

/** Faut-il importer ce fichier du ZIP ? Images seulement, sans les fichiers cachés de macOS ni Windows. */
export function estImageZip(chemin) {
  if (/(^|\/)__MACOSX\//.test(chemin)) return false;
  const nom = chemin.split('/').pop();
  if (!nom || nom.startsWith('.')) return false;
  return /\.(png|jpe?g|webp|svg)$/i.test(nom);
}

/**
 * @param {Uint8Array} octets contenu du .zip
 * @param {(Uint8Array) => Promise<Uint8Array>} inflate décompression deflate brute (injectable pour les tests)
 * @returns {Promise<{name: string, data: Uint8Array}[]>} les fichiers (sans les dossiers)
 */
export async function readZip(octets, inflate = inflateNavigateur) {
  const v = new DataView(octets.buffer, octets.byteOffset, octets.byteLength);
  let fin = -1;
  for (let i = octets.length - 22; i >= Math.max(0, octets.length - 22 - 65535); i--)
    if (v.getUint32(i, true) === 0x06054b50) {
      fin = i;
      break;
    }
  if (fin < 0) throw new Error("Ce fichier n'est pas un ZIP lisible.");
  const n = v.getUint16(fin + 10, true);
  let p = v.getUint32(fin + 16, true);
  if (n === 0xffff || p === 0xffffffff)
    throw new Error('Ce ZIP est trop gros ou de format ZIP64 : sépare-le en plusieurs ZIP.');
  const out = [];
  let total = 0;
  for (let k = 0; k < n; k++) {
    if (p + 46 > octets.length || v.getUint32(p, true) !== 0x02014b50)
      throw new Error('ZIP abîmé (répertoire central).');
    const methode = v.getUint16(p + 10, true),
      crc = v.getUint32(p + 16, true),
      comp = v.getUint32(p + 20, true),
      taille = v.getUint32(p + 24, true);
    const ln = v.getUint16(p + 28, true),
      le = v.getUint16(p + 30, true),
      lc = v.getUint16(p + 32, true),
      local = v.getUint32(p + 42, true);
    const name = dec.decode(octets.subarray(p + 46, p + 46 + ln));
    p += 46 + ln + le + lc;
    if (name.endsWith('/')) continue;
    total += taille;
    if (total > MAX_OCTETS) throw new Error('Ce ZIP contient trop de données (300 Mo au plus).');
    if (local + 30 > octets.length || v.getUint32(local, true) !== 0x04034b50)
      throw new Error('ZIP abîmé (« ' + name + ' »).');
    const debut = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true);
    const brut = octets.subarray(debut, debut + comp);
    let data;
    if (methode === 0) data = brut.slice();
    else if (methode === 8) data = await inflate(brut);
    else throw new Error('« ' + name + ' » : compression ZIP non prise en charge.');
    if (data.length !== taille || crc32(data) !== crc)
      throw new Error('« ' + name + ' » est corrompu dans le ZIP (CRC).');
    out.push({name, data});
  }
  return out;
}
