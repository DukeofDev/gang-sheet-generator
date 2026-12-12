// Small display calculations for the progress bar (pure, testable).
export function percent(completed, total) {
  if (!(total > 0) || !Number.isFinite(completed)) return null;
  return Math.round(Math.min(1, Math.max(0, completed / total)) * 100);
}
export const progressLabel = (text, completed, total) =>
  total > 0 ? text + ' ' + completed + ' / ' + total : text;
