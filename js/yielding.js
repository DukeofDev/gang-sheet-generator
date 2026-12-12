// Garde l'interface fluide pendant un long calcul : on rend la main au navigateur avant que le fil principal reste bloqué trop longtemps.
const yieldToMainThread = () => new Promise(r => setTimeout(r, 0));

/** Renvoie `cede()` : à appeler souvent ; elle ne fait rien (false) tant que `ms` ne sont pas écoulées, puis cède et recommence (true). */
export function budget(ms = 24, clock = () => performance.now(), yieldFn = yieldToMainThread) {
  let t = clock();
  return async () => {
    if (clock() - t < ms) return false;
    await yieldFn();
    t = clock();
    return true;
  };
}
