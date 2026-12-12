// Estimation de la mémoire d'un export, pour prévenir avant qu'un téléphone ne ferme l'onglet.
const MO = 1048576;

/** @param sprites [{w, h, rot}] un par design distinct (rot : une copie au moins est tournée) ; @returns Mo estimés. */
export function estimerExportMo({sprites, psd, pageW, pageH}) {
  let o = 0;
  for (const s of sprites) { const px = s.w * s.h * 4 * (s.rot ? 2 : 1); o += px * (psd ? 2 : 1); }   // pixels + plans séparés du PSD
  o += pageW * 4 * 4;                                                                                  // quelques lignes de page : l'export se compose ligne par ligne
  const mo = o / MO; if (!Number.isFinite(mo)) throw new Error('estimation impossible : taille manquante');
  return mo;
}
/** 'ok' | 'attention' | 'trop' selon la mémoire de l'appareil (Go, navigator.deviceMemory ; inconnue = ordinateur). */
export function niveauMemoire(mo, goAppareil) {
  const go = goAppareil > 0 ? goAppareil : 8, budget = go * 1024 * 0.25;     // on vise au plus ~un quart de la mémoire
  return mo > budget * 2 ? 'trop' : mo > budget ? 'attention' : 'ok';
}
