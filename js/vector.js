// Vectorisation : lecture / mise à la taille des SVG, palette, nettoyage du bruit, tracé.
// Aucune dépendance au navigateur (le traceur ImageTracer est passé en paramètre).
import {quantize, despeckle} from './despeckle.js';
import {simplifyParams} from './vectorpresets.js';

/** viewBox [x, y, largeur, hauteur] d'un texte SVG, ou null s'il est illisible. */
export function svgInfo(text) {
  const tag = /<svg\b[^>]*>/i.exec(String(text));
  if (!tag) return null;
  const attr = name => {
    const m = new RegExp('\\s' + name + '\\s*=\\s*("([^"]*)"|\'([^\']*)\')', 'i').exec(tag[0]);
    return m ? (m[2] !== undefined ? m[2] : m[3]) : null;
  };
  const vb = (attr('viewBox') || '')
    .trim()
    .split(/[\s,]+/)
    .map(Number);
  if (vb.length === 4 && vb.every(Number.isFinite) && vb[2] > 0 && vb[3] > 0) return vb;
  const w = parseFloat(attr('width')),
    h = parseFloat(attr('height'));
  return w > 0 && h > 0 ? [0, 0, w, h] : null;
}

/** Réécrit la balise <svg> pour que l'image mesure exactement w × h pixels (et remplisse tout le cadre). */
export function sizedSvg(v, w, h) {
  return v.text.replace(/<svg\b[^>]*>/i, tag => {
    tag = tag.replace(/\s(width|height|viewBox|preserveAspectRatio)\s*=\s*("[^"]*"|'[^']*')/gi, '');
    const ns = /\sxmlns\s*=/.test(tag) ? '' : ' xmlns="http://www.w3.org/2000/svg"';
    return tag.replace(
      /<svg\b/i,
      '<svg' +
        ns +
        ' width="' +
        w +
        '" height="' +
        h +
        '" viewBox="' +
        v.vb.join(' ') +
        '" preserveAspectRatio="none"'
    );
  });
}

/** Palette par coupe médiane : k couleurs [r,g,b] à partir d'une liste de points [r,g,b]. */
export function medianCut(pts, k) {
  const boxes = [pts];
  while (boxes.length < k) {
    let bi = -1,
      bs = 0,
      ax = 0;
    boxes.forEach((b, i) => {
      if (b.length < 2) return;
      const mn = [255, 255, 255],
        mx = [0, 0, 0];
      for (const p of b)
        for (let a = 0; a < 3; a++) {
          if (p[a] < mn[a]) mn[a] = p[a];
          if (p[a] > mx[a]) mx[a] = p[a];
        }
      for (let a = 0; a < 3; a++) {
        const s = (mx[a] - mn[a]) * Math.sqrt(b.length);
        if (s > bs) {
          bs = s;
          bi = i;
          ax = a;
        }
      }
    });
    if (bi < 0) break;
    const b = boxes[bi].sort((p, q) => p[ax] - q[ax]),
      mid = b.length >> 1;
    boxes.splice(bi, 1, b.slice(0, mid), b.slice(mid));
  }
  return boxes
    .filter(b => b.length)
    .map(b => {
      const s = [0, 0, 0];
      for (const p of b) {
        s[0] += p[0];
        s[1] += p[1];
        s[2] += p[2];
      }
      return [Math.round(s[0] / b.length), Math.round(s[1] / b.length), Math.round(s[2] / b.length)];
    });
}

/** Lissage qui garde les contours : chaque pixel prend la moyenne des voisins de couleur proche (efface le bruit JPG). */
export function denoise(d, W, H, r, sig, passes) {
  const lut = new Float32Array(3 * 255 * 255 + 1),
    inv = 1 / (2 * sig * sig);
  for (let k = 0; k < lut.length; k++) lut[k] = Math.exp(-k * inv);
  let src = d;
  for (let p = 0; p < passes; p++) {
    const out = new Uint8ClampedArray(d.length);
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        const o = (y * W + x) * 4;
        if (!src[o + 3]) continue;
        const r0 = src[o],
          g0 = src[o + 1],
          b0 = src[o + 2];
        let sr = 0,
          sg = 0,
          sb = 0,
          sw = 0;
        for (let yy = Math.max(0, y - r); yy <= Math.min(H - 1, y + r); yy++)
          for (let xx = Math.max(0, x - r); xx <= Math.min(W - 1, x + r); xx++) {
            const j = (yy * W + xx) * 4;
            if (!src[j + 3]) continue;
            const dr = src[j] - r0,
              dg = src[j + 1] - g0,
              db = src[j + 2] - b0,
              w = lut[dr * dr + dg * dg + db * db];
            sr += w * src[j];
            sg += w * src[j + 1];
            sb += w * src[j + 2];
            sw += w;
          }
        out[o] = sr / sw;
        out[o + 1] = sg / sw;
        out[o + 2] = sb / sw;
        out[o + 3] = 255;
      }
    src = out;
  }
  return src;
}

/**
 * Les formes tracées se touchent : à la réduction, les jointures deviennent un peu transparentes.
 * On rend opaque tout pixel dont les 8 voisins sont presque opaques (l'intérieur) et on garde l'adoucissement des vrais bords.
 */
export function solidify(d, W, H) {
  const fix = [];
  for (let y = 1; y < H - 1; y++)
    for (let x = 1; x < W - 1; x++) {
      const i = (y * W + x) * 4 + 3;
      if (
        d[i] < 255 &&
        d[i] >= 128 &&
        d[i - 4] >= 128 &&
        d[i + 4] >= 128 &&
        d[i - 4 * W] >= 128 &&
        d[i + 4 * W] >= 128 &&
        d[i - 4 * W - 4] >= 128 &&
        d[i - 4 * W + 4] >= 128 &&
        d[i + 4 * W - 4] >= 128 &&
        d[i + 4 * W + 4] >= 128
      )
        fix.push(i);
    }
  for (const i of fix) d[i] = 255;
}

const PRECISION = {soft: [2, 28], norm: [1, 14], fine: [0.5, 6]};
const tick = () => new Promise(r => setTimeout(r, 20));

/**
 * Trace une image RGBA en SVG.
 * @param tracer ImageTracer (global du navigateur)
 * @param img {data: RGBA, width, height} ; la transparence sert de masque (seuil à 50 %)
 * @param opts {ncol: nombre de couleurs, prec: 'soft'|'norm'|'fine' ou simp: 0-100 (simplification des tracés),
 *              noise: 0|1|2, minArea: ignorer les taches de moins de N pixels}
 * @returns {Promise<{text:string, W:number, H:number, shapes:number}>}
 */
export async function traceRgba(
  tracer,
  img,
  {ncol = 16, prec = 'norm', noise = 2, simp, minArea = 0} = {},
  onStage = () => {}
) {
  const W = img.width,
    H = img.height,
    d = new Uint8ClampedArray(img.data);
  const pts = [],
    step = Math.max(1, Math.floor(d.length / 4 / 30000));
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] >= 128) {
      d[i + 3] = 255;
      if ((i / 4) % step === 0) pts.push([d[i], d[i + 1], d[i + 2]]);
    } else {
      d[i] = d[i + 1] = d[i + 2] = d[i + 3] = 0;
    }
  }
  if (!pts.length) throw new Error('Il ne reste rien à vectoriser : le sujet est vide.');
  let data = d,
    pts2 = pts;
  if (noise) {
    onStage('Nettoyage du bruit…');
    await tick();
    data = denoise(d, W, H, noise, noise > 1 ? 42 : 26, noise > 1 ? 2 : 1);
    pts2 = [];
    for (let i = 0; i < data.length; i += 4)
      if (data[i + 3] && (i / 4) % step === 0) pts2.push([data[i], data[i + 1], data[i + 2]]);
  }
  const colors = medianCut(pts2, ncol),
    pal = [{r: 0, g: 0, b: 0, a: 0}].concat(colors.map(p => ({r: p[0], g: p[1], b: p[2], a: 255})));
  if (minArea > 1) {
    onStage('Suppression des petites formes…');
    await tick();
    const lab = quantize(data, W, H, colors);
    despeckle(lab, W, H, minArea);
    data = new Uint8ClampedArray(data.length);
    for (let i = 0; i < lab.length; i++)
      if (lab[i]) {
        const c = colors[lab[i] - 1];
        data[i * 4] = c[0];
        data[i * 4 + 1] = c[1];
        data[i * 4 + 2] = c[2];
        data[i * 4 + 3] = 255;
      }
  }
  const pr =
    simp !== undefined
      ? (q => [q.ltres, q.pathomit])(simplifyParams(simp))
      : PRECISION[prec] || PRECISION.norm;
  onStage('Vectorisation en cours…');
  await tick();
  const raw = tracer.imagedataToSVG(
    {width: W, height: H, data},
    {
      pal,
      ltres: pr[0],
      qtres: pr[0],
      pathomit: pr[1],
      colorquantcycles: 3,
      blurradius: 0,
      strokewidth: 1,
      roundcoords: 1,
      rightangleenhance: true,
      viewbox: false
    }
  );
  const inner = raw
    .slice(raw.indexOf('>') + 1, raw.lastIndexOf('</svg>'))
    .replace(/<path\b[^>]*\bopacity="0"[^>]*\/>/g, '')
    .replace(/ opacity="(?:0\.99\d*|1)"/g, '');
  const text =
    '<svg xmlns="http://www.w3.org/2000/svg" width="' +
    W +
    '" height="' +
    H +
    '" viewBox="0 0 ' +
    W +
    ' ' +
    H +
    '">' +
    inner +
    '</svg>';
  const shapes = (text.match(/<path\b/g) || []).length;
  if (!shapes) throw new Error('Aucune forme trouvée.');
  return {text, W, H, shapes};
}
