// Web Worker (module) : exécute les calculs lourds hors du fil de l'interface. Rien n'est envoyé hors de l'appareil.
import {executeTask} from './tasks.js';

let tracer = null;
async function loadTracer() {
  if (tracer) return tracer;
  const text = await (await fetch(new URL('./vendor/imagetracer.min.js', import.meta.url))).text();
  (0, eval)(text); // bibliothèque classique : elle se range dans self.ImageTracer
  return (tracer = self.ImageTracer);
}
self.onmessage = async e => {
  const {type, charge} = e.data;
  try {
    const tools = type === 'trace' ? {tracer: await loadTracer()} : {};
    const result = await executeTask(type, charge, text => self.postMessage({type: 'progres', text}), tools);
    self.postMessage({type: 'fini', result});
  } catch (err) {
    self.postMessage({type: 'erreur', message: (err && err.message) || String(err)});
  }
};
