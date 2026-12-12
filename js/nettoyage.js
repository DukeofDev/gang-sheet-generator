// Noms de designs lisibles, à partir des noms de fichiers.

/** « Copie de Loup_final (1).PNG » -> « Loup ». Garde les accents ; le slug les retire à l'export. */
export function nomPropre(fichier) {
  let s = String(fichier).split(/[\\/]/).pop().normalize('NFC');
  s = s.replace(/\.[^.]*$/, '');
  s = s
    .replace(/[_-]+/g, ' ')
    .replace(/\((\d+)\)/g, ' ')
    .replace(/\b(copie de|copy of)\b/gi, ' ')
    .replace(/\b(copie|copy|finale?)\b/gi, ' ')
    .replace(/\bv\d+\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 40)
    .trim();
  return s || 'design';
}

/** Ajoute « 2 », « 3 »… si le nom existe déjà (sans tenir compte de la casse). */
export function nomUnique(nom, existants) {
  const pris = new Set(existants.map(x => x.toLowerCase()));
  if (!pris.has(nom.toLowerCase())) return nom;
  for (let n = 2; ; n++) if (!pris.has((nom + ' ' + n).toLowerCase())) return nom + ' ' + n;
}
