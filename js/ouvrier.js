// Lance un calcul lourd dans un Web Worker (annulable) ; sans Worker, ou si le Worker ne démarre pas, il tourne sur le fil principal.
import {executer} from './taches.js';

export class AnnulationError extends Error {
  constructor() {
    super('Annulé');
    this.name = 'AnnulationError';
  }
}

const creerParDefaut = () => {
  try {
    return typeof Worker === 'undefined'
      ? null
      : new Worker(new URL('./worker.js', import.meta.url), {type: 'module'});
  } catch {
    return null;
  }
};

/**
 * @param opts {progres(texte), signal: AbortSignal, creerWorker(): Worker|null, outils: {tracer}} (repli sur le fil principal)
 * Annuler termine le Worker aussitôt : rien ne reste en route.
 */
export function lancerTache(
  type,
  charge,
  {progres = () => {}, signal, creerWorker = creerParDefaut, outils = {}} = {}
) {
  if (signal && signal.aborted) return Promise.reject(new AnnulationError());
  const w = creerWorker();
  const surLePrincipal = () =>
    signal && signal.aborted
      ? Promise.reject(new AnnulationError())
      : executer(type, charge, progres, outils);
  if (!w) return surLePrincipal();
  return new Promise((ok, ko) => {
    let fini = false;
    const clore = () => {
      fini = true;
      try {
        w.terminate();
      } catch {
        /* rien */
      }
      if (signal) signal.removeEventListener('abort', annule);
    };
    const annule = () => {
      if (fini) return;
      clore();
      ko(new AnnulationError());
    };
    if (signal) signal.addEventListener('abort', annule);
    w.onmessage = e => {
      const m = e.data;
      if (fini || !m) return;
      if (m.type === 'progres') progres(m.texte);
      else if (m.type === 'fini') {
        clore();
        ok(m.resultat);
      } else if (m.type === 'erreur') {
        clore();
        ko(new Error(m.message));
      }
    };
    // Le Worker n'a pas pu démarrer (module non supporté, fichier introuvable…) : on calcule sur le fil principal.
    w.onerror = () => {
      if (fini) return;
      clore();
      surLePrincipal().then(ok, ko);
    };
    try {
      w.postMessage({type, charge});
    } catch {
      clore();
      surLePrincipal().then(ok, ko);
    }
  });
}
