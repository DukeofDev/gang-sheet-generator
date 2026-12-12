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
export const ajouteMiroir = (nom, miroir) => (miroir ? nom + '_miroir' : nom);

const pad2 = n => String(n).padStart(2, '0');
const nombre = n => String(Math.round(n * 100) / 100);

/** Design individuel du pack : nom-du-pack_01_3po_300dpi.png (+ _miroir si le miroir est actif). */
export const nomPng = (pack, numero, largeurPo, dpi, miroir) =>
  ajouteMiroir(
    slug(pack, 'pack') + '_' + pad2(numero) + '_' + nombre(largeurPo) + 'po_' + dpi + 'dpi',
    miroir
  ) + '.png';

/** Feuille : nom-du-pack_gangsheet-8.5x11_page1.png (ext : png, psd ou pdf). */
export const nomGangsheet = (pack, feuille, page, ext, miroir) =>
  ajouteMiroir(slug(pack, 'pack') + '_gangsheet-' + feuille + '_page' + page, miroir) + '.' + ext;

export const nomPsd = (pack, feuille, page, miroir) => nomGangsheet(pack, feuille, page, 'psd', miroir);

/** SVG gardé d'un design vectoriel : nom-du-pack_01_3po.svg */
export const nomSvg = (pack, numero, largeurPo) =>
  slug(pack, 'pack') + '_' + pad2(numero) + '_' + nombre(largeurPo) + 'po.svg';

/** Images pour l'annonce : nom-du-pack_couverture.jpg, nom-du-pack_mockup-tshirt.jpg, nom-du-pack_mockup-mug.jpg. */
export const nomMockup = (pack, genre) =>
  slug(pack, 'pack') + '_' + (genre === 'couverture' ? 'couverture' : 'mockup-' + genre) + '.jpg';
export const nomListing = pack => slug(pack, 'pack') + '_listing.txt';
