// Masque 0/1 compressé en longueurs de séries (une série de 0, une série de 1, etc.).
// Sert à l'historique (annuler / rétablir) et à la sauvegarde du projet.

/** Renvoie les longueurs alternées, en commençant par une série de 0 (qui peut être de longueur nulle). */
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
