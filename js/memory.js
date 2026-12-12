import {t} from './i18n.js';
// Estimation de la mémoire d'un export, pour prévenir avant qu'un téléphone ne ferme l'onglet.
const MO = 1048576;

/** @param sprites [{w, h, rot}] un par design distinct (rot : une copie au moins est tournée) ; @returns Mo estimés. */
export function estimateExportMb({sprites, psd, pageW}) {
  let o = 0;
  for (const s of sprites) {
    const px = s.w * s.h * 4 * (s.rot ? 2 : 1);
    o += px * (psd ? 2 : 1);
  } // pixels + plans séparés du PSD
  o += pageW * 4 * 4; // quelques lignes de page : l'export se compose ligne par ligne
  const mo = o / MO;
  if (!Number.isFinite(mo)) throw new Error(t('memory.missingSize'));
  return mo;
}
/** 'ok' | 'heavy' | 'veryHeavy' selon la mémoire de l'appareil (Go, navigator.deviceMemory ; inconnue = ordinateur). */
export function memoryLevel(mo, deviceGb) {
  const go = deviceGb > 0 ? deviceGb : 8,
    budget = go * 1024 * 0.25; // on vise au plus ~un quart de la mémoire
  if (mo > budget * 2) return 'veryHeavy';
  return mo > budget ? 'heavy' : 'ok';
}
