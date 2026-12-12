// Keeps the interface smooth during a long computation: control goes back to the browser before the main thread stays
// blocked too long.
const yieldToMainThread = () => new Promise(r => setTimeout(r, 0));

/**
 * Returns `cede()`: call it often; it does nothing (false) until `ms` have elapsed, then yields and starts over (true).
 */
export function budget(ms = 24, clock = () => performance.now(), yieldFn = yieldToMainThread) {
  let t = clock();
  return async () => {
    if (clock() - t < ms) return false;
    await yieldFn();
    t = clock();
    return true;
  };
}
