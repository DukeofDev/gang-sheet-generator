// Images pour l'annonce (navigateur) : couverture du pack, mockups t-shirt et mug. Tout est dessiné ici, rien n'est envoyé nulle part.
const TAILLE = 2000;

const canvas = (w, h) => {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
};
const jpeg = c =>
  new Promise((ok, ko) =>
    c.toBlob(b => (b ? ok(b) : ko(new Error('Image impossible à créer'))), 'image/jpeg', 0.9)
  );

/** Luminance moyenne (0 à 255) des pixels visibles d'un design : sert à choisir un t-shirt clair ou foncé. */
export function luminance(c) {
  const s = canvas(32, 32),
    g = s.getContext('2d', {willReadFrequently: true});
  g.drawImage(c, 0, 0, 32, 32);
  const d = g.getImageData(0, 0, 32, 32).data;
  let t = 0,
    n = 0;
  for (let i = 0; i < d.length; i += 4)
    if (d[i + 3] > 40) {
      t += 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
      n++;
    }
  return n ? t / n : 0;
}
/** Dessine c centré dans la boîte (x, y, w, h), en gardant ses proportions. */
function pose(g, c, x, y, w, h) {
  const k = Math.min(w / c.width, h / c.height),
    dw = c.width * k,
    dh = c.height * k;
  g.imageSmoothingQuality = 'high';
  g.drawImage(c, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
}
function fond(g, haut, bas) {
  const d = g.createLinearGradient(0, 0, 0, TAILLE);
  d.addColorStop(0, haut);
  d.addColorStop(1, bas);
  g.fillStyle = d;
  g.fillRect(0, 0, TAILLE, TAILLE);
}
function texteCentre(g, t, y, px, poids, couleur, maxW) {
  let taille = px;
  g.font = poids + ' ' + taille + 'px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
  while (g.measureText(t).width > maxW && taille > 40) {
    taille -= 4;
    g.font = poids + ' ' + taille + 'px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
  }
  g.fillStyle = couleur;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(t, TAILLE / 2, y);
}

/** Couverture : grille des designs, nom du pack et nombre de designs. designs : canvas (un par design, au plus 12 affichés). */
export function couverture(designs, {pack, n, usage, accent = '#2fd4a7'}) {
  const c = canvas(TAILLE, TAILLE),
    g = c.getContext('2d');
  fond(g, '#f7f7f5', '#e7e8e6');
  texteCentre(g, pack, 190, 150, 700, '#1a1d21', 1700);
  const montre = designs.slice(0, 12),
    cols = montre.length <= 4 ? 2 : montre.length <= 9 ? 3 : 4,
    rows = Math.ceil(montre.length / cols) || 1;
  const zone = {x: 150, y: 330, w: 1700, h: 1280},
    cell = Math.min(zone.w / cols, zone.h / rows),
    gap = 28;
  const gw = cell * cols,
    gh = cell * rows,
    ox = zone.x + (zone.w - gw) / 2,
    oy = zone.y + (zone.h - gh) / 2;
  montre.forEach((d, i) => {
    const cx = ox + (i % cols) * cell + gap / 2,
      cy = oy + Math.floor(i / cols) * cell + gap / 2,
      s = cell - gap;
    g.save();
    g.shadowColor = 'rgba(0,0,0,.12)';
    g.shadowBlur = 24;
    g.shadowOffsetY = 8;
    g.fillStyle = '#fff';
    g.beginPath();
    g.roundRect(cx, cy, s, s, 36);
    g.fill();
    g.restore();
    pose(g, d, cx + 24, cy + 24, s - 48, s - 48);
  });
  g.fillStyle = accent;
  g.beginPath();
  g.roundRect(150, 1690, 1700, 190, 95);
  g.fill();
  texteCentre(
    g,
    n + (n > 1 ? ' designs' : ' design') + ' · PNG transparent 300 DPI',
    1760,
    78,
    700,
    '#04271e',
    1500
  );
  texteCentre(g, usage, 1835, 56, 500, '#04271e', 1500);
  return c;
}

/** T-shirt : silhouette dessinée, clair ou foncé selon le design, design posé sur la poitrine. */
export function mockupTshirt(design) {
  const c = canvas(TAILLE, TAILLE),
    g = c.getContext('2d'),
    sombre = luminance(design) > 170;
  fond(g, sombre ? '#cfd3d8' : '#eceeee', sombre ? '#b7bcc3' : '#d9dcdd');
  const coul = sombre ? '#262a31' : '#fbfbfa',
    ombre = sombre ? '#14161a' : '#dcdedc';
  const P = new Path2D();
  P.moveTo(720, 260);
  P.quadraticCurveTo(1000, 420, 1280, 260);
  P.lineTo(1590, 340);
  P.lineTo(1880, 640);
  P.lineTo(1650, 800);
  P.lineTo(1520, 690);
  P.lineTo(1520, 1780);
  P.quadraticCurveTo(1000, 1830, 480, 1780);
  P.lineTo(480, 690);
  P.lineTo(350, 800);
  P.lineTo(120, 640);
  P.lineTo(410, 340);
  P.closePath();
  g.save();
  g.shadowColor = 'rgba(0,0,0,.25)';
  g.shadowBlur = 50;
  g.shadowOffsetY = 24;
  g.fillStyle = coul;
  g.fill(P);
  g.restore();
  g.strokeStyle = ombre;
  g.lineWidth = 6;
  g.stroke(P);
  g.fillStyle = ombre;
  g.beginPath();
  g.moveTo(720, 260);
  g.quadraticCurveTo(1000, 470, 1280, 260);
  g.quadraticCurveTo(1000, 380, 720, 260);
  g.fill();
  const d = g.createLinearGradient(480, 0, 1520, 0);
  d.addColorStop(0, 'rgba(0,0,0,.10)');
  d.addColorStop(0.18, 'rgba(0,0,0,0)');
  d.addColorStop(0.82, 'rgba(0,0,0,0)');
  d.addColorStop(1, 'rgba(0,0,0,.10)');
  g.fillStyle = d;
  g.fill(P);
  pose(g, design, 680, 640, 640, 760);
  return c;
}

/** Mug : corps cylindrique avec anse, design centré sur le côté (légère courbure par ombrage). */
export function mockupMug(design) {
  const c = canvas(TAILLE, TAILLE),
    g = c.getContext('2d');
  fond(g, '#eef0f1', '#d6d9db');
  g.save();
  g.fillStyle = 'rgba(0,0,0,.14)';
  g.filter = 'blur(26px)';
  g.beginPath();
  g.ellipse(960, 1640, 560, 70, 0, 0, 7);
  g.fill();
  g.restore();
  g.strokeStyle = '#f4f5f5';
  g.lineWidth = 120;
  g.beginPath();
  g.ellipse(1500, 1000, 230, 300, 0, -1.55, 1.55);
  g.stroke();
  g.strokeStyle = '#d4d7d9';
  g.lineWidth = 8;
  g.beginPath();
  g.ellipse(1500, 1000, 290, 360, 0, -1.55, 1.55);
  g.stroke();
  const x = 400,
    y = 520,
    w = 1120,
    h = 1100;
  const corps = g.createLinearGradient(x, 0, x + w, 0);
  corps.addColorStop(0, '#d5d8da');
  corps.addColorStop(0.2, '#ffffff');
  corps.addColorStop(0.55, '#fbfbfb');
  corps.addColorStop(1, '#c9cdd0');
  g.fillStyle = corps;
  g.beginPath();
  g.roundRect(x, y, w, h, 60);
  g.fill();
  g.fillStyle = '#e9ebec';
  g.beginPath();
  g.ellipse(x + w / 2, y, w / 2, 60, 0, 0, 7);
  g.fill();
  pose(g, design, x + 170, y + 190, w - 340, h - 380);
  const voile = g.createLinearGradient(x, 0, x + w, 0);
  voile.addColorStop(0, 'rgba(0,0,0,.28)');
  voile.addColorStop(0.22, 'rgba(0,0,0,0)');
  voile.addColorStop(0.6, 'rgba(255,255,255,.05)');
  voile.addColorStop(1, 'rgba(0,0,0,.34)');
  g.fillStyle = voile;
  g.beginPath();
  g.roundRect(x, y, w, h, 60);
  g.fill();
  return c;
}

/** Les trois images JPG de l'annonce. designs : canvas non miroir, dans l'ordre du pack. */
export async function creerImages(designs, opts, cede = async () => {}) {
  if (!designs.length) return [];
  const premier = designs[0],
    sortie = [];
  for (const [genre, dessiner] of [
    ['couverture', () => couverture(designs, opts)],
    ['tshirt', () => mockupTshirt(premier)],
    ['mug', () => mockupMug(premier)]
  ]) {
    await cede();
    sortie.push({genre, blob: await jpeg(dessiner())}); // une image à la fois : le fil principal respire entre les trois
  }
  return sortie;
}
