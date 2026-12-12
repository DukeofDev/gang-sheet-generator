// Heavy computations that can run in a Web Worker or, failing that, on the main thread. No browser dependency.
import {t} from './i18n.js';
import {autoMask} from './mask.js';
import {traceRgba} from './vector.js';
import {enhance} from './enhance.js';

/**
 * @param type 'enhance' ({data,width,height,denoiseLevel,sharpness} -> corrected RGBA), 'mask' (automatic cut-out:
 * payload {img:{d,W,H}, tol}) or 'trace' (vectorisation: {img:{data,width,height}, opts})
 * @param progress function called with the text of the current stage
 * @param tools {tracer}: the ImageTracer tracer, depending on where this runs
 */
export async function executeTask(type, payload, progress, tools) {
  if (type === 'mask') return autoMask(payload.img, payload.tol);
  if (type === 'trace') {
    const tracer = tools.tracer;
    if (!tracer) throw new Error(t('vector.libraryFailed'));
    return traceRgba(tracer, payload.img, payload.opts, progress);
  }
  if (type === 'enhance')
    return enhance(payload.data, payload.width, payload.height, {
      denoiseLevel: payload.denoiseLevel,
      sharpness: payload.sharpness
    });
  throw new Error(t('task.unknown', {type}));
}
