// Lance un calcul lourd dans un Web Worker (annulable) ; sans Worker, ou si le Worker ne démarre pas, il tourne sur le fil principal.
import {t} from './i18n.js';
import {executeTask} from './tasks.js';

export class CancellationError extends Error {
  constructor() {
    super(t('task.cancelled'));
    this.name = 'CancellationError';
  }
}

const createDefaultWorker = () => {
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
export function runTask(
  type,
  charge,
  {progress = () => {}, signal, createWorker = createDefaultWorker, tools = {}} = {}
) {
  if (signal && signal.aborted) return Promise.reject(new CancellationError());
  const w = createWorker();
  const runOnMainThread = () =>
    signal && signal.aborted
      ? Promise.reject(new CancellationError())
      : executeTask(type, charge, progress, tools);
  if (!w) return runOnMainThread();
  return new Promise((ok, ko) => {
    let finished = false;
    const disposeWorker = () => {
      finished = true;
      try {
        w.terminate();
      } catch {
        /* rien */
      }
      if (signal) signal.removeEventListener('abort', cancelled);
    };
    const cancelled = () => {
      if (finished) return;
      disposeWorker();
      ko(new CancellationError());
    };
    if (signal) signal.addEventListener('abort', cancelled);
    w.onmessage = e => {
      const m = e.data;
      if (finished || !m) return;
      if (m.type === 'progres') progress(m.text);
      else if (m.type === 'fini') {
        disposeWorker();
        ok(m.result);
      } else if (m.type === 'erreur') {
        disposeWorker();
        ko(new Error(m.message));
      }
    };
    // Le Worker n'a pas pu démarrer (module non supporté, fichier introuvable…) : on calcule sur le fil principal.
    w.onerror = () => {
      if (finished) return;
      disposeWorker();
      runOnMainThread().then(ok, ko);
    };
    try {
      w.postMessage({type, charge});
    } catch {
      disposeWorker();
      runOnMainThread().then(ok, ko);
    }
  });
}
