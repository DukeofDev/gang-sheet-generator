// Web Worker (module) : exécute les calculs lourds hors du fil de l'interface. Rien n'est envoyé hors de l'appareil.
import {executer} from './taches.js';

let tracer = null;
async function chargerTraceur() {
  if (tracer) return tracer;
  const texte = await (await fetch(new URL('./vendor/imagetracer.min.js', import.meta.url))).text();
  (0, eval)(texte); // bibliothèque classique : elle se range dans self.ImageTracer
  return (tracer = self.ImageTracer);
}
self.onmessage = async e => {
  const {type, charge} = e.data;
  try {
    const outils = type === 'trace' ? {tracer: await chargerTraceur()} : {};
    const resultat = await executer(
      type,
      charge,
      texte => self.postMessage({type: 'progres', texte}),
      outils
    );
    self.postMessage({type: 'fini', resultat});
  } catch (err) {
    self.postMessage({type: 'erreur', message: (err && err.message) || String(err)});
  }
};
