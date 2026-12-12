// Mini jauge de l'écran Designs : combien de pages, et à quel point la dernière est remplie.
export function gauge({pages, fills}) {
  if (!(pages > 0) || !fills || !fills.length) return {visible: false, pct: 0, text: '', level: 'ok'};
  const pct = Math.round(Math.min(100, Math.max(0, fills[fills.length - 1]))),
    p = pages + (pages > 1 ? ' pages' : ' page');
  return {
    visible: true,
    pct,
    level: pct < 50 ? 'low' : 'ok',
    text: pages > 1 ? p + ' · dernière page remplie à ' + pct + ' %' : p + ' · ' + pct + ' % rempli'
  };
}
