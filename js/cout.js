// Estimation du coût d'impression : prix d'une feuille × nombre de pages, partagé entre les designs au prorata de leur surface.
export function parsePrix(texte) {
  const n = parseFloat(
    String(texte == null ? '' : texte)
      .replace(/[^\d.,-]/g, '')
      .replace(',', '.')
  );
  return Number.isFinite(n) && n >= 0 ? n : null;
}

/** @param o {prixFeuille, pages, aireFeuilleIn2, designs:[{nom, aireIn2 (une copie), copies}]} */
export function estimerCout({prixFeuille, pages, aireFeuilleIn2, designs}) {
  if (prixFeuille == null) return null;
  const total = prixFeuille * pages,
    aireTotale = aireFeuilleIn2 * pages;
  const aires = designs.map(d => d.aireIn2 * d.copies),
    utilisee = aires.reduce((t, a) => t + a, 0);
  const copies = designs.reduce((t, d) => t + d.copies, 0);
  const utilisePct = aireTotale > 0 ? Math.round(Math.min(100, (utilisee / aireTotale) * 100)) : 0;
  const part = a => (aireTotale > 0 ? (total * a) / aireTotale : 0);
  const lignes = designs.map((d, i) => ({
    nom: d.nom,
    total: part(aires[i]),
    parCopie: d.copies ? part(aires[i]) / d.copies : 0
  }));
  return {
    total,
    parPage: pages ? total / pages : 0,
    utilisePct,
    pertePct: 100 - utilisePct,
    perte: total - lignes.reduce((t, l) => t + l.total, 0),
    parCopieMoyenne: copies ? total / copies : 0,
    designs: lignes
  };
}
