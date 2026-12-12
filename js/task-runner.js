// Runs a heavy computation in a Web Worker (cancellable); without Worker, or if the Worker fails to start, it runs on
// the main thread.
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
 * @param opts {progress(text), signal: AbortSignal, createWorker(): Worker|null, tools: {tracer}} (fallback to the main
 * thread)
 * Cancelling terminates the Worker at once: nothing keeps running.
 */
export function runTask(
  type,
  payload,
  {progress = () => {}, signal, createWorker = createDefaultWorker, tools = {}} = {}
) {
  if (signal && signal.aborted) return Promise.reject(new CancellationError());
  const w = createWorker();
  const runOnMainThread = () =>
    signal && signal.aborted
      ? Promise.reject(new CancellationError())
      : executeTask(type, payload, progress, tools);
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
      if (m.type === 'progress') progress(m.text);
      else if (m.type === 'fini') {
        disposeWorker();
        ok(m.result);
      } else if (m.type === 'erreur') {
        disposeWorker();
        ko(new Error(m.message));
      }
    };
    // The Worker could not start (module not supported, file not found...): compute on the main thread.
    w.onerror = () => {
      if (finished) return;
      disposeWorker();
      runOnMainThread().then(ok, ko);
    };
    try {
      w.postMessage({type, payload});
    } catch {
      disposeWorker();
      runOnMainThread().then(ok, ko);
    }
  });
}
