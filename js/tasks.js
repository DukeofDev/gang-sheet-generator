// Calculs lourds qui peuvent tourner dans un Web Worker ou, à défaut, sur le fil principal. Aucune dépendance au navigateur.
import {autoMask} from './mask.js';
import {traceRgba} from './vector.js';
import {enhance} from './enhance.js';

/**
 * @param type 'ameliorer' ({data,width,height,debruit,nettete} → RGBA corrigé), 'masque' (détourage automatique : charge {img:{d,W,H}, tol}) ou 'trace' (vectorisation : {img:{data,width,height}, opts})
 * @param progres fonction appelée avec le texte de l'étape en cours
 * @param outils {tracer} : le traceur ImageTracer, selon l'endroit où ça tourne
 */
export async function executeTask(type, charge, progress, tools) {
  if (type === 'mask') return autoMask(charge.img, charge.tol);
  if (type === 'trace') {
    const tracer = tools.tracer;
    if (!tracer) throw new Error("La bibliothèque de vectorisation n'a pas pu se charger.");
    return traceRgba(tracer, charge.img, charge.opts, progress);
  }
  if (type === 'ameliorer')
    return enhance(charge.data, charge.width, charge.height, {
      denoiseLevel: charge.denoiseLevel,
      sharpness: charge.sharpness
    });
  throw new Error('Tâche inconnue : ' + type);
}
