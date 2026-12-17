// Web Worker (module): runs the heavy computations off the interface thread. Nothing is sent off the device.
import {executeTask} from './tasks.js';

let tracer = null;
async function loadTracer() {
  if (tracer) return tracer;
  const text = await (await fetch(new URL('./vendor/imagetracer.min.js', import.meta.url))).text();
  (0, eval)(text); // classic library: it registers itself as self.ImageTracer
  return (tracer = self.ImageTracer);
}
self.onmessage = async e => {
  const {type, payload} = e.data;
  try {
    const tools = type === 'trace' ? {tracer: await loadTracer()} : {};
    const result = await executeTask(
      type,
      payload,
      text => self.postMessage({type: 'progress', text}),
      tools
    );
    self.postMessage({type: 'fini', result});
  } catch (err) {
    self.postMessage({type: 'erreur', message: (err && err.message) || String(err)});
  }
};
