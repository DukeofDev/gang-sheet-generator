// Noms de fichiers propres : sans accents, sans espaces, sans caractères spéciaux.

/** « Été 2024 – Maman & Papa! » -> « ete-2024-maman-papa » (40 caractères au plus). */
export function slug(text, fallback = 'design') {
  const s = String(text).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40).replace(/-+$/, '');
  return s || fallback;
}

/** Ajoute le suffixe _miroir quand le miroir horizontal est actif. */
export const ajouteMiroir = (nom, miroir) => miroir ? nom + '_miroir' : nom;
