import {t} from './i18n.js';
// Memory estimate of an export, to warn before a phone closes the tab.
const MO = 1048576;

/** @param sprites [{w, h, rot}] one per distinct design (rot: at least one copy is rotated); @returns estimated MB. */
export function estimateExportMb({sprites, psd, pageW}) {
  let o = 0;
  for (const s of sprites) {
    const px = s.w * s.h * 4 * (s.rot ? 2 : 1);
    o += px * (psd ? 2 : 1);
  } // pixels + separate PSD planes
  o += pageW * 4 * 4; // a few page rows: the export is composed row by row
  const mo = o / MO;
  if (!Number.isFinite(mo)) throw new Error(t('memory.missingSize'));
  return mo;
}
/** 'ok' | 'heavy' | 'veryHeavy' depending on the device memory (GB, navigator.deviceMemory; unknown = computer). */
export function memoryLevel(mo, deviceGb) {
  const go = deviceGb > 0 ? deviceGb : 8,
    budget = go * 1024 * 0.25; // aim for at most about a quarter of the memory
  if (mo > budget * 2) return 'veryHeavy';
  return mo > budget ? 'heavy' : 'ok';
}
