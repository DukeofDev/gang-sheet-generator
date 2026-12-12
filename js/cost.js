// Estimation du coût d'impression : prix d'une feuille × nombre de pages, partagé entre les designs au prorata de leur surface.
export function parsePrice(text) {
  const n = parseFloat(
    String(text == null ? '' : text)
      .replace(/[^\d.,-]/g, '')
      .replace(',', '.')
  );
  return Number.isFinite(n) && n >= 0 ? n : null;
}

/** @param o {prixFeuille, pages, aireFeuilleIn2, designs:[{nom, aireIn2 (une copie), copies}]} */
export function estimateCost({sheetPrice, pages, sheetAreaIn2, designs}) {
  if (sheetPrice == null) return null;
  const total = sheetPrice * pages,
    totalArea = sheetAreaIn2 * pages;
  const areas = designs.map(d => d.areaIn2 * d.copies),
    usedArea = areas.reduce((t, a) => t + a, 0);
  const copies = designs.reduce((t, d) => t + d.copies, 0);
  const usedPct = totalArea > 0 ? Math.round(Math.min(100, (usedArea / totalArea) * 100)) : 0;
  const part = a => (totalArea > 0 ? (total * a) / totalArea : 0);
  const problemRows = designs.map((d, i) => ({
    name: d.name,
    total: part(areas[i]),
    perCopy: d.copies ? part(areas[i]) / d.copies : 0
  }));
  return {
    total,
    perPage: pages ? total / pages : 0,
    usedPct,
    wastePct: 100 - usedPct,
    perte: total - problemRows.reduce((t, l) => t + l.total, 0),
    averagePerCopy: copies ? total / copies : 0,
    designs: problemRows
  };
}
