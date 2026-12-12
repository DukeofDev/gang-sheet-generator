import {t} from './i18n.js';
// Images pour l'annonce (navigateur) : couverture du pack, mockups t-shirt et mug. Tout est dessiné ici, rien n'est envoyé nulle part.
const CANVAS_SIZE = 2000;

const canvas = (w, h) => {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
};
const jpeg = c =>
  new Promise((ok, ko) =>
    c.toBlob(b => (b ? ok(b) : ko(new Error(t('mockups.cannotCreateImage')))), 'image/jpeg', 0.9)
  );

/** Luminance moyenne (0 à 255) des pixels visibles d'un design : sert à choisir un t-shirt clair ou foncé. */
export function luminance(c) {
  const s = canvas(32, 32),
    g = s.getContext('2d', {willReadFrequently: true});
  g.drawImage(c, 0, 0, 32, 32);
  const d = g.getImageData(0, 0, 32, 32).data;
  let sum = 0,
    n = 0;
  for (let i = 0; i < d.length; i += 4)
    if (d[i + 3] > 40) {
      sum += 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
      n++;
    }
  return n ? sum / n : 0;
}
/** Dessine c centré dans la boîte (x, y, w, h), en gardant ses proportions. */
function drawPlaced(g, c, x, y, w, h) {
  const k = Math.min(w / c.width, h / c.height),
    dw = c.width * k,
    dh = c.height * k;
  g.imageSmoothingQuality = 'high';
  g.drawImage(c, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
}
function background(g, top, bottom) {
  const d = g.createLinearGradient(0, 0, 0, CANVAS_SIZE);
  d.addColorStop(0, top);
  d.addColorStop(1, bottom);
  g.fillStyle = d;
  g.fillRect(0, 0, CANVAS_SIZE, CANVAS_SIZE);
}
function drawCenteredText(g, text, {y, px, weight, color, maxW}) {
  let size = px;
  g.font = weight + ' ' + size + 'px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
  while (g.measureText(text).width > maxW && size > 40) {
    size -= 4;
    g.font = weight + ' ' + size + 'px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
  }
  g.fillStyle = color;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, CANVAS_SIZE / 2, y);
}

/** Number of columns of the cover grid for the given number of designs. */
function gridColumns(count) {
  if (count <= 4) return 2;
  return count <= 9 ? 3 : 4;
}
/** Couverture : grille des designs, nom du pack et nombre de designs. designs : canvas (un par design, au plus 12 affichés). */
export function cover(designs, {pack, n, usage, accent = '#2fd4a7'}) {
  const c = canvas(CANVAS_SIZE, CANVAS_SIZE),
    g = c.getContext('2d');
  background(g, '#f7f7f5', '#e7e8e6');
  drawCenteredText(g, pack, {y: 190, px: 150, weight: 700, color: '#1a1d21', maxW: 1700});
  const shown = designs.slice(0, 12),
    cols = gridColumns(shown.length),
    rows = Math.ceil(shown.length / cols) || 1;
  const zone = {x: 150, y: 330, w: 1700, h: 1280},
    cell = Math.min(zone.w / cols, zone.h / rows),
    gap = 28;
  const gw = cell * cols,
    gh = cell * rows,
    ox = zone.x + (zone.w - gw) / 2,
    oy = zone.y + (zone.h - gh) / 2;
  shown.forEach((d, i) => {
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
    drawPlaced(g, d, cx + 24, cy + 24, s - 48, s - 48);
  });
  g.fillStyle = accent;
  g.beginPath();
  g.roundRect(150, 1690, 1700, 190, 95);
  g.fill();
  drawCenteredText(g, t('mockups.footer', {designs: t('count.designs', {count: n})}), {
    y: 1760,
    px: 78,
    weight: 700,
    color: '#04271e',
    maxW: 1500
  });
  drawCenteredText(g, usage, {y: 1835, px: 56, weight: 500, color: '#04271e', maxW: 1500});
  return c;
}

/** T-shirt : silhouette dessinée, clair ou foncé selon le design, design posé sur la poitrine. */
function mockupTshirt(design) {
  const c = canvas(CANVAS_SIZE, CANVAS_SIZE),
    g = c.getContext('2d'),
    dark = luminance(design) > 170;
  background(g, dark ? '#cfd3d8' : '#eceeee', dark ? '#b7bcc3' : '#d9dcdd');
  const tone = dark ? '#262a31' : '#fbfbfa',
    shadow = dark ? '#14161a' : '#dcdedc';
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
  g.fillStyle = tone;
  g.fill(P);
  g.restore();
  g.strokeStyle = shadow;
  g.lineWidth = 6;
  g.stroke(P);
  g.fillStyle = shadow;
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
  drawPlaced(g, design, 680, 640, 640, 760);
  return c;
}

/** Mug : corps cylindrique avec anse, design centré sur le côté (légère courbure par ombrage). */
function mockupMug(design) {
  const c = canvas(CANVAS_SIZE, CANVAS_SIZE),
    g = c.getContext('2d');
  background(g, '#eef0f1', '#d6d9db');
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
  const body = g.createLinearGradient(x, 0, x + w, 0);
  body.addColorStop(0, '#d5d8da');
  body.addColorStop(0.2, '#ffffff');
  body.addColorStop(0.55, '#fbfbfb');
  body.addColorStop(1, '#c9cdd0');
  g.fillStyle = body;
  g.beginPath();
  g.roundRect(x, y, w, h, 60);
  g.fill();
  g.fillStyle = '#e9ebec';
  g.beginPath();
  g.ellipse(x + w / 2, y, w / 2, 60, 0, 0, 7);
  g.fill();
  drawPlaced(g, design, x + 170, y + 190, w - 340, h - 380);
  const veil = g.createLinearGradient(x, 0, x + w, 0);
  veil.addColorStop(0, 'rgba(0,0,0,.28)');
  veil.addColorStop(0.22, 'rgba(0,0,0,0)');
  veil.addColorStop(0.6, 'rgba(255,255,255,.05)');
  veil.addColorStop(1, 'rgba(0,0,0,.34)');
  g.fillStyle = veil;
  g.beginPath();
  g.roundRect(x, y, w, h, 60);
  g.fill();
  return c;
}

/** Les trois images JPG de l'annonce. designs : canvas non miroir, dans l'ordre du pack. */
export async function createMockupImages(designs, opts, yieldNow = async () => {}) {
  if (!designs.length) return [];
  const first = designs[0],
    results = [];
  for (const [mockupKind, draw] of [
    ['couverture', () => cover(designs, opts)],
    ['tshirt', () => mockupTshirt(first)],
    ['mug', () => mockupMug(first)]
  ]) {
    await yieldNow();
    results.push({mockupKind, blob: await jpeg(draw())}); // une image à la fois : le fil principal respire entre les trois
  }
  return results;
}
