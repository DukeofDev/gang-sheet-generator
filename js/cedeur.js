// Garde l'interface fluide pendant un long calcul : on rend la main au navigateur avant que le fil principal reste bloqué trop longtemps.
export const cederAuFil = () => new Promise(r => setTimeout(r, 0));

/** Renvoie `cede()` : à appeler souvent ; elle ne fait rien (false) tant que `ms` ne sont pas écoulées, puis cède et recommence (true). */
export function budget(ms = 24, maintenant = () => performance.now(), ceder = cederAuFil) {
  let t = maintenant();
  return async () => {
    if (maintenant() - t < ms) return false;
    await ceder();
    t = maintenant();
    return true;
  };
}
