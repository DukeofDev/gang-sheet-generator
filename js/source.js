// Une image importée (navigateur) : détourage, vectorisation, et rendu à la taille exacte demandée.
import {flood, autoMask, erode, buildCutData, alphaMask} from './mask.js';
import {svgInfo, traceRgba} from './vector.js';
import {canvas, trimmed, resize, putRgba, renderSvg, trimSvg, nextId} from './canvas.js';
import {withDpi} from './png.js';
import {DPI} from './units.js';

const MAXWORK = 3000;

function makeWork(bmp) {
  const k = Math.min(1, MAXWORK / Math.max(bmp.width, bmp.height));
  const W = Math.max(1, Math.round(bmp.width * k)), H = Math.max(1, Math.round(bmp.height * k));
  const c = canvas(W, H), g = c.getContext('2d', {willReadFrequently: true});
  g.imageSmoothingQuality = 'high'; g.drawImage(bmp, 0, 0, W, H);
  const d = g.getImageData(0, 0, W, H).data;
  let clear = 0; for (let i = 3; i < d.length; i += 4) if (d[i] < 16) clear++;
  return {W, H, d, bmp, clearRatio: clear / (W * H)};
}

export class Source {
  constructor(blob, name) {
    this.id = nextId(); this.blob = blob; this.name = name; this.kind = 'raster';
    this.wk = null; this.mask = null; this.undo = []; this.manual = 0; this.maskVer = 0;
    this.fullC = null; this.eroCache = null; this.cutCache = {};
    this.rmbg = false; this.tol = 25; this.shrink = 0; this.contig = true; this.trim = true;
    this.traced = null; this.usesvg = false; this.vopts = {ncol: 16, prec: 'norm', noise: 2};
    this.svgRaw = null; this.vec = null; this.canvas = null; this.ratio = 1; this.srcPx = 0; this.version = 0;
    this.onChange = () => {};
    this._up = null;
  }

  /** Lit le fichier. Renvoie la source, ou lance une erreur si le fichier est illisible. */
  static async fromFile(file) {
    const name = (file.name || 'design').replace(/\.[^.]+$/, '');
    const s = new Source(file, name);
    if (file.type === 'image/svg+xml' || /\.svg$/i.test(file.name || '')) {
      const text = await file.text(), vb = svgInfo(text);
      if (!vb) throw new Error('Ce SVG est illisible (il doit avoir une taille ou un viewBox).');
      s.kind = 'svg'; s.svgRaw = {text, vb, id: nextId()};
    } else {
      await s.ensureWork();
      s.rmbg = s.wk.clearRatio < 0.002;
      if (s.rmbg) s.initMask();
    }
    await s.prepare();
    return s;
  }

  async ensureWork() {
    if (this.kind !== 'raster' || this.wk) return;
    this.wk = makeWork(await createImageBitmap(this.blob));
    this.fullC = null; this.eroCache = null; this.cutCache = {};
  }
  /** Libère la mémoire du détourage quand le design n'est plus sélectionné. */
  release() {
    if (!this.wk) return;
    try { this.wk.bmp.close(); } catch { /* déjà fermé */ }
    this.wk = null; this.fullC = null; this.eroCache = null; this.cutCache = {};
  }

  tolDist() { return this.tol * 1.8; }
  erodedMask() {
    const key = this.maskVer + '|' + this.shrink;
    if (!this.eroCache || this.eroCache.key !== key) this.eroCache = {key, m: this.shrink > 0 ? erode(this.mask, this.wk.W, this.wk.H, this.shrink) : this.mask};
    return this.eroCache.m;
  }
  cutCanvas(soft) {
    const key = this.maskVer + '|' + this.shrink + '|' + soft, e = this.cutCache[soft];
    if (!e || e.key !== key) this.cutCache[soft] = {key, c: putRgba(buildCutData(this.wk, this.erodedMask(), soft), this.wk.W, this.wk.H)};
    return this.cutCache[soft].c;
  }
  fullCanvas() {
    if (!this.fullC) { this.fullC = canvas(this.wk.bmp.width, this.wk.bmp.height); this.fullC.getContext('2d').drawImage(this.wk.bmp, 0, 0); }
    return this.fullC;
  }
  makeCanvas() {
    const c = this.rmbg && this.mask ? this.cutCanvas(true) : this.fullCanvas();
    return this.trim ? trimmed(c) : c;
  }
  effectiveMask() { return this.rmbg && this.mask ? this.erodedMask() : alphaMask(this.wk); }

  initMask() { this.mask = autoMask(this.wk, this.tolDist()); this.undo = []; this.manual = 0; }
  dropSvg() { this.traced = null; this.usesvg = false; }
  maskChanged() { this.maskVer++; this.dropSvg(); this.onChange(); }
  /** Retire ou restaure la zone de la même couleur autour du point (x, y) de l'image de travail. */
  touch(x, y, keep) {
    const {W, H, d} = this.wk;
    x = Math.min(W - 1, Math.max(0, x)); y = Math.min(H - 1, Math.max(0, y));
    const i = y * W + x, o = i * 4;
    if (d[o + 3] < 16) return;
    this.undo.push(this.mask.slice()); if (this.undo.length > 8) this.undo.shift();
    flood(this.wk, this.mask, [i], [d[o], d[o + 1], d[o + 2]], this.tolDist(), keep ? 1 : 0, this.contig);
    this.manual++; this.maskChanged();
  }
  undoLast() { if (!this.undo.length) return; this.mask = this.undo.pop(); this.manual = Math.max(0, this.manual - 1); this.maskChanged(); }

  /** Recalcule le résultat utilisable (SVG ou image) après un changement. */
  async prepare() {
    if (this.kind === 'svg') {
      this.vec = this.trim ? await trimSvg(this.svgRaw) : this.svgRaw; this.canvas = null;
    } else {
      this.canvas = this.makeCanvas(); this.vec = this.traced && this.usesvg ? this.traced : null;
    }
    const v = this.vec;
    this.ratio = v ? v.vb[2] / v.vb[3] : this.canvas.width / this.canvas.height;
    this.srcPx = v ? Infinity : this.canvas.width;
    this.version++; this._up = null; this._th = null;
  }

  /** Image w × h pixels exactement (le SVG est redessiné net à cette taille). */
  async upright(w, h) {
    const key = this.version + ':' + w + 'x' + h;
    if (this._up && this._up.key === key) return this._up.c;
    const c = this.vec ? await renderSvg(this.vec, w, h) : resize(this.canvas, w, h);
    this._up = {key, c};
    return c;
  }
  /** Petite image (côté long = size px) pour la liste des designs. */
  async thumb(size = 72) {
    if (this._th && this._th.v === this.version) return this._th.c;
    const w = Math.max(2, Math.round(this.ratio >= 1 ? size : size * this.ratio)), h = Math.max(2, Math.round(this.ratio >= 1 ? size / this.ratio : size));
    const c = await this.upright(w, h);
    this._th = {v: this.version, c};
    return c;
  }

  async vectorize(tracer, onStage) {
    await this.ensureWork();
    let c = trimmed(putRgba(buildCutData(this.wk, this.effectiveMask(), false), this.wk.W, this.wk.H));
    const L = Math.max(c.width, c.height), s = L < 900 ? Math.min(4, 1100 / L) : (L > 1500 ? 1500 / L : 1);
    if (s !== 1) c = resize(c, Math.max(1, Math.round(c.width * s)), Math.max(1, Math.round(c.height * s)));
    const id = c.getContext('2d', {willReadFrequently: true}).getImageData(0, 0, c.width, c.height);
    const r = await traceRgba(tracer, id, this.vopts, onStage);
    this.traced = {text: r.text, vb: [0, 0, r.W, r.H], id: nextId(), solid: true}; this.usesvg = true;
    await this.prepare();
    return r;
  }

  /** PNG détouré (300 DPI) de l'image actuelle. */
  async detouredPng() {
    await this.ensureWork();
    const c = this.makeCanvas(), blob = await new Promise(r => c.toBlob(r, 'image/png'));
    return {blob: withDpi(new Uint8Array(await blob.arrayBuffer()), DPI), w: c.width, h: c.height};
  }
}
