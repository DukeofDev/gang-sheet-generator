// Mini jauge de l'écran Designs : combien de pages, et à quel point la dernière est remplie.
export function jauge({pages, fills}) {
  if (!(pages > 0) || !fills || !fills.length) return {visible: false, pct: 0, texte: '', niveau: 'ok'};
  const pct = Math.round(Math.min(100, Math.max(0, fills[fills.length - 1]))),
    p = pages + (pages > 1 ? ' pages' : ' page');
  return {
    visible: true,
    pct,
    niveau: pct < 50 ? 'bas' : 'ok',
    texte: pages > 1 ? p + ' · dernière page remplie à ' + pct + ' %' : p + ' · ' + pct + ' % rempli'
  };
}
