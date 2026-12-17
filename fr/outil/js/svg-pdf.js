import {t} from './i18n.js';
// SVG -> vector PDF operators, for a safe subset of SVG: shapes, paths, flat fills, strokes, simple opacity.
// As soon as something is not supported (gradient, text, filter, mask...), we say so and the caller keeps the
// raster image: never a wrong rendering.

/* ---------- matrices [a b c d e f]: x' = a x + c y + e, y' = b x + d y + f ---------- */
const ID = [1, 0, 0, 1, 0, 0];
const mul = (m, n) => [
  m[0] * n[0] + m[2] * n[1],
  m[1] * n[0] + m[3] * n[1],
  m[0] * n[2] + m[2] * n[3],
  m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4],
  m[1] * n[4] + m[3] * n[5] + m[5]
]; // applies n first, then m
const apply = (m, x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
const roundCoord = v => Math.round(v * 1e6) / 1e6 + 0;
const nb = v => {
  const s = (+v.toFixed(3)).toString();
  return s === '-0' ? '0' : s;
};

/**
 * PDF "cm" matrix: SVG space (viewBox) -> PDF points, for a design placed on the page.
 * Same order as the exported pixels: stretched to w x h, mirrored, rotated 90 degrees clockwise, then moved to
 * (x, y); the PDF y axis points up.
 */
export function pdfMatrix({vb, w, h, x, y, rot, mirror, pageH, dpi}) {
  let m = [w / vb[2], 0, 0, h / vb[3], (-vb[0] * w) / vb[2], (-vb[1] * h) / vb[3]];
  if (mirror) m = mul([-1, 0, 0, 1, w, 0], m);
  if (rot) m = mul([0, 1, -1, 0, h, 0], m);
  m = mul([1, 0, 0, 1, x, y], m);
  const k = 72 / dpi;
  return mul([k, 0, 0, -k, 0, pageH * k], m).map(roundCoord);
}

/* ---------- minimal XML ---------- */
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

/* ---------- values ---------- */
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
  if (s.includes('%')) refuse(t('svgPdf.percentage'));
  const n = parseFloat(s);
  return Number.isFinite(n) ? n : 0;
};
const rgb = c => c.map(nb).join(' ');

/** Matrix of a rotation by a[0] degrees, around (a[1], a[2]) when given. */
function rotationMatrix(a) {
  const angle = ((a[0] || 0) * Math.PI) / 180,
    c = Math.cos(angle),
    s = Math.sin(angle),
    rotation = [c, s, -s, c, 0, 0];
  if (a.length < 3) return rotation;
  return mul(mul([1, 0, 0, 1, a[1], a[2]], rotation), [1, 0, 0, 1, -a[1], -a[2]]);
}

/** Matrix of one SVG transform function, e.g. `translate(5 3)`. */
function transformMatrix(name, a) {
  const radians = degrees => ((degrees || 0) * Math.PI) / 180;
  switch (name) {
    case 'matrix':
      return a.length === 6 ? a : refuse(t('svgPdf.badTransform'));
    case 'translate':
      return [1, 0, 0, 1, a[0] || 0, a[1] || 0];
    case 'scale':
      return [a[0], 0, 0, a.length > 1 ? a[1] : a[0], 0, 0];
    case 'rotate':
      return rotationMatrix(a);
    case 'skewX':
      return [1, 0, Math.tan(radians(a[0])), 1, 0, 0];
    default:
      return [1, Math.tan(radians(a[0])), 0, 1, 0, 0];
  }
}

function parseTransform(text) {
  const re = /(matrix|translate|scale|rotate|skewX|skewY)\s*\(([^)]*)\)/g;
  let m = ID,
    found = 0,
    match;
  while ((match = re.exec(text))) {
    const args = match[2]
      .split(/[\s,]+/)
      .filter(Boolean)
      .map(Number);
    found++;
    if (args.some(x => !Number.isFinite(x))) refuse(t('svgPdf.badTransform'));
    m = mul(m, transformMatrix(match[1], args));
  }
  if (!found && String(text).trim()) refuse(t('svgPdf.badTransform'));
  return m;
}

/* ---------- paths: absolute segments M L C Z ---------- */

/** Center parameterisation of an SVG elliptical arc (SVG spec, appendix F.6.5). */
function arcCenter({x0, y0, rx, ry, phi, largeArc, sweep, x, y}) {
  rx = Math.abs(rx);
  ry = Math.abs(ry);
  const p = (phi * Math.PI) / 180,
    c = Math.cos(p),
    s = Math.sin(p),
    dx = (x0 - x) / 2,
    dy = (y0 - y) / 2,
    x1 = c * dx + s * dy,
    y1 = -s * dx + c * dy,
    lambda = (x1 * x1) / (rx * rx) + (y1 * y1) / (ry * ry);
  if (lambda > 1) {
    // radii too small to reach the end point: scale them up
    rx *= Math.sqrt(lambda);
    ry *= Math.sqrt(lambda);
  }
  const sign = largeArc === sweep ? -1 : 1,
    num = rx * rx * ry * ry - rx * rx * y1 * y1 - ry * ry * x1 * x1,
    den = rx * rx * y1 * y1 + ry * ry * x1 * x1,
    co = sign * Math.sqrt(Math.max(0, num / den)),
    cx1 = (co * rx * y1) / ry,
    cy1 = (-co * ry * x1) / rx,
    angle = (ux, uy, vx, vy) => Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy),
    start = angle(1, 0, (x1 - cx1) / rx, (y1 - cy1) / ry);
  let sweepAngle = angle((x1 - cx1) / rx, (y1 - cy1) / ry, (-x1 - cx1) / rx, (-y1 - cy1) / ry);
  if (!sweep && sweepAngle > 0) sweepAngle -= 2 * Math.PI;
  else if (sweep && sweepAngle < 0) sweepAngle += 2 * Math.PI;
  return {
    cx: c * cx1 - s * cy1 + (x0 + x) / 2,
    cy: s * cx1 + c * cy1 + (y0 + y) / 2,
    rx,
    ry,
    c,
    s,
    start,
    sweepAngle
  };
}

/** Approximates the arc with one cubic Bézier per quarter turn and appends them to `out`. */
function arcSegments({cx, cy, rx, ry, c, s, start, sweepAngle}, x, y, out) {
  const n = Math.ceil(Math.abs(sweepAngle) / (Math.PI / 2) - 1e-9),
    step = sweepAngle / n,
    k = (4 / 3) * Math.tan(step / 4),
    pointAt = angle => [
      cx + rx * Math.cos(angle) * c - ry * Math.sin(angle) * s,
      cy + rx * Math.cos(angle) * s + ry * Math.sin(angle) * c
    ],
    tangentAt = angle => {
      const [u, v] = [-rx * Math.sin(angle), ry * Math.cos(angle)];
      return [u * c - v * s, u * s + v * c];
    };
  for (let i = 0; i < n; i++) {
    const a1 = start + i * step,
      a2 = a1 + step,
      [p0x, p0y] = pointAt(a1),
      [p3x, p3y] = pointAt(a2),
      r1 = tangentAt(a1),
      r2 = tangentAt(a2),
      last = i === n - 1;
    out.push([
      'C',
      p0x + k * r1[0],
      p0y + k * r1[1],
      p3x - k * r2[0],
      p3y - k * r2[1],
      last ? x : p3x,
      last ? y : p3y
    ]);
  }
}

function arc(params, out) {
  const {x0, y0, rx, ry, x, y} = params;
  if (rx === 0 || ry === 0 || (x0 === x && y0 === y)) {
    out.push(['L', x, y]);
    return;
  }
  arcSegments(arcCenter(params), x, y, out);
}

/** Reads the path data string: separators, command letters, numbers and arc flags. */
class PathScanner {
  constructor(text) {
    this.text = String(text);
    this.at = 0;
  }
  skipSeparators() {
    while (this.at < this.text.length && /[\s,]/.test(this.text[this.at])) this.at++;
  }
  atEnd() {
    this.skipSeparators();
    return this.at >= this.text.length;
  }
  atCommand() {
    return /[a-zA-Z]/.test(this.text[this.at]);
  }
  command() {
    return this.text[this.at++];
  }
  /** True when another coordinate group follows the current command (implicit repetition). */
  hasMoreNumbers() {
    this.skipSeparators();
    return this.at < this.text.length && !this.atCommand();
  }
  number() {
    this.skipSeparators();
    const m = /^[-+]?(?:\d*\.\d+|\d+\.?)(?:[eE][-+]?\d+)?/.exec(this.text.slice(this.at));
    if (!m) refuse(t('svgPdf.badPath'));
    this.at += m[0].length;
    return parseFloat(m[0]);
  }
  flag() {
    this.skipSeparators();
    const c = this.text[this.at];
    if (c !== '0' && c !== '1') refuse(t('svgPdf.badPath'));
    this.at++;
    return +c;
  }
}

/**
 * Per-command readers. Each reads its coordinates from `scan` (relative ones start at `o`), appends absolute
 * segments to `out` and updates the pen state `st`: current point, subpath start, last cubic / quadratic control.
 */
const PATH_HANDLERS = {
  M(scan, st, o, out) {
    st.cx = o.x + scan.number();
    st.cy = o.y + scan.number();
    st.sx = st.cx;
    st.sy = st.cy;
    out.push(['M', st.cx, st.cy]);
    st.cubicControl = st.quadControl = null;
  },
  L(scan, st, o, out) {
    st.cx = o.x + scan.number();
    st.cy = o.y + scan.number();
    out.push(['L', st.cx, st.cy]);
    st.cubicControl = st.quadControl = null;
  },
  H(scan, st, o, out) {
    st.cx = o.x + scan.number();
    out.push(['L', st.cx, st.cy]);
    st.cubicControl = st.quadControl = null;
  },
  V(scan, st, o, out) {
    st.cy = o.y + scan.number();
    out.push(['L', st.cx, st.cy]);
    st.cubicControl = st.quadControl = null;
  },
  C(scan, st, o, out) {
    const point = () => [o.x + scan.number(), o.y + scan.number()],
      [a, b] = point(),
      [c2, d2] = point(),
      [x, y] = point();
    out.push(['C', a, b, c2, d2, x, y]);
    Object.assign(st, {cx: x, cy: y, cubicControl: [c2, d2], quadControl: null});
  },
  S(scan, st, o, out) {
    const point = () => [o.x + scan.number(), o.y + scan.number()],
      [c2, d2] = point(),
      [x, y] = point(),
      reflected = st.cubicControl
        ? [2 * st.cx - st.cubicControl[0], 2 * st.cy - st.cubicControl[1]]
        : [st.cx, st.cy];
    out.push(['C', reflected[0], reflected[1], c2, d2, x, y]);
    Object.assign(st, {cx: x, cy: y, cubicControl: [c2, d2], quadControl: null});
  },
  Q(scan, st, o, out) {
    const point = () => [o.x + scan.number(), o.y + scan.number()],
      control = point();
    quadratic(control, point(), st, out);
  },
  T(scan, st, o, out) {
    const control = st.quadControl
      ? [2 * st.cx - st.quadControl[0], 2 * st.cy - st.quadControl[1]]
      : [st.cx, st.cy];
    quadratic(control, [o.x + scan.number(), o.y + scan.number()], st, out);
  },
  A(scan, st, o, out) {
    const rx = scan.number(),
      ry = scan.number(),
      phi = scan.number(),
      largeArc = scan.flag(),
      sweep = scan.flag(),
      x = o.x + scan.number(),
      y = o.y + scan.number();
    arc({x0: st.cx, y0: st.cy, rx, ry, phi, largeArc, sweep, x, y}, out);
    Object.assign(st, {cx: x, cy: y, cubicControl: null, quadControl: null});
  }
};

/** Appends a quadratic Bézier (as the equivalent cubic) from the current point to `end`. */
function quadratic([qx, qy], [x, y], st, out) {
  const {cx, cy} = st;
  out.push([
    'C',
    cx + (2 / 3) * (qx - cx),
    cy + (2 / 3) * (qy - cy),
    x + (2 / 3) * (qx - x),
    y + (2 / 3) * (qy - y),
    x,
    y
  ]);
  Object.assign(st, {cx: x, cy: y, quadControl: [qx, qy], cubicControl: null});
}

const ORIGIN = {x: 0, y: 0};

function convertPath(d) {
  const scan = new PathScanner(d),
    out = [],
    st = {cx: 0, cy: 0, sx: 0, sy: 0, cubicControl: null, quadControl: null};
  let cmd = '',
    isFirst = true;
  while (!scan.atEnd()) {
    if (scan.atCommand()) cmd = scan.command();
    else if (!cmd) refuse(t('svgPdf.badPath'));
    const relative = cmd === cmd.toLowerCase();
    let command = cmd.toUpperCase();
    if (!'MLHVCSQTAZ'.includes(command)) refuse(t('svgPdf.pathCommand', {cmd}));
    if (command === 'Z') {
      out.push(['Z']);
      Object.assign(st, {cx: st.sx, cy: st.sy, cubicControl: null, quadControl: null});
      cmd = ''; // numbers after a closepath have no command to belong to
      continue;
    }
    if (isFirst && command !== 'M') refuse(t('svgPdf.badPath'));
    isFirst = false;
    do {
      // relative coordinates start from the current point, at every segment
      PATH_HANDLERS[command](scan, st, relative ? {x: st.cx, y: st.cy} : ORIGIN, out);
      if (command === 'M') command = 'L'; // extra pairs after a moveto are implicit lineto
    } while (scan.hasMoreNumbers());
  }
  return out;
}

/** Bézier circle constant: control-point distance for a quarter turn of a unit circle. */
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

/* ---------- tree walk ---------- */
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

/** Merges the element's own presentation attributes and style="" into the inherited properties. */
function resolveStyle(el, parent) {
  const p = {...parent};
  for (const k of INHERITED_PROPS) if (el.attrs[k] !== undefined) p[k] = el.attrs[k];
  if (!el.attrs.style) return p;
  for (const decl of el.attrs.style.split(';')) {
    const j = decl.indexOf(':');
    if (j <= 0) continue;
    const k = decl.slice(0, j).trim().toLowerCase(),
      v = decl.slice(j + 1).trim();
    if (INHERITED_PROPS.includes(k)) p[k] = v;
    else if (k === 'opacity' || k === 'display' || k in UNSUPPORTED_ATTRIBUTE_KEYS) el.attrs[k] = v;
  }
  return p;
}
const countShapes = el => {
  let n = SHAPE_TAGS.has(el.tag) ? 1 : 0;
  for (const e of el.children) n += countShapes(e);
  return n;
};

/** True when the element (and its subtree) is to be skipped; throws when it cannot be converted. */
function shouldSkip(el, root) {
  const tag = el.tag,
    isForeign = e => IGNORED_TAGS.has(e.tag) || e.tag.includes(':');
  if (isForeign(el)) return true;
  if (tag === 'defs') {
    if (countShapes(el) || el.children.some(e => !isForeign(e))) refuse(t('svgPdf.defsContent'));
    return true;
  }
  if (tag !== 'svg' && tag !== 'g' && !SHAPE_TAGS.has(tag)) refuse(t('svgPdf.tag', {tag}));
  if (tag === 'svg' && el !== root) refuse(t('svgPdf.nestedSvg'));
  return false;
}

/** Refuses filters, masks and clip paths, whether set as an attribute or through style="". */
function rejectUnsupportedAttributes(el) {
  for (const [attribute, messageKey] of Object.entries(UNSUPPORTED_ATTRIBUTE_KEYS)) {
    if (el.attrs[attribute] !== undefined && el.attrs[attribute] !== 'none') refuse(t(messageKey));
  }
}

/** The element's own `opacity` (0-1, default 1). */
function ownOpacity(el) {
  const opacity = el.attrs.opacity !== undefined ? Math.min(1, Math.max(0, parseFloat(el.attrs.opacity))) : 1;
  if (!(opacity >= 0)) refuse(t('svgPdf.badOpacity'));
  return opacity;
}

/** Segments of one shape element, in SVG space. */
function shapeSegments(tag, a) {
  const length = key => parseLength(a[key] || 0);
  switch (tag) {
    case 'path':
      return convertPath(a.d || '');
    case 'rect':
      return rectangle(
        length('x'),
        length('y'),
        length('width'),
        length('height'),
        length('rx'),
        length('ry')
      );
    case 'circle':
      return ellipse(length('cx'), length('cy'), length('r'), length('r'));
    case 'ellipse':
      return ellipse(length('cx'), length('cy'), length('rx'), length('ry'));
    case 'line':
      return [
        ['M', length('x1'), length('y1')],
        ['L', length('x2'), length('y2')]
      ];
    default: {
      const segments = points(a.points || '');
      if (tag === 'polygon') segments.push(['Z']);
      return segments;
    }
  }
}

/** True when nothing visible would be drawn (no segments, or a round / rectangular shape with no size). */
function isEmptyShape(tag, a, segments) {
  const sized = tag === 'rect' || tag === 'circle' || tag === 'ellipse';
  return !segments.length || (sized && !(parseLength(a.width || a.r || a.rx || 1) > 0));
}

/** Fill and stroke colours of a shape (null = not painted). Lines are never filled; the default fill is black. */
function paintColors(tag, p) {
  return {
    fill: tag === 'line' ? null : color(p.fill !== undefined ? p.fill : 'black'),
    stroke: p.stroke !== undefined ? color(p.stroke) : null
  };
}

/** Opacity of one paint as a whole percentage: inherited opacity x the paint's own `*-opacity`. */
const opacityPercent = (opacity, own) =>
  Math.round(opacity * (own !== undefined ? parseFloat(own) : 1) * 100);

/** Dash pattern operator (scaled by k), or nothing when the dash array is absent or unusable. */
function dashOps(p, k) {
  const raw = p['stroke-dasharray'],
    dash =
      raw && raw !== 'none'
        ? String(raw)
            .split(/[\s,]+/)
            .filter(Boolean)
            .map(Number)
        : [];
  if (!(dash.length && dash.every(x => x >= 0) && dash.some(x => x > 0))) return [];
  return [
    '[' + dash.map(x => nb(x * k)).join(' ') + '] ' + nb((parseFloat(p['stroke-dashoffset']) || 0) * k) + ' d'
  ];
}

/** Stroke colour, width (scaled by the matrix), caps, joins, miter limit and dashes. */
function strokeOps(p, stroke, m) {
  const k = Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2])),
    width = (p['stroke-width'] !== undefined ? parseLength(p['stroke-width']) : 1) * k,
    ops = [
      rgb(stroke) + ' RG',
      nb(width) + ' w',
      ({butt: 0, round: 1, square: 2}[p['stroke-linecap']] || 0) + ' J',
      ({miter: 0, round: 1, bevel: 2}[p['stroke-linejoin']] || 0) + ' j'
    ];
  if (p['stroke-miterlimit'] !== undefined)
    ops.push(nb(Math.max(1, parseFloat(p['stroke-miterlimit']) || 4)) + ' M');
  return ops.concat(dashOps(p, k));
}

/** Path construction operators, transformed by m. */
function pathOps(segments, m) {
  return segments.map(s => {
    if (s[0] === 'Z') return 'h';
    if (s[0] === 'C')
      return (
        [apply(m, s[1], s[2]), apply(m, s[3], s[4]), apply(m, s[5], s[6])].flat().map(nb).join(' ') + ' c'
      );
    const [x, y] = apply(m, s[1], s[2]);
    return nb(x) + ' ' + nb(y) + ' ' + (s[0] === 'M' ? 'm' : 'l');
  });
}

/** Graphics-state operator for non-opaque paints; registers the opacity pair in `alphas`. */
function opacityOps({fill, stroke}, p, opacity, alphas) {
  const fa = fill ? opacityPercent(opacity, p['fill-opacity']) : 100,
    sa = stroke ? opacityPercent(opacity, p['stroke-opacity']) : 100;
  if (fa === 100 && sa === 100) return [];
  alphas.set(fa + '_' + sa, [fa, sa]);
  return [`/G${fa}_${sa} gs`];
}

/** PDF operators for one shape element, or null when nothing is drawn. */
function shapeOps(el, m, p, opacity, alphas) {
  const {tag, attrs} = el,
    segments = shapeSegments(tag, attrs);
  if (isEmptyShape(tag, attrs, segments)) return null;
  const paints = paintColors(tag, p),
    {fill, stroke} = paints;
  if (!fill && !stroke) return null;
  return [
    'q',
    ...opacityOps(paints, p, opacity, alphas),
    ...(fill ? [rgb(fill) + ' rg'] : []),
    ...(stroke ? strokeOps(p, stroke, m) : []),
    ...pathOps(segments, m),
    paintOperator(fill, stroke, p['fill-rule'] === 'evenodd'),
    'Q'
  ].join('\n');
}

/** Walks one element: groups pass their transform, style and opacity down; shapes append their operators. */
function drawElement(el, ctm, parent, inheritedOpacity, ctx) {
  if (shouldSkip(el, ctx.root)) return;
  const p = resolveStyle(el, parent); // also reads style="" (display, opacity, filter, mask, clip-path)
  rejectUnsupportedAttributes(el);
  if (String(el.attrs.display || '').trim() === 'none') return;
  const opacity = ownOpacity(el),
    m = el.attrs.transform ? mul(ctm, parseTransform(el.attrs.transform)) : ctm;
  if (SHAPE_TAGS.has(el.tag)) {
    const ops = shapeOps(el, m, p, inheritedOpacity * opacity, ctx.alphas);
    if (ops) ctx.ops.push(ops);
    return;
  }
  if (opacity < 1 && countShapes(el) > 1) refuse(t('svgPdf.groupOpacity'));
  for (const child of el.children) drawElement(child, m, p, inheritedOpacity * opacity, ctx);
}

/**
 * @param text SVG source
 * @returns {{ok:true, ops:string, alphas:number[][]}|{ok:false, reason:string}} ops are in SVG space (y down), to be
 *   placed with pdfMatrix; alphas are [fill %, stroke %] pairs to declare as graphics states /G<fill>_<stroke>.
 */
export function convertSvgToPdf(text) {
  try {
    const root = parseSvgText(String(text));
    if (!root) refuse(t('source.svgUnreadableShort'));
    const ctx = {root, ops: [], alphas: new Map()};
    drawElement(root, ID, {}, 1, ctx);
    return {ok: true, ops: ctx.ops.join('\n'), alphas: [...ctx.alphas.values()]};
  } catch (e) {
    if (e instanceof UnsupportedSvgError) return {ok: false, reason: e.message};
    return {ok: false, reason: t('svgPdf.notConverted', {e: (e && e.message) || e})};
  }
}
