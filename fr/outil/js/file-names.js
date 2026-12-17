// Clean file names: no accents, no spaces, no special characters.

/** "Été 2024 – Maman & Papa!" -> "ete-2024-maman-papa" (40 characters at most). */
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

/** Adds the _miroir suffix when the horizontal mirror is on. */
export const withMirrorSuffix = (name, mirror) => (mirror ? name + '_miroir' : name);

const pad2 = n => String(n).padStart(2, '0');
const formatNumber = n => String(Math.round(n * 100) / 100);

/** Individual design of the pack: pack-name_01_3po_300dpi.png (+ _miroir when the mirror is on). */
export const pngFileName = (pack, position, widthIn, dpi, mirror) =>
  withMirrorSuffix(
    slug(pack, 'pack') + '_' + pad2(position) + '_' + formatNumber(widthIn) + 'po_' + dpi + 'dpi',
    mirror
  ) + '.png';

/** Sheet: pack-name_gangsheet-8.5x11_page1.png (ext: png, psd or pdf). */
export const sheetFileName = (pack, sheet, page, ext, mirror) =>
  withMirrorSuffix(slug(pack, 'pack') + '_gangsheet-' + sheet + '_page' + page, mirror) + '.' + ext;

export const psdFileName = (pack, sheet, page, mirror) => sheetFileName(pack, sheet, page, 'psd', mirror);

/** SVG kept from a vector design: pack-name_01_3po.svg */
export const svgFileName = (pack, position, widthIn) =>
  slug(pack, 'pack') + '_' + pad2(position) + '_' + formatNumber(widthIn) + 'po.svg';

/** Listing images: pack-name_couverture.jpg, pack-name_mockup-tshirt.jpg, pack-name_mockup-mug.jpg. */
export const mockupFileName = (pack, mockupKind) =>
  slug(pack, 'pack') + '_' + (mockupKind === 'couverture' ? 'couverture' : 'mockup-' + mockupKind) + '.jpg';
export const listingFileName = pack => slug(pack, 'pack') + '_listing.txt';
