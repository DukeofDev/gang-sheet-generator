import {t} from './i18n.js';
// SVG → opérateurs PDF vectoriels, pour un sous-ensemble sûr du SVG : formes, chemins, aplats, contours, opacité simple.
// Dès qu'une chose n'est pas gérée (dégradé, texte, filtre, masque…), on le dit et l'appelant garde l'image : jamais un rendu faux.

/* ---------- matrices [a b c d e f] : x' = a x + c y + e, y' = b x + d y + f ---------- */
const ID = [1, 0, 0, 1, 0, 0];
const mul = (m, n) => [
  m[0] * n[0] + m[2] * n[1],
  m[1] * n[0] + m[3] * n[1],
  m[0] * n[2] + m[2] * n[3],
  m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4],
  m[1] * n[4] + m[3] * n[5] + m[5]
]; // d'abord n, puis m
const apply = (m, x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
const roundCoord = v => Math.round(v * 1e6) / 1e6 + 0;
const nb = v => {
  const s = (+v.toFixed(3)).toString();
  return s === '-0' ? '0' : s;
};

/**
 * Matrice « cm » du PDF : espace du SVG (viewBox) → points PDF, pour un design posé sur la page.
 * Même ordre que les pixels exportés : étiré sur w × h, miroir, puis rotation de 90° horaire, puis position (x, y) ; l'axe y du PDF monte.
 */
export function pdfMatrix({vb, w, h, x, y, rot, mirror, pageH, dpi}) {
  let m = [w / vb[2], 0, 0, h / vb[3], (-vb[0] * w) / vb[2], (-vb[1] * h) / vb[3]];
  if (mirror) m = mul([-1, 0, 0, 1, w, 0], m);
  if (rot) m = mul([0, 1, -1, 0, h, 0], m);
  m = mul([1, 0, 0, 1, x, y], m);
  const k = 72 / dpi;
  return mul([k, 0, 0, -k, 0, pageH * k], m).map(roundCoord);
}

/* ---------- XML minimal ---------- */
function parseSvgText(text) {
  const re =
    /<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<!\[CDATA\[[\s\S]*?\]\]>|<!DOCTYPE[^>]*>|<(\/?)([\w:.-]+)((?:\s+[\w:.-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>/g;
  const rootNode = {tag: '#', attrs: {}, children: []},
    nodeStack = [rootNode];
  let m;
  while ((m = re.exec(text))) {
    if (!m[2]) continue;
    if (m[1]) {
      if (nodeStack.length > 1) nodeStack.pop();
      continue;
    }
    const attrs = {},
      ra = /([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
    let a;
    while ((a = ra.exec(m[3]))) attrs[a[1]] = a[2] !== undefined ? a[2] : a[3];
    const el = {tag: m[2].toLowerCase(), attrs, children: []};
    nodeStack[nodeStack.length - 1].children.push(el);
    if (!m[4]) nodeStack.push(el);
  }
  return rootNode.children.find(e => e.tag === 'svg') || null;
}

/* ---------- valeurs ---------- */
class UnsupportedSvgError extends Error {}
const refuse = reason => {
  throw new UnsupportedSvgError(reason);
};
const NAMED_COLORS = {
  black: [0, 0, 0],
  white: [1, 1, 1],
  red: [1, 0, 0],
  lime: [0, 1, 0],
  green: [0, 0.502, 0],
  blue: [0, 0, 1],
  yellow: [1, 1, 0],
  cyan: [0, 1, 1],
  aqua: [0, 1, 1],
  magenta: [1, 0, 1],
  fuchsia: [1, 0, 1],
  gray: [0.502, 0.502, 0.502],
  grey: [0.502, 0.502, 0.502],
  silver: [0.753, 0.753, 0.753],
  maroon: [0.502, 0, 0],
  olive: [0.502, 0.502, 0],
  purple: [0.502, 0, 0.502],
  teal: [0, 0.502, 0.502],
  navy: [0, 0, 0.502],
  orange: [1, 0.647, 0],
  pink: [1, 0.753, 0.796],
  brown: [0.647, 0.165, 0.165],
  gold: [1, 0.843, 0]
};
function color(v) {
  v = String(v).trim().toLowerCase();
  if (v === 'none' || v === 'transparent') return null;
  if (v.includes('url(')) refuse(t('svgPdf.gradientOrPattern'));
  let m = /^#([0-9a-f]{3})$/.exec(v);
  if (m) return [...m[1]].map(c => parseInt(c + c, 16) / 255);
  if ((m = /^#([0-9a-f]{6})$/.exec(v))) return [0, 2, 4].map(i => parseInt(m[1].slice(i, i + 2), 16) / 255);
  if ((m = /^rgb\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*\)$/.exec(v)))
    return [m[1], m[2], m[3]].map(c => Math.min(255, +c) / 255);
  if (NAMED_COLORS[v]) return NAMED_COLORS[v];
  return refuse(t('svgPdf.unsupportedColor', {v}));
}
const parseLength = v => {
  const s = String(v).trim();
  if (s.includes('%')) refuse('pourcentage');
  const n = parseFloat(s);
  return Number.isFinite(n) ? n : 0;
};
const rgb = c => c.map(nb).join(' ');

function parseTransform(text) {
  let m = ID;
  const re = /(matrix|translate|scale|rotate|skewX|skewY)\s*\(([^)]*)\)/g;
  let r,
    vu = 0;
  while ((r = re.exec(text))) {
    const a = r[2]
      .split(/[\s,]+/)
      .filter(Boolean)
      .map(Number);
    vu++;
    if (a.some(x => !Number.isFinite(x))) refuse(t('svgPdf.badTransform'));
    let n;
    switch (r[1]) {
      case 'matrix':
        n = a.length === 6 ? a : refuse(t('svgPdf.badTransform'));
        break;
      case 'translate':
        n = [1, 0, 0, 1, a[0] || 0, a[1] || 0];
        break;
      case 'scale':
        n = [a[0], 0, 0, a.length > 1 ? a[1] : a[0], 0, 0];
        break;
      case 'rotate': {
        const q = ((a[0] || 0) * Math.PI) / 180,
          c = Math.cos(q),
          s = Math.sin(q);
        n = [c, s, -s, c, 0, 0];
        if (a.length >= 3) n = mul(mul([1, 0, 0, 1, a[1], a[2]], n), [1, 0, 0, 1, -a[1], -a[2]]);
        break;
      }
      case 'skewX':
        n = [1, 0, Math.tan(((a[0] || 0) * Math.PI) / 180), 1, 0, 0];
        break;
      default:
        n = [1, Math.tan(((a[0] || 0) * Math.PI) / 180), 0, 1, 0, 0];
    }
    m = mul(m, n);
  }
  if (!vu && String(text).trim()) refuse(t('svgPdf.badTransform'));
  return m;
}

/* ---------- chemins : segments absolus M L C Z ---------- */
function arc({x0, y0, rx, ry, phi, largeArc, sweep, x, y}, out) {
  if (rx === 0 || ry === 0 || (x0 === x && y0 === y)) {
    out.push(['L', x, y]);
    return;
  }
  rx = Math.abs(rx);
  ry = Math.abs(ry);
  const p = (phi * Math.PI) / 180,
    c = Math.cos(p),
    s = Math.sin(p);
  const dx = (x0 - x) / 2,
    dy = (y0 - y) / 2,
    x1 = c * dx + s * dy,
    y1 = -s * dx + c * dy,
    lam = (x1 * x1) / (rx * rx) + (y1 * y1) / (ry * ry);
  if (lam > 1) {
    const q = Math.sqrt(lam);
    rx *= q;
    ry *= q;
  }
  const sg = largeArc === sweep ? -1 : 1,
    num = rx * rx * ry * ry - rx * rx * y1 * y1 - ry * ry * x1 * x1,
    den = rx * rx * y1 * y1 + ry * ry * x1 * x1;
  const co = sg * Math.sqrt(Math.max(0, num / den)),
    cx1 = (co * rx * y1) / ry,
    cy1 = (-co * ry * x1) / rx;
  const cx = c * cx1 - s * cy1 + (x0 + x) / 2,
    cy = s * cx1 + c * cy1 + (y0 + y) / 2;
  const ang = (ux, uy, vx, vy) => Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);
  const t1 = ang(1, 0, (x1 - cx1) / rx, (y1 - cy1) / ry);
  let dt = ang((x1 - cx1) / rx, (y1 - cy1) / ry, (-x1 - cx1) / rx, (-y1 - cy1) / ry);
  if (!sweep && dt > 0) dt -= 2 * Math.PI;
  else if (sweep && dt < 0) dt += 2 * Math.PI;
  const n = Math.ceil(Math.abs(dt) / (Math.PI / 2) - 1e-9),
    d = dt / n,
    k = (4 / 3) * Math.tan(d / 4);
  for (let i = 0; i < n; i++) {
    const a1 = t1 + i * d,
      a2 = a1 + d,
      pt = (angle, u, v) => [
        cx + rx * Math.cos(angle) * c - ry * Math.sin(angle) * s + u,
        cy + rx * Math.cos(angle) * s + ry * Math.sin(angle) * c + v
      ];
    const e1 = [-rx * Math.sin(a1), ry * Math.cos(a1)],
      e2 = [-rx * Math.sin(a2), ry * Math.cos(a2)];
    const rot = v => [v[0] * c - v[1] * s, v[0] * s + v[1] * c],
      [p0x, p0y] = pt(a1, 0, 0),
      [p3x, p3y] = pt(a2, 0, 0),
      r1 = rot(e1),
      r2 = rot(e2);
    out.push([
      'C',
      p0x + k * r1[0],
      p0y + k * r1[1],
      p3x - k * r2[0],
      p3y - k * r2[1],
      i === n - 1 ? x : p3x,
      i === n - 1 ? y : p3y
    ]);
  }
}
function convertPath(d) {
  const s = String(d);
  let i = 0;
  const out = [];
  const white = () => {
    while (i < s.length && /[\s,]/.test(s[i])) i++;
  };
  const num = () => {
    white();
    const m = /^[-+]?(?:\d*\.\d+|\d+\.?)(?:[eE][-+]?\d+)?/.exec(s.slice(i));
    if (!m) refuse(t('svgPdf.badPath'));
    i += m[0].length;
    return parseFloat(m[0]);
  };
  const readArcFlag = () => {
    white();
    if (s[i] !== '0' && s[i] !== '1') refuse(t('svgPdf.badPath'));
    return +s[i++];
  };
  const suite = () => {
    white();
    return i < s.length && !/[a-zA-Z]/.test(s[i]);
  };
  let cx = 0,
    cy = 0,
    sx = 0,
    sy = 0,
    cmd = '',
    pc = null,
    pq = null,
    isFirst = true;
  while (true) {
    white();
    if (i >= s.length) break;
    if (/[a-zA-Z]/.test(s[i])) cmd = s[i++];
    else if (!cmd) refuse(t('svgPdf.badPath'));
    const rel = cmd === cmd.toLowerCase();
    let C = cmd.toUpperCase();
    if (!'MLHVCSQTAZ'.includes(C)) refuse(t('svgPdf.pathCommand', {cmd}));
    if (C === 'Z') {
      out.push(['Z']);
      cx = sx;
      cy = sy;
      pc = pq = null;
      cmd = 'Z';
      continue;
    }
    if (isFirst && C !== 'M') refuse(t('svgPdf.badPath'));
    isFirst = false;
    do {
      const ox = rel ? cx : 0,
        oy = rel ? cy : 0; // les coordonnées relatives partent du point courant, à chaque segment
      if (C === 'M') {
        cx = ox + num();
        cy = oy + num();
        sx = cx;
        sy = cy;
        out.push(['M', cx, cy]);
        C = 'L';
        pc = pq = null;
      } else if (C === 'L') {
        cx = ox + num();
        cy = oy + num();
        out.push(['L', cx, cy]);
        pc = pq = null;
      } else if (C === 'H') {
        cx = ox + num();
        out.push(['L', cx, cy]);
        pc = pq = null;
      } else if (C === 'V') {
        cy = oy + num();
        out.push(['L', cx, cy]);
        pc = pq = null;
      } else if (C === 'C') {
        const a = ox + num(),
          b = oy + num(),
          c2 = ox + num(),
          d2 = oy + num(),
          x = ox + num(),
          y = oy + num();
        out.push(['C', a, b, c2, d2, x, y]);
        pc = [c2, d2];
        pq = null;
        cx = x;
        cy = y;
      } else if (C === 'S') {
        const c2 = ox + num(),
          d2 = oy + num(),
          x = ox + num(),
          y = oy + num(),
          a = pc ? 2 * cx - pc[0] : cx,
          b = pc ? 2 * cy - pc[1] : cy;
        out.push(['C', a, b, c2, d2, x, y]);
        pc = [c2, d2];
        pq = null;
        cx = x;
        cy = y;
      } else if (C === 'Q' || C === 'T') {
        let qx, qy;
        if (C === 'Q') {
          qx = ox + num();
          qy = oy + num();
        } else {
          qx = pq ? 2 * cx - pq[0] : cx;
          qy = pq ? 2 * cy - pq[1] : cy;
        }
        const x = ox + num(),
          y = oy + num();
        out.push([
          'C',
          cx + (2 / 3) * (qx - cx),
          cy + (2 / 3) * (qy - cy),
          x + (2 / 3) * (qx - x),
          y + (2 / 3) * (qy - y),
          x,
          y
        ]);
        pq = [qx, qy];
        pc = null;
        cx = x;
        cy = y;
      } else if (C === 'A') {
        const rx = num(),
          ry = num(),
          ph = num(),
          g = readArcFlag(),
          b = readArcFlag(),
          x = ox + num(),
          y = oy + num();
        arc({x0: cx, y0: cy, rx, ry, phi: ph, largeArc: g, sweep: b, x, y}, out);
        cx = x;
        cy = y;
        pc = pq = null;
      }
    } while (suite());
  }
  return out;
}
const K = 0.5522847498;
function ellipse(cx, cy, rx, ry) {
  return [
    ['M', cx + rx, cy],
    ['C', cx + rx, cy + K * ry, cx + K * rx, cy + ry, cx, cy + ry],
    ['C', cx - K * rx, cy + ry, cx - rx, cy + K * ry, cx - rx, cy],
    ['C', cx - rx, cy - K * ry, cx - K * rx, cy - ry, cx, cy - ry],
    ['C', cx + K * rx, cy - ry, cx + rx, cy - K * ry, cx + rx, cy],
    ['Z']
  ];
}
function rectangle(x, y, w, h, rx, ry) {
  if (!(rx > 0 || ry > 0)) return [['M', x, y], ['L', x + w, y], ['L', x + w, y + h], ['L', x, y + h], ['Z']];
  rx = Math.min(rx || ry, w / 2);
  ry = Math.min(ry || rx, h / 2);
  const a = K * rx,
    b = K * ry;
  return [
    ['M', x + rx, y],
    ['L', x + w - rx, y],
    ['C', x + w - rx + a, y, x + w, y + ry - b, x + w, y + ry],
    ['L', x + w, y + h - ry],
    ['C', x + w, y + h - ry + b, x + w - rx + a, y + h, x + w - rx, y + h],
    ['L', x + rx, y + h],
    ['C', x + rx - a, y + h, x, y + h - ry + b, x, y + h - ry],
    ['L', x, y + ry],
    ['C', x, y + ry - b, x + rx - a, y, x + rx, y],
    ['Z']
  ];
}
const points = p => {
  const a = String(p)
    .split(/[\s,]+/)
    .filter(Boolean)
    .map(Number);
  if (a.length < 4 || a.length % 2 || a.some(x => !Number.isFinite(x))) refuse(t('svgPdf.badPoints'));
  const o = [];
  for (let i = 0; i < a.length; i += 2) o.push([i ? 'L' : 'M', a[i], a[i + 1]]);
  return o;
};

/* ---------- parcours ---------- */
const INHERITED_PROPS = [
  'fill',
  'fill-opacity',
  'fill-rule',
  'stroke',
  'stroke-opacity',
  'stroke-width',
  'stroke-linecap',
  'stroke-linejoin',
  'stroke-miterlimit',
  'stroke-dasharray',
  'stroke-dashoffset'
];
const IGNORED_TAGS = new Set(['title', 'desc', 'metadata']);
/** Presentation attributes the vector PDF path refuses, with the message key shown for each. */
const UNSUPPORTED_ATTRIBUTE_KEYS = {
  filter: 'svgPdf.filter',
  mask: 'svgPdf.mask',
  'clip-path': 'svgPdf.clipPath'
};
/** PDF path-painting operator for the given fill / stroke / even-odd combination. */
function paintOperator(fill, stroke, evenOdd) {
  if (fill && stroke) return evenOdd ? 'B*' : 'B';
  if (fill) return evenOdd ? 'f*' : 'f';
  return 'S';
}
const SHAPE_TAGS = new Set(['path', 'rect', 'circle', 'ellipse', 'line', 'polyline', 'polygon']);

function resolveStyle(el, parent) {
  const p = {...parent};
  for (const k of INHERITED_PROPS) if (el.attrs[k] !== undefined) p[k] = el.attrs[k];
  if (el.attrs.style)
    for (const decl of el.attrs.style.split(';')) {
      const j = decl.indexOf(':');
      if (j > 0) {
        const k = decl.slice(0, j).trim().toLowerCase(),
          v = decl.slice(j + 1).trim();
        if (INHERITED_PROPS.includes(k)) p[k] = v;
        else if (k === 'opacity') el.attrs.opacity = v;
        else if (k === 'display') el.attrs.display = v;
        else if (/^(filter|mask|clip-path)$/.test(k)) el.attrs[k] = v;
      }
    }
  return p;
}
const countShapes = el => {
  let n = SHAPE_TAGS.has(el.tag) ? 1 : 0;
  for (const e of el.children) n += countShapes(e);
  return n;
};

/**
 * @param text SVG ; @param vb [x, y, w, h] du viewBox
 * @returns {{ok:true, ops:string, alphas:number[][]}|{ok:false, raison:string}} ops dans l'espace du SVG (y vers le bas), à placer avec matricePdf ;
 *   alphas : couples [remplissage %, contour %] à déclarer comme états graphiques /G<fill>_<stroke>.
 */
export function convertSvgToPdf(text) {
  try {
    const rootNode = parseSvgText(String(text));
    if (!rootNode) refuse(t('source.svgUnreadableShort'));
    const ops = [],
      alphas = new Map();
    const draw = (el, ctm, parent, opAnc) => {
      const tag = el.tag;
      if (IGNORED_TAGS.has(tag) || tag.includes(':')) return;
      if (tag === 'defs') {
        if (countShapes(el) || el.children.some(e => !IGNORED_TAGS.has(e.tag) && !e.tag.includes(':')))
          refuse(t('svgPdf.defsContent'));
        return;
      }
      if (tag !== 'svg' && tag !== 'g' && !SHAPE_TAGS.has(tag)) refuse(t('svgPdf.tag', {tag}));
      if (tag === 'svg' && el !== rootNode) refuse(t('svgPdf.nestedSvg'));
      for (const k of Object.keys(UNSUPPORTED_ATTRIBUTE_KEYS))
        if (el.attrs[k] !== undefined && el.attrs[k] !== 'none') refuse(t(UNSUPPORTED_ATTRIBUTE_KEYS[k]));
      const p = resolveStyle(el, parent); // lit aussi le style (display, opacity, filtres)
      if (String(el.attrs.display || '').trim() === 'none') return;
      const op = el.attrs.opacity !== undefined ? Math.min(1, Math.max(0, parseFloat(el.attrs.opacity))) : 1;
      if (!(op >= 0)) refuse(t('svgPdf.badOpacity'));
      const m = el.attrs.transform ? mul(ctm, parseTransform(el.attrs.transform)) : ctm;
      if (!SHAPE_TAGS.has(tag)) {
        if (op < 1 && countShapes(el) > 1) refuse(t('svgPdf.groupOpacity'));
        for (const e of el.children) draw(e, m, p, opAnc * op);
        return;
      }
      const a = el.attrs;
      let seg;
      if (tag === 'path') seg = convertPath(a.d || '');
      else if (tag === 'rect')
        seg = rectangle(
          parseLength(a.x || 0),
          parseLength(a.y || 0),
          parseLength(a.width || 0),
          parseLength(a.height || 0),
          parseLength(a.rx || 0),
          parseLength(a.ry || 0)
        );
      else if (tag === 'circle')
        seg = ellipse(
          parseLength(a.cx || 0),
          parseLength(a.cy || 0),
          parseLength(a.r || 0),
          parseLength(a.r || 0)
        );
      else if (tag === 'ellipse')
        seg = ellipse(
          parseLength(a.cx || 0),
          parseLength(a.cy || 0),
          parseLength(a.rx || 0),
          parseLength(a.ry || 0)
        );
      else if (tag === 'line')
        seg = [
          ['M', parseLength(a.x1 || 0), parseLength(a.y1 || 0)],
          ['L', parseLength(a.x2 || 0), parseLength(a.y2 || 0)]
        ];
      else {
        seg = points(a.points || '');
        if (tag === 'polygon') seg.push(['Z']);
      }
      if (
        !seg.length ||
        ((tag === 'rect' || tag === 'circle' || tag === 'ellipse') &&
          !(parseLength(a.width || a.r || a.rx || 1) > 0))
      )
        return;
      const fill = tag === 'line' ? null : color(p.fill !== undefined ? p.fill : 'black'),
        stroke = p.stroke !== undefined ? color(p.stroke) : null;
      if (!fill && !stroke) return;
      const fa = fill
          ? Math.round(
              opAnc * op * (p['fill-opacity'] !== undefined ? parseFloat(p['fill-opacity']) : 1) * 100
            )
          : 100,
        sa = stroke
          ? Math.round(
              opAnc * op * (p['stroke-opacity'] !== undefined ? parseFloat(p['stroke-opacity']) : 1) * 100
            )
          : 100;
      const L = [`q`];
      if (fa !== 100 || sa !== 100) {
        alphas.set(fa + '_' + sa, [fa, sa]);
        L.push(`/G${fa}_${sa} gs`);
      }
      if (fill) L.push(rgb(fill) + ' rg');
      if (stroke) {
        const det = Math.abs(m[0] * m[3] - m[1] * m[2]),
          w = (p['stroke-width'] !== undefined ? parseLength(p['stroke-width']) : 1) * Math.sqrt(det);
        L.push(
          rgb(stroke) + ' RG',
          nb(w) + ' w',
          ({butt: 0, round: 1, square: 2}[p['stroke-linecap']] || 0) + ' J',
          ({miter: 0, round: 1, bevel: 2}[p['stroke-linejoin']] || 0) + ' j'
        );
        if (p['stroke-miterlimit'] !== undefined)
          L.push(nb(Math.max(1, parseFloat(p['stroke-miterlimit']) || 4)) + ' M');
        const dash =
          p['stroke-dasharray'] && p['stroke-dasharray'] !== 'none'
            ? String(p['stroke-dasharray'])
                .split(/[\s,]+/)
                .filter(Boolean)
                .map(Number)
            : [];
        if (dash.length && dash.every(x => x >= 0) && dash.some(x => x > 0)) {
          const k = Math.sqrt(det);
          L.push(
            '[' +
              dash.map(x => nb(x * k)).join(' ') +
              '] ' +
              nb((parseFloat(p['stroke-dashoffset']) || 0) * k) +
              ' d'
          );
        }
      }
      for (const s of seg) {
        if (s[0] === 'Z') L.push('h');
        else if (s[0] === 'C') {
          const q = [apply(m, s[1], s[2]), apply(m, s[3], s[4]), apply(m, s[5], s[6])].flat();
          L.push(q.map(nb).join(' ') + ' c');
        } else {
          const q = apply(m, s[1], s[2]);
          L.push(nb(q[0]) + ' ' + nb(q[1]) + ' ' + (s[0] === 'M' ? 'm' : 'l'));
        }
      }
      const eo = p['fill-rule'] === 'evenodd';
      L.push(paintOperator(fill, stroke, eo), 'Q');
      ops.push(L.join('\n'));
    };
    draw(rootNode, ID, {}, 1);
    return {ok: true, ops: ops.join('\n'), alphas: [...alphas.values()]};
  } catch (e) {
    if (e instanceof UnsupportedSvgError) return {ok: false, reason: e.message};
    return {ok: false, reason: t('svgPdf.notConverted', {e: (e && e.message) || e})};
  }
}
