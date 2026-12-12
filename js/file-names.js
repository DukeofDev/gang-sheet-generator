// Noms de fichiers propres : sans accents, sans espaces, sans caractères spéciaux.

/** « Été 2024 – Maman & Papa! » -> « ete-2024-maman-papa » (40 caractères au plus). */
export function slug(text, fallback = 'design') {
  const s = String(text)
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/-+$/, '');
  return s || fallback;
}

/** Ajoute le suffixe _miroir quand le miroir horizontal est actif. */
export const withMirrorSuffix = (name, mirror) => (mirror ? name + '_miroir' : name);

const pad2 = n => String(n).padStart(2, '0');
const formatNumber = n => String(Math.round(n * 100) / 100);

/** Design individuel du pack : nom-du-pack_01_3po_300dpi.png (+ _miroir si le miroir est actif). */
export const pngFileName = (pack, numero, widthIn, dpi, mirror) =>
  withMirrorSuffix(
    slug(pack, 'pack') + '_' + pad2(numero) + '_' + formatNumber(widthIn) + 'po_' + dpi + 'dpi',
    mirror
  ) + '.png';

/** Feuille : nom-du-pack_gangsheet-8.5x11_page1.png (ext : png, psd ou pdf). */
export const sheetFileName = (pack, sheet, page, ext, mirror) =>
  withMirrorSuffix(slug(pack, 'pack') + '_gangsheet-' + sheet + '_page' + page, mirror) + '.' + ext;

export const psdFileName = (pack, sheet, page, mirror) => sheetFileName(pack, sheet, page, 'psd', mirror);

/** SVG gardé d'un design vectoriel : nom-du-pack_01_3po.svg */
export const svgFileName = (pack, numero, widthIn) =>
  slug(pack, 'pack') + '_' + pad2(numero) + '_' + formatNumber(widthIn) + 'po.svg';

/** Images pour l'annonce : nom-du-pack_couverture.jpg, nom-du-pack_mockup-tshirt.jpg, nom-du-pack_mockup-mug.jpg. */
export const mockupFileName = (pack, mockupKind) =>
  slug(pack, 'pack') + '_' + (mockupKind === 'couverture' ? 'couverture' : 'mockup-' + mockupKind) + '.jpg';
export const listingFileName = pack => slug(pack, 'pack') + '_listing.txt';
