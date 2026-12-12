// Petits calculs d'affichage pour la barre de progression (pure, testable).
export function pourcent(fait, total) {
  if (!(total > 0) || !Number.isFinite(fait)) return null;
  return Math.round(Math.min(1, Math.max(0, fait / total)) * 100);
}
export const libelle = (texte, fait, total) => (total > 0 ? texte + ' ' + fait + ' / ' + total : texte);
