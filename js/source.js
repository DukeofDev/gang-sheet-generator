// Une image importée (navigateur) : détourage, vectorisation, et rendu à la taille exacte demandée.
import {t} from './i18n.js';
import {enhance} from './enhance.js';
import {flood, autoMask, erode, buildCutData, alphaMask} from './mask.js';
import {svgInfo, traceRgba} from './vector.js';
import {canvas, trimmed, resize, putRgba, renderSvg, trimSvg, nextId, bumpId} from './canvas.js';
import {History} from './history.js';
import {stroke} from './brush.js';
import {rleDecode} from './maskrle.js';
import {upgradeSourceRecord} from './legacy.js';
import {PRESETS} from './vectorpresets.js';
import {withDpi} from './png.js';
import {DPI} from './units.js';
import {analyze, applyAlphaThreshold, removeIsolated} from './preflight.js';
import {fnv1a, grayOf, dhash} from './dedupe.js';

const MAXWORK = 3000;
/** Laisse le navigateur répondre au toucher entre deux gros calculs (un import de 60 images ne doit pas figer l'écran). */
const yieldToBrowser = () => new Promise(r => setTimeout(r, 0));

function makeWork(bmp) {
  const k = Math.min(1, MAXWORK / Math.max(bmp.width, bmp.height));
  const W = Math.max(1, Math.round(bmp.width * k)),
    H = Math.max(1, Math.round(bmp.height * k));
  const c = canvas(W, H),
    g = c.getContext('2d', {willReadFrequently: true});
  g.imageSmoothingQuality = 'high';
  g.drawImage(bmp, 0, 0, W, H);
  const d = g.getImageData(0, 0, W, H).data;
  let clear = 0;
  for (let i = 3; i < d.length; i += 4) if (d[i] < 16) clear++;
  return {W, H, d, bmp, clearRatio: clear / (W * H)};
}

/** Scale applied before tracing: small images are enlarged (up to 4x), very large ones reduced to 1500 px. */
function traceScale(longSide) {
  if (longSide < 900) return Math.min(4, 1100 / longSide);
  return longSide > 1500 ? 1500 / longSide : 1;
}
export class Source {
  /** Exécuteur des calculs lourds (Worker), posé par l'application : async (type, charge) → résultat. */
  static runner = null;
  constructor(blob, name) {
    this.id = nextId();
    this.blob = blob;
    this.name = name;
    this.kind = 'raster';
    this.wk = null;
    this.mask = null;
    this.history = new History(40);
    this.manual = 0;
    this.maskVersion = 0;
    this.lock = null;
    this.fullC = null;
    this.eroCache = null;
    this.cutCache = {};
    this.rmbg = false;
    this.tol = 25;
    this.shrink = 0;
    this.contig = true;
    this.trim = true;
    this.feather = 1;
    this.traced = null;
    this.useSvg = false;
    this.fixAlphaThreshold = false;
    this.fixDust = false;
    this.fixDenoise = 0;
    this.fixSharpen = 0;
    this.vectorOptions = {
      ncol: PRESETS.logo.ncol,
      simp: PRESETS.logo.simp,
      minArea: PRESETS.logo.minArea,
      noise: PRESETS.logo.noise
    };
    this.opaqueBackground = undefined;
    this.empty = false;
    this._sig = null;
    this.svgRaw = null;
    this.vec = null;
    this.canvas = null;
    this.ratio = 1;
    this.srcPx = 0;
    this.version = 0;
    this.onChange = () => {};
    this._up = null;
  }

  /** Lit le fichier. Renvoie la source, ou lance une erreur si le fichier est illisible. */
  static async fromFile(file) {
    const name = (file.name || 'design').replace(/\.[^.]+$/, '');
    const s = new Source(file, name);
    if (file.type === 'image/svg+xml' || /\.svg$/i.test(file.name || '')) {
      const text = await file.text(),
        vb = svgInfo(text);
      if (!vb) throw new Error(t('source.svgUnreadable'));
      s.kind = 'svg';
      s.svgRaw = {text, vb, id: nextId()};
    } else {
      if (/jpe?g|webp/.test(file.type) || /\.(jpe?g|webp)$/i.test(file.name || ''))
        s.vectorOptions = {
          ncol: PRESETS.photo.ncol,
          simp: PRESETS.photo.simp,
          minArea: PRESETS.photo.minArea,
          noise: PRESETS.photo.noise
        };
      await s.ensureWork();
      await yieldToBrowser();
      s.rmbg = s.wk.clearRatio < 0.002;
      if (s.rmbg) {
        s.initMask();
        await yieldToBrowser();
      }
    }
    await s.prepare();
    return s;
  }

  /** Recrée une image depuis un enregistrement de la sauvegarde automatique. */
  static async fromRecord(storedRecord) {
    const r = upgradeSourceRecord(storedRecord);
    const s = new Source(r.blob, r.name);
    s.id = r.id;
    bumpId(r.id);
    s.kind = r.kind;
    Object.assign(s, {
      rmbg: r.rmbg,
      tol: r.tol,
      shrink: r.shrink,
      contig: r.contig,
      trim: r.trim,
      feather: r.feather ?? 1,
      useSvg: r.useSvg,
      manual: r.manual || 0,
      fixAlphaThreshold: !!r.fixAlphaThreshold,
      fixDust: !!r.fixDust,
      fixDenoise: [0, 1, 2].includes(r.fixDenoise) ? r.fixDenoise : 0,
      fixSharpen: [0, 1, 2].includes(r.fixSharpen) ? r.fixSharpen : 0
    });
    s.vectorOptions = {...s.vectorOptions, ...r.vectorOptions};
    s.traced = r.traced ? {...r.traced} : null;
    if (r.kind === 'svg') {
      const text = await r.blob.text(),
        vb = svgInfo(text);
      if (!vb) throw new Error(t('source.svgUnreadableShort'));
      s.svgRaw = {text, vb, id: nextId()};
    } else {
      await s.ensureWork();
      const n = s.wk.W * s.wk.H;
      if (r.maskRuns && r.maskRuns.reduce((sum, v) => sum + v, 0) === n) s.mask = rleDecode(r.maskRuns, n);
      else if (s.rmbg) {
        s.initMask();
        s.manual = 0;
      }
    }
    await s.prepare();
    return s;
  }

  async ensureWork() {
    if (this.kind !== 'raster' || this.wk) return;
    let bmp;
    try {
      bmp = await createImageBitmap(this.blob);
    } catch {
      throw new Error(t('source.imageUnreadable'));
    }
    this.wk = makeWork(bmp);
    if (this.opaqueBackground === undefined) this.opaqueBackground = this.wk.clearRatio < 0.002;
    this.fullC = null;
    this.eroCache = null;
    this.cutCache = {};
  }
  /** Libère la mémoire du détourage quand le design n'est plus sélectionné. */
  release() {
    if (!this.wk) return;
    try {
      this.wk.bmp.close();
    } catch {
      /* déjà fermé */
    }
    this.wk = null;
    this.fullC = null;
    this.eroCache = null;
    this.cutCache = {};
    this.lock = null;
  }

  tolDist() {
    return this.tol * 1.8;
  }
  erodedMask() {
    const key = this.maskVersion + '|' + this.shrink;
    if (!this.eroCache || this.eroCache.key !== key)
      this.eroCache = {
        key,
        m: this.shrink > 0 ? erode(this.mask, this.wk.W, this.wk.H, this.shrink) : this.mask
      };
    return this.eroCache.m;
  }
  cutCanvas(soft) {
    const f = soft ? this.feather : 0,
      key = this.maskVersion + '|' + this.shrink + '|' + f,
      e = this.cutCache[soft];
    if (!e || e.key !== key)
      this.cutCache[soft] = {
        key,
        c: putRgba(buildCutData(this.wk, this.erodedMask(), f), this.wk.W, this.wk.H)
      };
    return this.cutCache[soft].c;
  }
  fullCanvas() {
    if (!this.fullC) {
      this.fullC = canvas(this.wk.bmp.width, this.wk.bmp.height);
      this.fullC.getContext('2d').drawImage(this.wk.bmp, 0, 0);
    }
    return this.fullC;
  }
  makeCanvas() {
    const c = this.rmbg && this.mask ? this.cutCanvas(true) : this.fullCanvas();
    return this.trim ? trimmed(c) : c;
  }
  effectiveMask() {
    return this.rmbg && this.mask ? this.erodedMask() : alphaMask(this.wk);
  }

  initMask() {
    this.mask = autoMask(this.wk, this.tolDist());
    this.history.clear();
    this.manual = 0;
  }
  dropSvg() {
    this.traced = null;
    this.useSvg = false;
  }
  maskChanged() {
    this.maskVersion++;
    this.dropSvg();
    this.onChange();
  }
  /** Retire ou restaure la zone de la même couleur autour du point (x, y) de l'image de travail. */
  touch(x, y, keep) {
    const {W, H, d} = this.wk;
    x = Math.min(W - 1, Math.max(0, x));
    y = Math.min(H - 1, Math.max(0, y));
    const i = y * W + x,
      o = i * 4;
    if (d[o + 3] < 16) return;
    this.history.record(this.mask);
    flood(this.wk, this.mask, {
      seeds: [i],
      ref: [d[o], d[o + 1], d[o + 2]],
      tol: this.tolDist(),
      value: keep ? 1 : 0,
      contig: this.contig
    });
    this.manual++;
    this.maskChanged();
  }
  undoLast() {
    const m = this.history.undo(this.mask);
    if (m) {
      this.mask = m;
      this.manual = Math.max(0, this.manual - 1);
      this.maskChanged();
    }
  }
  redoLast() {
    const m = this.history.redo(this.mask);
    if (m) {
      this.mask = m;
      this.manual++;
      this.maskChanged();
    }
  }

  /* Pinceau : un trait = une seule étape d'historique. */
  beginStroke() {
    this.history.record(this.mask);
    this._stroked = false;
  }
  /** Peint de (x0,y0) à (x1,y1) en pixels de l'image de travail ; erase = gomme, sinon pinceau de restauration. */
  strokeTo(x0, y0, x1, y1, radius, erase) {
    if (!this.lock) {
      const d = this.wk.d;
      this.lock = new Uint8Array(this.wk.W * this.wk.H);
      for (let i = 0; i < this.lock.length; i++) if (d[i * 4 + 3] < 16) this.lock[i] = 1;
    }
    if (
      stroke(this.mask, {
        W: this.wk.W,
        H: this.wk.H,
        x0,
        y0,
        x1,
        y1,
        r: radius,
        value: erase ? 0 : 1,
        lock: this.lock
      })
    ) {
      this.maskVersion++;
      this._stroked = true;
    }
  }
  /** Fin du trait : si rien n'a changé on retire l'étape d'historique, sinon on met tout à jour. */
  endStroke() {
    if (!this._stroked) {
      this.history.dropLast();
      return;
    }
    this.manual++;
    this.maskChanged();
  }

  /** Recalcule le résultat utilisable (SVG ou image) après un changement. */
  async prepare() {
    if (this.kind === 'svg') {
      this.vec = this.trim ? await trimSvg(this.svgRaw) : this.svgRaw;
      this.canvas = null;
    } else {
      this.canvas = this.makeCanvas();
      this.vec = this.traced && this.useSvg ? this.traced : null;
    }
    const v = this.vec;
    this.ratio = v ? v.vb[2] / v.vb[3] : this.canvas.width / this.canvas.height;
    this.srcPx = v ? Infinity : this.canvas.width;
    this.empty =
      this.kind !== 'svg' &&
      (this.rmbg && this.mask ? !this.mask.includes(1) : !!this.wk && this.wk.clearRatio > 0.999);
    this.version++;
    this._up = null;
    this._th = null;
  }

  /** Corrections d'impression choisies (seuil alpha, nettoyage) appliquées à une copie : l'original n'est jamais touché. */
  async fixPixels(c, w, h) {
    const g = c.getContext('2d', {willReadFrequently: true}),
      im = g.getImageData(0, 0, w, h);
    if (this.fixDenoise || this.fixSharpen) {
      // lourd : dans un Worker quand c'est possible
      const charge = {
        data: im.data,
        width: w,
        height: h,
        denoiseLevel: this.fixDenoise,
        sharpness: this.fixSharpen
      };
      const r = Source.runner ? await Source.runner('ameliorer', charge) : enhance(im.data, w, h, charge);
      if (r !== im.data) im.data.set(r);
    }
    if (this.fixAlphaThreshold) applyAlphaThreshold(im.data, 128);
    if (this.fixDust) removeIsolated(im.data, w, h);
    const out = canvas(w, h);
    out.getContext('2d').putImageData(im, 0, 0);
    return out;
  }
  /** Résultat du préflight pour cette image à ce DPI (null pour un SVG ou une image géante). Calcul mis en cache. */
  preflight(dpi) {
    if (this.kind === 'svg' || this.vec || !this.canvas) return null;
    const {width: w, height: h} = this.canvas;
    if (w * h > 12_000_000) return null;
    const bucket = Math.max(25, Math.round(dpi / 25) * 25),
      key = this.version + ':' + bucket;
    if (this._pf && this._pf.key === key) return this._pf.res;
    const d = this.canvas.getContext('2d', {willReadFrequently: true}).getImageData(0, 0, w, h).data;
    const res = analyze(d, w, h, {dpi: bucket});
    this._pf = {key, res};
    return res;
  }
  preflightReady(dpi) {
    const b = Math.max(25, Math.round(dpi / 25) * 25);
    return !!this._pf && this._pf.key === this.version + ':' + b;
  }
  /** Image w × h pixels exactement (le SVG est redessiné net à cette taille). */
  async upright(w, h) {
    const key = this.version + ':' + w + 'x' + h;
    if (this._up && this._up.key === key) return this._up.c;
    let c = this.vec ? await renderSvg(this.vec, w, h) : resize(this.canvas, w, h);
    if (!this.vec && (this.fixAlphaThreshold || this.fixDust || this.fixDenoise || this.fixSharpen))
      c = await this.fixPixels(c, w, h);
    this._up = {key, c};
    return c;
  }
  /** Petite image (côté long = size px) pour la liste des designs. */
  async thumb(size = 72) {
    if (this._th && this._th.v === this.version) return this._th.c;
    const w = Math.max(2, Math.round(this.ratio >= 1 ? size : size * this.ratio)),
      h = Math.max(2, Math.round(this.ratio >= 1 ? size / this.ratio : size));
    const c = await this.upright(w, h);
    this._th = {v: this.version, c};
    return c;
  }

  /** État du fond pour « À fixProblem » : 'transparent', 'opaque' (à détourer) ou 'removed' (cutout active). */
  backgroundState() {
    if (this.kind === 'svg') return 'transparent';
    if (this.rmbg) return 'removed';
    return this.opaqueBackground ? 'opaque' : 'transparent';
  }

  /** Empreintes pour repérer les doublons : exacte (octets du fichier) et visuelle (64 bits). Calculées une seule fois. */
  async signature() {
    if (this._sig) return this._sig;
    const exact = fnv1a(new Uint8Array(await this.blob.arrayBuffer()));
    let dh = null;
    try {
      const c = await this.thumb(64),
        d = c.getContext('2d').getImageData(0, 0, c.width, c.height);
      dh = dhash(grayOf(d.data, c.width, c.height), c.width, c.height);
    } catch {
      /* image sans empreinte visuelle : seul le doublon exact sera repéré */
    }
    this._sig = {exact, dh};
    return this._sig;
  }

  /** Détourage automatique calculé par `runner(wk, tol)` (par exemple dans un Worker) ; ignoré si l'image a changé entre-temps. */
  async initMaskAsync(runner) {
    const wk = this.wk,
      m = await runner({d: wk.d, W: wk.W, H: wk.H}, this.tolDist());
    if (this.wk !== wk) return false;
    this.mask = m;
    this.history.clear();
    this.manual = 0;
    return true;
  }

  /** @param runner (facultatif) async (img, opts, onStage) → même résultat que traceRgba, pour tourner hors du fil principal */
  async vectorize(tracer, onStage, runner) {
    await this.ensureWork();
    let c = trimmed(putRgba(buildCutData(this.wk, this.effectiveMask(), false), this.wk.W, this.wk.H));
    const L = Math.max(c.width, c.height),
      s = traceScale(L);
    if (s !== 1) c = resize(c, Math.max(1, Math.round(c.width * s)), Math.max(1, Math.round(c.height * s)));
    const id = c.getContext('2d', {willReadFrequently: true}).getImageData(0, 0, c.width, c.height);
    const r = runner
      ? await runner({data: id.data, width: id.width, height: id.height}, this.vectorOptions, onStage)
      : await traceRgba(tracer, id, this.vectorOptions, onStage);
    this.traced = {text: r.text, vb: [0, 0, r.W, r.H], id: nextId(), solid: true, shapes: r.shapes};
    this.useSvg = true;
    await this.prepare();
    return r;
  }

  /** PNG détouré (300 DPI) de l'image actuelle. */
  async cutoutPng() {
    await this.ensureWork();
    const c = this.makeCanvas(),
      blob = await new Promise(r => c.toBlob(r, 'image/png'));
    return {blob: withDpi(new Uint8Array(await blob.arrayBuffer()), DPI), w: c.width, h: c.height};
  }
}
