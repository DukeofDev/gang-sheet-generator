// Calculs lourds qui peuvent tourner dans un Web Worker ou, à défaut, sur le fil principal. Aucune dépendance au navigateur.
import {autoMask} from './mask.js';
import {traceRgba} from './vector.js';

/**
 * @param type 'masque' (détourage automatique : charge {img:{d,W,H}, tol}) ou 'trace' (vectorisation : {img:{data,width,height}, opts})
 * @param progres fonction appelée avec le texte de l'étape en cours
 * @param outils {tracer} : le traceur ImageTracer, selon l'endroit où ça tourne
 */
export async function executer(type, charge, progres, outils) {
  if (type === 'masque') return autoMask(charge.img, charge.tol);
  if (type === 'trace') {
    const tracer = outils.tracer; if (!tracer) throw new Error('La bibliothèque de vectorisation n\'a pas pu se charger.');
    return traceRgba(tracer, charge.img, charge.opts, progres);
  }
  throw new Error('Tâche inconnue : ' + type);
}
