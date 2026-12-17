// 0/1 mask compressed as run lengths (a run of 0s, a run of 1s, etc.).
// Used by the history (undo / redo) and the project save.

/** Returns the alternating run lengths, starting with a run of 0s (which may have length zero). */
export function rleEncode(m) {
  const runs = [];
  let cur = 0,
    len = 0;
  for (let i = 0; i < m.length; i++) {
    const v = m[i] ? 1 : 0;
    if (v === cur) len++;
    else {
      runs.push(len);
      cur = v;
      len = 1;
    }
  }
  if (m.length) runs.push(len);
  return Uint32Array.from(runs);
}

export function rleDecode(runs, n) {
  const out = new Uint8Array(n);
  let at = 0,
    v = 0;
  for (const len of runs) {
    if (v) out.fill(1, at, at + len);
    at += len;
    v ^= 1;
  }
  return out;
}
