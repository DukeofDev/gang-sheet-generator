/* global ImageTracer */
// Interface : plusieurs designs sur une ou plusieurs feuilles, export PSD / PNG.
import {DPI, mmToPx, fmt, parseNum} from './units.js';
import {pack} from './packing.js';
import {planSheet} from './multipack.js';
import {dpiInfo} from './dpi.js';
import {
  slug,
  pngFileName,
  svgFileName,
  sheetFileName,
  mockupFileName,
  listingFileName
} from './file-names.js';
import {buildPSDAsync} from './psd.js';
import {encodePngRows} from './pngstream.js';
import {buildPdfRows} from './pdf.js';
import {outlinePx, parseColor} from './contour.js';
import {extractPolygons} from './cut-paths.js';
import {estimateExportMb, memoryLevel} from './memory.js';
import {convertSvgToPdf, pdfMatrix} from './svg-pdf.js';
import {buildZip} from './zip.js';
import {composeRow} from './compose.js';
import {PRESETS, presetById, customSheet, sheetPx as toPx} from './sheets.js';
import {Source} from './source.js';
import {openStore} from './idb.js';
import {Autosaver, packProject, packSource} from './project.js';
import {Library, versionName, copyName, TYPES} from './library.js';
import {packProjectFile, unpackProjectFile} from './project-file.js';
import {PRESETS as VECTOR_PRESETS, svgWarning} from './vectorpresets.js';
import {
  initUi,
  goTab,
  toast,
  buzz,
  openEditor as uiOpenEditor,
  closeEditor,
  makeSwipe,
  bindStepper,
  applyDefaults,
  syncControls,
  applyRecipeSettings,
  prefs
} from './ui.js';
import {initRecipes} from './recipes-ui.js';
import {initLot} from './bulk-ui.js';
import {
  heightIn,
  changeWidth,
  changeHeight,
  inchesPourDpi,
  isStretched,
  restoreOriginalProportions
} from './size.js';
import {zipContents} from './preparation.js';
import {listing} from './listing.js';
import {runTask, CancellationError} from './task-runner.js';
import {percent, progressLabel} from './progress.js';
import {budget} from './yielding.js';
import {proposeFill} from './fill-space.js';
import {snapshot, restore} from './bulk.js';
import {createMockupImages} from './mockups.js';
import {withDpi} from './png.js';
import {readZip, isZipImage} from './zipread.js';
import {cleanName, uniqueName} from './name-cleanup.js';
import {groupDuplicates} from './dedupe.js';
import {listProblems, summarizeProblems} from './problems.js';
import {maxInches} from './dpi.js';
import {previewSprites, entrySprites, entryRgba, planesOf, silhouetteMask} from './render.js';
import {chooseBestPlan} from './nesting.js';

const MAX_DESIGN_PX = 16e6; // limite des canvas des navigateurs mobiles
const $ = id => document.getElementById(id);
const num = id => parseNum($(id).value);
const entries = [];
let bib = null;
let sel = null,
  page = 0,
  plan = null,
  view = null,
  nextEntry = 1,
  timer = 0,
  srcTimer = 0,
  tolTimer = 0,
  upTok = 0;

/** Format de feuille choisi : {ok, w, h, id} (pouces) ou {ok:false, why}. */
function sheet() {
  const v = $('sheet').value;
  if (v === 'custom') return customSheet(num('cw'), num('ch'));
  const p = presetById(v);
  return {ok: true, w: p.w, h: p.h, id: p.id};
}
const sheetPx = sh => toPx(sh.w, sh.h);
const sheetText = sh => fmt(sh.w) + ' × ' + fmt(sh.h) + ' po';
const entryPx = e => {
  const w = Math.max(1, Math.round(e.widthIn * DPI));
  return {w, h: Math.max(1, Math.round(heightIn(e) * DPI))};
};
/** Contour demandé (px à 300 DPI + couleur) : seulement sur les feuilles, jamais sur les fichiers individuels. */
const outlineSettings = () => {
  const mm = num('bord');
  return {px: outlinePx(Number.isFinite(mm) ? mm : 0, DPI), color: parseColor(prefs.outlineColor)};
};
/** Emplacement d'un design sur la feuille : sa taille + le contour de chaque côté. */
const slotPx = e => {
  const {w, h} = entryPx(e),
    b = outlineSettings().px;
  return {w: w + 2 * b, h: h + 2 * b};
};
const validW = e => {
  const {w, h} = entryPx(e);
  return e.widthIn >= 0.25 && h >= 8 && w * h <= MAX_DESIGN_PX;
};
const getEntry = id => entries.find(e => e.id === id);
const say = t => {
  $('msg').textContent = t;
};
const vsay = t => {
  $('vmsg').textContent = t;
};
const plural = (n, one, many) => n + ' ' + (n > 1 ? many : one);

/* ---------- Plan de feuille ---------- */
function settings() {
  const margin = num('margin'),
    gap = num('gap');
  if (!(margin >= 0 && margin <= 50 && gap >= 0 && gap <= 50)) return null;
  return {margin: mmToPx(margin), gap: mmToPx(gap)};
}
/** Taille d'une cellule de la grille du placement serré : 1 mm, plus grosse sur les très grandes feuilles pour rester rapide. */
const nestingCellSize = (W, H) => Math.max(12, Math.ceil(W / 300), Math.ceil(H / 420));
const maskCache = new Map();
/** Silhouette de chaque design (en cache) : seulement si le placement serré est activé. */
async function computeMasks(cell, mirror) {
  const outline = outlineSettings(),
    out = new Map();
  for (const e of entries.filter(x => validW(x) && x.qty > 0)) {
    const {w, h} = entryPx(e),
      k = [e.id, e.source.version, w, h, mirror, cell, outline.px, outline.color.join()].join(':');
    if (!maskCache.has(k)) {
      maskCache.set(k, await silhouetteMask(e.source, w, h, mirror, cell, outline));
      if (maskCache.size > 120) maskCache.delete(maskCache.keys().next().value);
    }
    out.set(e.id, maskCache.get(k));
  }
  return out;
}
function planFor(sh, st, masks) {
  const {W, H} = sheetPx(sh);
  const designs = entries.filter(validW).map(e => ({
    id: e.id,
    ...slotPx(e),
    qty: e.qty,
    rotate: e.rotate,
    mask: masks ? masks.get(e.id) || null : null
  }));
  const opts = {pageW: W, pageH: H, margin: st.margin, gap: st.gap, designs};
  return masks ? chooseBestPlan({...opts, cell: nestingCellSize(W, H)}) : {...planSheet(opts), mode: 'rect'};
}
function capacity(e, st) {
  const sh = sheet();
  if (!sh.ok) return 1;
  const {W, H} = sheetPx(sh),
    {w, h} = slotPx(e);
  return pack(W - 2 * st.margin, H - 2 * st.margin, w, h, st.gap, e.rotate).length;
}

/* ---------- Liste des designs ---------- */
/** PNG, JPG, WebP ou SVG : le format d'origine de l'image importée. */
function formatOf(src) {
  if (src.kind === 'svg') return 'SVG';
  const t = (src.blob && src.blob.type) || '',
    n = (src.blob && src.blob.name) || '';
  if (/jpe?g/i.test(t) || /\.jpe?g$/i.test(n)) return 'JPG';
  if (/webp/i.test(t) || /\.webp$/i.test(n)) return 'WebP';
  return 'PNG';
}
/** Largeur demandée par le programme (recettes, lot, « Max ») : on garde toujours les proportions actuelles. */
function setWidth(e, v) {
  changeWidth(e, v, true);
  updateCard(e);
  syncSize();
}
/** Largeur / hauteur tapées par la personne : suivent le cadenas de ce design. */
function setWidthUi(e, v) {
  changeWidth(e, v, e.linked !== false);
  updateCard(e);
  syncSize();
  later();
}
function setHeightUi(e, v) {
  changeHeight(e, v, e.linked !== false);
  updateCard(e);
  syncSize();
  later();
}
function toggleLinked(e) {
  e.linked = e.linked === false;
  updateCard(e);
  syncSize();
  markP();
  buzz(8);
}
function resetProp(e) {
  restoreOriginalProportions(e);
  updateCard(e);
  syncSize();
  later();
  buzz();
}
function updateCard(e) {
  if (!e.el) return;
  const q = s => e.el.querySelector(s),
    focused = document.activeElement;
  if (focused !== q('.w')) q('.w').value = fmt(e.widthIn);
  if (focused !== q('.h')) q('.h').value = fmt(Math.round(heightIn(e) * 100) / 100);
  refreshItem(e);
}
function setQty(e, v) {
  e.qty = v;
  if (e.el) e.el.querySelector('.q').value = v;
  syncSize();
}
async function openEditor(id) {
  await select(id);
  uiOpenEditor();
}

function itemEl(e) {
  const li = document.createElement('li');
  li.className = 'item';
  li.dataset.id = e.id;
  const LINK_ICONS =
    '<svg class="lk-on" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>' +
    '<svg class="lk-off" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m18.84 12.25 1.72-1.71a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="m5.17 11.75-1.71 1.71a5 5 0 0 0 7.07 7.07l1.71-1.71"/><path d="M8 2v3M2 8h3M16 19v3M19 16h3"/></svg>';
  li.innerHTML =
    '<span class="pickbox" aria-hidden="true">✓</span><div class="sw" aria-hidden="true"><span class="a">Retirer</span><span class="b">Dupliquer</span></div><div class="in">' +
    '<div class="top"><canvas class="th" width="76" height="76"></canvas><div class="im"><input type="text" class="nm" aria-label="Nom du design">' +
    '<div class="chips"><span class="chip fmt"></span><span class="dpi"></span><span class="chip st"></span></div></div></div>' +
    '<div class="dims"><div class="fld"><span class="lbl">Largeur (po)</span><div class="stepper"><button type="button" class="sbtn wm" aria-label="Moins large">−</button><input type="text" inputmode="decimal" class="w" aria-label="Largeur en pouces"><button type="button" class="sbtn wp" aria-label="Plus large">+</button></div></div>' +
    '<button type="button" class="lk" aria-pressed="true" aria-label="Proportions liées : touche pour les délier">' +
    LINK_ICONS +
    '</button>' +
    '<div class="fld"><span class="lbl">Hauteur (po)</span><div class="stepper"><button type="button" class="sbtn hm" aria-label="Moins haut">−</button><input type="text" inputmode="decimal" class="h" aria-label="Hauteur en pouces"><button type="button" class="sbtn hp" aria-label="Plus haut">+</button></div></div></div>' +
    '<button type="button" class="lkhint" hidden></button>' +
    '<div class="copies"><span class="lbl">Copies sur la feuille</span><div class="crow"><div class="stepper qs"><button type="button" class="sbtn qm" aria-label="Moins de copies">−</button><input type="text" inputmode="numeric" class="q" aria-label="Nombre de copies"><button type="button" class="sbtn qp" aria-label="Plus de copies">+</button></div>' +
    '<button class="btn mx" type="button" title="Autant de copies que la feuille peut en contenir">Remplir la feuille</button></div></div>' +
    '<div class="acts"><button class="btn ed" type="button">Modifier</button><button class="btn dup" type="button">Dupliquer</button><button class="btn del" type="button">Retirer</button></div></div>';
  const q = s => li.querySelector(s),
    inner = q('.in');
  q('.nm').value = e.name;
  q('.w').value = fmt(e.widthIn);
  q('.h').value = fmt(Math.round(heightIn(e) * 100) / 100);
  q('.q').value = e.qty;
  inner.addEventListener('click', ev => {
    if (document.body.classList.contains('selecting')) return;
    if (!ev.target.closest('input,button,label')) openEditor(e.id);
  });
  q('.nm').addEventListener('input', ev => {
    e.name = ev.target.value;
    markP();
  });
  bindStepper({
    minus: q('.wm'),
    plus: q('.wp'),
    input: q('.w'),
    get: () => e.widthIn,
    set: v => setWidthUi(e, v),
    step: 0.1,
    min: 0.25,
    max: 40,
    format: fmt
  });
  bindStepper({
    minus: q('.hm'),
    plus: q('.hp'),
    input: q('.h'),
    get: () => heightIn(e),
    set: v => setHeightUi(e, v),
    step: 0.1,
    min: 0.25,
    max: 40,
    format: v => fmt(Math.round(v * 100) / 100)
  });
  q('.lk').addEventListener('click', () => toggleLinked(e));
  q('.lkhint').addEventListener('click', () => resetProp(e));
  bindStepper({
    minus: q('.qm'),
    plus: q('.qp'),
    input: q('.q'),
    get: () => e.qty,
    set: v => {
      e.qty = v;
      syncSize();
      later();
    },
    step: 1,
    min: 0,
    max: 9999,
    format: String
  });
  q('.mx').addEventListener('click', () => {
    const st = settings();
    if (!st) return;
    setQty(e, Math.max(1, capacity(e, st)));
    later();
  });
  q('.ed').addEventListener('click', () => openEditor(e.id));
  q('.dup').addEventListener('click', () => duplicate(e));
  q('.del').addEventListener('click', () => removeEntry(e));
  makeSwipe(inner, {
    left: () => {
      if (!document.body.classList.contains('selecting')) duplicate(e);
    },
    right: () => {
      if (!document.body.classList.contains('selecting')) removeEntry(e);
    }
  });
  e.el = li;
  paintThumb(e);
  return li;
}
function duplicate(e) {
  const c = {...e, id: nextEntry++, name: e.name + ' (copie)'};
  entries.splice(entries.indexOf(e) + 1, 0, c);
  renderList();
  later();
  buzz();
  toast('« ' + e.name + ' » dupliqué');
}
function refreshItem(e) {
  const li = e.el;
  if (!li) return;
  const ok = validW(e),
    s = e.source,
    info = dpiInfo({srcPx: s.srcPx, inches: inchesPourDpi(e), vector: s.srcPx === Infinity});
  const linked = e.linked !== false,
    lk = li.querySelector('.lk'),
    hint = li.querySelector('.lkhint');
  lk.setAttribute('aria-pressed', String(linked));
  lk.classList.toggle('off', !linked);
  lk.setAttribute(
    'aria-label',
    linked ? 'Proportions liées : touche pour les délier' : 'Proportions déliées : touche pour les lier'
  );
  hint.hidden = !isStretched(e);
  hint.textContent = isStretched(e) ? "Image étirée · toucher pour rétablir les proportions d'origine" : '';
  li.querySelector('.chip.fmt').textContent = formatOf(s);
  const b = li.querySelector('.dpi');
  b.className = 'dpi ' + info.level;
  b.textContent = info.vector ? 'Vectoriel' : ok ? info.dpi + ' DPI' : 'Taille invalide';
  b.title = info.vector ? 'Redimensionné sans perte' : 'Max ' + fmt(info.maxIn) + ' po à 300 DPI';
  const st = li.querySelector('.chip.st'),
    isOpaque = s.backgroundState() === 'opaque';
  st.className = 'chip st ' + (isOpaque ? 'warn' : 'ok');
  st.textContent = isOpaque ? 'À détourer' : 'Prêt';
  st.title = s.backgroundState() === 'retire' ? 'Fond retiré automatiquement' : '';
  li.querySelector('canvas.th').classList.toggle(
    'solid',
    s.kind === 'raster' && !s.rmbg && !!s.opaqueBackground
  );
  li.classList.toggle('sel', e.id === sel);
}
async function paintThumb(e) {
  try {
    const c = await e.source.thumb(76),
      t = e.el.querySelector('canvas.th'),
      g = t.getContext('2d');
    g.clearRect(0, 0, 76, 76);
    g.drawImage(c, (76 - c.width) / 2, (76 - c.height) / 2, c.width, c.height);
  } catch {
    /* vignette facultative */
  }
}
function renderList() {
  const ul = $('list');
  ul.textContent = '';
  for (const e of entries) {
    ul.append(itemEl(e));
    refreshItem(e);
  }
  document.body.classList.toggle('has-designs', entries.length > 0);
}
/** Retire un design ; les données de l'image ne sont effacées qu'après les 5 secondes du bouton « Annuler ». */
function removeEntry(e) {
  const idx = entries.indexOf(e);
  if (idx < 0) return;
  entries.splice(idx, 1);
  const finish = () => {
    if (!entries.some(x => x.source === e.source) && sources.has(e.source.id)) {
      e.source.release();
      sources.delete(e.source.id);
      if (saver) saver.removeSource(e.source.id);
    }
  };
  if (sel === e.id) {
    sel = null;
    if (entries.length) select(entries[0].id);
    else showSubject();
  }
  renderList();
  later();
  const t = setTimeout(finish, 5200);
  toast('« ' + e.name + ' » retiré', {
    label: 'Annuler',
    run: () => {
      clearTimeout(t);
      if (!sources.has(e.source.id)) return;
      entries.splice(Math.min(idx, entries.length), 0, e);
      renderList();
      later();
      buzz();
    }
  });
}

/** Retire plusieurs designs d'un coup ; renvoie la fonction qui les remet à leur place. Les données ne sont effacées que quand la fenêtre d'annulation se ferme. */
function removeEntries(list) {
  const pos = list
    .map(e => [e, entries.indexOf(e)])
    .filter(([, i]) => i >= 0)
    .sort((x, y) => x[1] - y[1]);
  for (const [e] of pos) entries.splice(entries.indexOf(e), 1);
  if (sel && !entries.some(x => x.id === sel)) {
    sel = null;
    if (entries.length) select(entries[0].id);
    else showSubject();
  }
  renderList();
  later();
  let cancelled = false;
  setTimeout(() => {
    if (cancelled) return;
    for (const [e] of pos)
      if (!entries.some(x => x.source === e.source) && sources.has(e.source.id)) {
        e.source.release();
        sources.delete(e.source.id);
        if (saver) saver.removeSource(e.source.id);
      }
  }, 30000);
  return () => {
    cancelled = true;
    for (const [e, i] of pos) if (sources.has(e.source.id)) entries.splice(Math.min(i, entries.length), 0, e);
    renderList();
    later();
  };
}
/** Crée les variantes (même image, autre largeur) juste après leur design d'origine ; renvoie la fonction qui les retire. */
function createVariants(variantPlan) {
  const created = [];
  for (const p of variantPlan) {
    const o = entries.find(e => e.id === p.fromId);
    if (!o) continue;
    const c = {
      id: nextEntry++,
      source: o.source,
      name: p.name,
      widthIn: p.widthIn,
      qty: p.qty,
      rotate: o.rotate,
      heightScale: o.heightScale,
      linked: o.linked
    };
    let i = entries.indexOf(o) + 1;
    while (i < entries.length && created.includes(entries[i])) i++;
    entries.splice(i, 0, c);
    created.push(c);
  }
  renderList();
  later();
  return () => {
    for (const c of created) {
      const i = entries.indexOf(c);
      if (i >= 0) entries.splice(i, 1);
    }
    renderList();
    later();
  };
}
async function restoreBackground(src) {
  await src.ensureWork();
  src.rmbg = false;
  src.maskChanged();
  await src.prepare();
  markS(src);
  if (cur() !== src) src.release();
  for (const x of entries)
    if (x.source === src) {
      refreshItem(x);
      paintThumb(x);
    }
}

/* ---------- Sauvegarde automatique (sur l'appareil) ---------- */
const sources = new Map();
let saver = null,
  pendingResume = null,
  armTimer = 0;
const markP = () => {
  if (saver) saver.markProject();
};
Source.runner = (type, charge) => runTask(type, charge);
const markS = src => {
  if (saver) saver.markSource(src.id);
};
function settingsNow() {
  return {
    sheet: $('sheet').value,
    cw: $('cw').value,
    ch: $('ch').value,
    margin: $('margin').value,
    gap: $('gap').value,
    outline: $('bord').value,
    outlineColor: prefs.outlineColor,
    cutLines: !!prefs.cutLines,
    placement: prefs.placement,
    mirror: $('mirror').checked,
    pack: $('pack').value,
    bg: document.querySelector('input[name=bg]:checked').value,
    outputs: wanted()
  };
}
function applySettings(st) {
  if (st.sheet && [...$('sheet').options].some(o => o.value === st.sheet)) $('sheet').value = st.sheet;
  $('customRow').hidden = $('sheet').value !== 'custom';
  for (const [k, id] of [
    ['cw', 'cw'],
    ['ch', 'ch'],
    ['margin', 'margin'],
    ['gap', 'gap'],
    ['bord', 'bord'],
    ['pack', 'pack']
  ])
    if (st[k] !== undefined) $(id).value = st[k];
  if (st.outlineColor) prefs.outlineColor = st.outlineColor;
  if (st.cutLines !== undefined) prefs.cutLines = !!st.cutLines;
  if (st.placement) prefs.placement = st.placement;
  if (st.mirror !== undefined) $('mirror').checked = st.mirror;
  if (st.outputs)
    for (const [k, id] of [
      ['psd', 'outpsd'],
      ['png', 'outpng'],
      ['pdf', 'outpdf']
    ])
      $(id).checked = st.outputs.includes(k);
  const bg = document.querySelector('input[name=bg][value="' + st.bg + '"]');
  if (bg) {
    bg.checked = true;
    $('pv').className = 'bg-' + st.bg;
  }
  syncControls();
}
function showSaved(r) {
  $('saved').textContent = r.paused ? '' : r.ok ? 'Enregistré' : 'Non enregistré';
  $('saved').title = r.ok
    ? 'Projet enregistré sur cet appareil'
    : 'Sauvegarde automatique impossible : ' + r.error;
  if (r.ok && !r.paused && navigator.storage && navigator.storage.persist)
    navigator.storage.persist().catch(() => {});
}
async function initSaver() {
  try {
    const store = await openStore();
    bib = new Library(store);
    refreshProjectList();
    saver = new Autosaver(store, {
      getProject: () => ({settings: settingsNow(), entries}),
      getSource: id => sources.get(id),
      delay: 1500,
      onStatus: showSaved
    });
    const saved = await saver.load();
    if (saved && saved.project.entries.length && saved.sources.length) {
      pendingResume = saved;
      saver.paused = true;
      const n = saved.project.entries.length,
        d = new Date(saved.project.savedAt);
      $('resumeinfo').textContent =
        plural(n, 'design', 'designs') +
        ' · enregistré le ' +
        d.toLocaleDateString('fr-CA') +
        ' à ' +
        d.toLocaleTimeString('fr-CA', {hour: '2-digit', minute: '2-digit'}) +
        '. Tout est resté sur cet appareil.';
      $('resume').hidden = false;
    }
  } catch (err) {
    $('saved').textContent = 'Non enregistré';
    $('saved').title = 'Sauvegarde automatique indisponible : ' + ((err && err.message) || err);
  }
}
async function resumeProject() {
  const saved = pendingResume;
  if (!saved) return;
  pendingResume = null;
  $('resume').hidden = true;
  await loadSavedProject(saved);
}
/** Charge {project, sources} (sauvegarde automatique, version, copie, modèle ou fichier) à la place du projet en cours. */
async function loadSavedProject(saved, previousIds = []) {
  say('Chargement du projet…');
  const byId = new Map();
  for (const id of previousIds) if (saver) saver.removeSource(id);
  for (const rec of saved.sources) {
    try {
      const src = await Source.fromRecord(rec);
      src.onChange = () => sourceChanged(src);
      await src.signature();
      src.release();
      sources.set(src.id, src);
      byId.set(src.id, src);
    } catch (err) {
      say("Un design n'a pas pu être relu : " + ((err && err.message) || err));
    }
  }
  for (const e of saved.project.entries) {
    const src = byId.get(e.sourceId);
    if (!src) continue;
    entries.push({
      id: e.id,
      source: src,
      name: e.name,
      widthIn: e.widthIn,
      qty: e.qty,
      rotate: e.rotate,
      heightScale: e.heightScale,
      linked: e.linked
    });
    nextEntry = Math.max(nextEntry, e.id + 1);
  }
  applySettings(saved.project.settings);
  renderList();
  if (entries.length) await select(entries[0].id);
  if (saver) {
    saver.paused = false;
    for (const id of byId.keys()) saver.markSource(id);
  }
  markP();
  say('');
  later(0);
}
/** Vide le projet en cours (mémoire seulement) ; renvoie les identifiants des anciennes images. */
function clearState() {
  const ids = [...sources.keys()];
  for (const src of sources.values()) src.release();
  sources.clear();
  skipped.clear();
  entries.length = 0;
  sel = null;
  page = 0;
  plan = null;
  view = null;
  pendingResume = null;
  $('resume').hidden = true;
  closeEditor();
  $('toast').hidden = true;
  $('pack').value = '';
  return ids;
}
async function newProject() {
  await saveVersion('Avant « Nouveau projet »');
  clearState();
  applyDefaults();
  renderList();
  if (saver) {
    await saver.clear();
    saver.paused = false;
  }
  say('Nouveau projet.');
  $('saved').textContent = '';
  later(0);
}
function armed(btn, label, run) {
  btn.addEventListener('click', () => {
    if (btn.dataset.armed) {
      clearTimeout(armTimer);
      delete btn.dataset.armed;
      btn.classList.remove('arm');
      btn.textContent = btn.dataset.label;
      run();
      return;
    }
    btn.dataset.label = btn.textContent;
    btn.dataset.armed = '1';
    btn.classList.add('arm');
    btn.textContent = label;
    armTimer = setTimeout(() => {
      delete btn.dataset.armed;
      btn.classList.remove('arm');
      btn.textContent = btn.dataset.label;
    }, 4000);
  });
}
armed($('newproj'), 'Confirmer : tout effacer ?', newProject);
armed($('resumeno'), 'Confirmer : effacer le projet ?', newProject);
$('resumeyes').addEventListener('click', resumeProject);

/* ---------- Projets : versions, copies, modèles, fichier ---------- */
const projectState = () => ({
  project: packProject({settings: settingsNow(), entries}),
  records: [...new Set(entries.map(e => e.source))].map(packSource)
});
/** Garde une version du projet en cours avant de le remplacer (rien à garder si le projet est vide). */
async function saveVersion(name) {
  if (!bib || !entries.length) return;
  try {
    await bib.save({type: 'version', name, ...projectState()});
    refreshProjectList();
  } catch {
    /* stockage plein : on continue, le projet reste en mémoire */
  }
}
const mo2 = n => (n / 1048576).toFixed(1).replace('.', ',') + ' Mo';
async function refreshProjectList() {
  if (!bib) return;
  let l = [];
  try {
    l = await bib.list();
  } catch {
    l = [];
  }
  const ul = $('pjlist');
  ul.textContent = '';
  if (!l.length) {
    const li = document.createElement('li');
    li.className = 'pjvide';
    li.textContent = "Rien d'enregistré pour l'instant.";
    ul.append(li);
    return;
  }
  for (const m of l) {
    const li = document.createElement('li'),
      d = new Date(m.date);
    const t = document.createElement('span');
    t.className = 'pjtype ' + m.type;
    t.textContent = TYPES[m.type];
    const name = document.createElement('b');
    name.textContent = m.name;
    const inf = document.createElement('small');
    inf.textContent =
      d.toLocaleDateString('fr-CA', {day: 'numeric', month: 'short'}) +
      ' ' +
      d.toLocaleTimeString('fr-CA', {hour: '2-digit', minute: '2-digit'}) +
      ' · ' +
      plural(m.designCount, 'design', 'designs') +
      ' · ' +
      mo2(m.bytes);
    const openButton = document.createElement('button');
    openButton.type = 'button';
    openButton.className = 'btn small';
    openButton.textContent = m.type === 'template' ? 'Utiliser' : 'Ouvrir';
    const sup = document.createElement('button');
    sup.type = 'button';
    sup.className = 'btn quiet small';
    sup.textContent = 'Supprimer';
    sup.setAttribute('aria-label', 'Supprimer ' + m.name);
    openButton.addEventListener('click', () => openSavedProject(m));
    armed(sup, 'Confirmer ?', async () => {
      await bib.remove(m.id);
      refreshProjectList();
    });
    li.append(t, name, inf, openButton, sup);
    ul.append(li);
  }
}
/** Remplace le projet en cours (après en avoir gardé une version). */
async function replaceProject(saved, message) {
  await saveVersion("Avant ouverture d'un autre projet");
  const previousState = clearState();
  if (saver) saver.paused = true;
  applyDefaults();
  await loadSavedProject(saved, previousState);
  goTab('pack');
  toast(message);
}
async function openSavedProject(m) {
  let e = null;
  try {
    e = bib && (await bib.open(m.id));
  } catch {
    e = null;
  }
  if (!e) {
    toast('Impossible de rouvrir « ' + m.name + ' » : enregistrement abîmé.');
    return;
  }
  await replaceProject(
    {project: e.project, sources: e.records},
    '« ' + m.name + " » ouvert · l'ancien projet est dans les versions"
  );
}
async function saveProjectState(type, name, message) {
  if (!bib) {
    toast('Enregistrement impossible : stockage local indisponible sur ce navigateur');
    return;
  }
  if (!entries.length) {
    toast("Ajoute d'abord des designs");
    return;
  }
  try {
    await bib.save({type, name, ...projectState()});
    refreshProjectList();
    buzz();
    toast(message);
    $('projcard').open = true;
  } catch (err) {
    toast('Pas enregistré : ' + ((err && err.message) || 'espace insuffisant ?'));
  }
}
const packDisplayName = () => $('pack').value.trim() || (entries[0] ? entries[0].name : 'Projet');
$('pjver').addEventListener('click', () =>
  saveProjectState('version', versionName(new Date()), 'Version enregistrée')
);
$('pjdup').addEventListener('click', async () => {
  const l = bib ? await bib.list() : [];
  saveProjectState(
    'copy',
    copyName(
      packDisplayName(),
      l.map(x => x.name)
    ),
    'Copie enregistrée dans la liste'
  );
});
$('pjmod').addEventListener('click', async () => {
  const l = bib ? await bib.list() : [],
    base = 'Modèle · ' + packDisplayName();
  saveProjectState(
    'template',
    l.some(x => x.name === base)
      ? copyName(
          base,
          l.map(x => x.name)
        )
      : base,
    'Modèle enregistré : « Utiliser » le rouvre en copie'
  );
});
$('pjexp').addEventListener('click', async () => {
  if (!entries.length) {
    toast("Ajoute d'abord des designs");
    return;
  }
  try {
    const blob = await buildZip(await packProjectFile(projectState()));
    await saveFile(blob, slug(packDisplayName(), 'projet') + '.gangsheet');
    toast('Fichier de projet exporté (' + mo2(blob.size) + ')');
  } catch (err) {
    toast('Export impossible : ' + ((err && err.message) || err));
  }
});
$('pjfile').addEventListener('change', async ev => {
  const f = ev.target.files[0];
  ev.target.value = '';
  if (!f) return;
  try {
    const {project, records} = unpackProjectFile(await readZip(new Uint8Array(await f.arrayBuffer())));
    await replaceProject(
      {project, sources: records},
      'Projet « ' + f.name.replace(/\.[a-z]+$/i, '') + ' » importé'
    );
  } catch (err) {
    toast('Import impossible : ' + ((err && err.message) || err));
  }
});

/* ---------- Ajout d'images ---------- */
const MIME = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  svg: 'image/svg+xml'
};
const importMsg = t => {
  $('importmsg').textContent = t;
};
const isImageFile = f =>
  /^image\/(png|jpeg|webp|svg\+xml)$/.test(f.type) || /\.(png|jpe?g|webp|svg)$/i.test(f.name || '');
const isZipFile = f =>
  /\.zip$/i.test(f.name || '') || f.type === 'application/zip' || f.type === 'application/x-zip-compressed';

/** Déplie les ZIP en fichiers images ; renvoie {fichiers, ignores, erreurs}. */
async function expandZips(list) {
  const files = [],
    errors = [];
  let skipped = 0;
  for (const f of list) {
    if (isZipFile(f)) {
      try {
        const contents = await readZip(new Uint8Array(await f.arrayBuffer()));
        const imgs = contents.filter(c => isZipImage(c.name));
        skipped += contents.length - imgs.length;
        if (!imgs.length) errors.push('« ' + f.name + ' » ne contient aucune image.');
        for (const c of imgs.slice(0, 300)) {
          const ext = c.name.split('.').pop().toLowerCase();
          files.push(new File([c.data], c.name.split('/').pop(), {type: MIME[ext] || ''}));
        }
        if (imgs.length > 300)
          errors.push('« ' + f.name + ' » : seulement les 300 premières images ont été prises.');
      } catch (err) {
        errors.push('« ' + f.name + ' » : ' + ((err && err.message) || 'ZIP illisible.'));
      }
    } else if (isImageFile(f)) files.push(f);
    else {
      skipped++;
      errors.push(
        '« ' + (f.name || 'fichier') + " » : formats acceptés : PNG, JPG, WebP, SVG ou un ZIP d'images."
      );
    }
  }
  return {files, skipped, errors};
}

async function addFiles(inputFiles) {
  const list = [...inputFiles];
  if (!list.length) return;
  if (pendingResume) await resumeProject();
  say('');
  importMsg('Lecture des fichiers…');
  const {files, errors} = await expandZips(list);
  let added = 0;
  const before = entries.length;
  for (const [k, file] of files.entries()) {
    try {
      importMsg('Image ' + (k + 1) + ' sur ' + files.length + ' : ' + file.name);
      const src = await Source.fromFile(file);
      src.onChange = () => sourceChanged(src);
      await src.signature();
      sources.set(src.id, src);
      markS(src);
      const r = src.ratio,
        name = uniqueName(
          cleanName(file.name),
          entries.map(x => x.name)
        );
      const e = {id: nextEntry++, source: src, name: name, widthIn: r >= 1 ? 2 : 2 * r, qty: 1, rotate: true};
      if (!entries.length) {
        const st = settings();
        if (st) e.qty = Math.max(1, capacity(e, st));
      }
      entries.push(e);
      added++;
      if (files.length > 1) src.release();
    } catch (err) {
      errors.push('« ' + file.name + ' » : ' + ((err && err.message) || 'impossible de lire cette image.'));
    }
  }
  if (added) {
    renderList();
    await select(entries[entries.length - added].id);
  }
  refreshFix();
  const fixCount = summarizeProblems(entries.map(entryProblems)).designs;
  importMsg(
    (added
      ? plural(added, 'design ajouté', 'designs ajoutés') +
        (fixCount ? ' · ' + fixCount + ' à corriger (voir plus bas)' : ' · rien à corriger')
      : 'Aucun design ajouté') +
      (errors.length ? ' · ' + errors.join(' ') : '').replace(/\.*$/, '') +
      '.'
  );
  if (added && entries.length > before) later();
}

/** Coller : événement « paste » (ordinateur) ou bouton « Coller une image » (téléphone). */
const pastedImageName = (blob, i) =>
  new File(
    [blob],
    'Image collée' +
      (i ? ' ' + (i + 1) : '') +
      '.' +
      (blob.type.split('/')[1] || 'png').replace('jpeg', 'jpg').replace('svg+xml', 'svg'),
    {type: blob.type}
  );
document.addEventListener('paste', ev => {
  if (ev.target && ev.target.closest && ev.target.closest('input[type=text],textarea')) return;
  const files = [...(ev.clipboardData ? ev.clipboardData.files : [])].filter(
    f => isImageFile(f) || isZipFile(f)
  );
  if (!files.length) return;
  ev.preventDefault();
  addFiles(files.map((f, i) => (f.name && f.name !== 'image.png' ? f : pastedImageName(f, i))));
});
$('paste').addEventListener('click', async () => {
  if (!navigator.clipboard || !navigator.clipboard.read) {
    importMsg('Ton navigateur ne permet pas de coller ici. Importe le fichier avec la zone ci-dessus.');
    return;
  }
  try {
    const out = [];
    for (const item of await navigator.clipboard.read()) {
      const t = item.types.find(x => /^image\/(png|jpeg|webp|svg\+xml)$/.test(x));
      if (t) out.push(pastedImageName(await item.getType(t), out.length));
    }
    if (!out.length) {
      importMsg("Le presse-papiers ne contient pas d'image.");
      return;
    }
    await addFiles(out);
  } catch {
    importMsg("Collage refusé ou impossible. Autorise l'accès au presse-papiers, ou importe le fichier.");
  }
});

/* ---------- À corriger ---------- */
const skipped = new Set(); // « code:id » : problèmes que tu as choisi de garder
const dupInfo = new Map(); // id de source -> {exactDe, quasiDe}
function computeDupes() {
  dupInfo.clear();
  const items = [],
    seen = new Set(),
    name = new Map();
  for (const e of entries) {
    if (seen.has(e.source.id) || !e.source._sig) continue;
    seen.add(e.source.id);
    name.set(e.source.id, e.name);
    items.push({id: e.source.id, exact: e.source._sig.exact, dh: e.source._sig.dh});
  }
  const g = groupDuplicates(items);
  for (const grp of g.exactGroups)
    for (const k of grp.slice(1)) dupInfo.set(k, {exactDuplicateOf: name.get(grp[0])});
  for (const grp of g.near)
    for (const k of grp.slice(1)) if (!dupInfo.has(k)) dupInfo.set(k, {nearDuplicateOf: name.get(grp[0])});
}
function entryProblems(e) {
  const sh = sheet(),
    s = e.source,
    d = dupInfo.get(s.id) || {};
  const list = listProblems({
    kind: s.kind,
    srcPx: s.srcPx,
    widthIn: inchesPourDpi(e),
    heightIn: heightIn(e),
    empty: s.empty,
    background: s.backgroundState(),
    exactDuplicateOf: d.exactDuplicateOf || null,
    nearDuplicateOf: d.nearDuplicateOf || null,
    sheet: sh.ok ? {w: sh.w, h: sh.h} : undefined,
    preflight: preflightOf(e),
    applied: {threshold: s.fixAlphaThreshold, removeDust: s.fixDust}
  });
  return list.filter(p => !skipped.has(p.code + ':' + e.id));
}
const ACTIONS = {
  remove: 'Retirer',
  cutout: 'Détourer',
  shrink: 'Réduire',
  fitToSheet: 'Ajuster',
  keep: 'Garder',
  threshold: 'Netteté des bords',
  removeDust: 'Nettoyer'
};
/** Préflight : l'analyse des pixels se fait une image à la fois, sans bloquer l'écran, puis « À corriger » se met à jour. */
const dpiReel = e => e.source.srcPx / Math.max(0.05, inchesPourDpi(e));
const preflightOf = e => {
  const s = e.source;
  return s.preflightReady(dpiReel(e)) ? s.preflight(dpiReel(e)) : null;
};
let preflightRunning = false;
async function runPreflight() {
  if (preflightRunning) return;
  preflightRunning = true;
  try {
    for (;;) {
      const e = entries.find(
        x =>
          x.source.kind !== 'svg' &&
          x.source.canvas &&
          Number.isFinite(x.source.srcPx) &&
          !x.source.preflightReady(dpiReel(x))
      );
      if (!e) break;
      await new Promise(r => setTimeout(r, 30));
      try {
        e.source.preflight(dpiReel(e));
      } catch {
        e.source._pf = {
          key: e.source.version + ':' + Math.max(25, Math.round(dpiReel(e) / 25) * 25),
          res: null
        };
      }
      refreshFixWithoutPreflight();
    }
  } finally {
    preflightRunning = false;
  }
}
/** Barre de progression avec bouton Annuler. fn({signal, maj(texte, fait, total)}) ; renvoie null si la personne annule. */
async function withProgress(text, fn, {total = 0} = {}) {
  const ctl = new AbortController(),
    p = $('prog');
  let completed = 0,
    label = text;
  const update = (t, f, n) => {
    if (t !== undefined) label = t;
    if (f !== undefined) completed = f;
    if (n !== undefined) total = n;
    $('progtxt').textContent = progressLabel(label, completed, total);
    const pc = percent(completed, total);
    p.classList.toggle('indet', pc === null);
    $('progbar').style.width = pc === null ? '' : pc + '%';
  };
  const cancelled = () => ctl.abort();
  $('progx').addEventListener('click', cancelled);
  p.hidden = false;
  update();
  try {
    return await fn({signal: ctl.signal, update});
  } catch (e) {
    if (e instanceof CancellationError || ctl.signal.aborted) {
      toast("Annulé : rien n'a été modifié");
      return null;
    }
    throw e;
  } finally {
    $('progx').removeEventListener('click', cancelled);
    p.hidden = true;
  }
}
const availableTracer = () => (typeof ImageTracer === 'undefined' ? null : ImageTracer);
/** Calculs lourds dans un Worker, annulables ; sans Worker ils tournent sur le fil principal. */
const maskRunner = signal => (img, tol) => runTask('mask', {img, tol}, {signal});
const traceRunner = (signal, progress) => (img, opts, onStage) =>
  runTask(
    'trace',
    {img, opts},
    {
      signal,
      progress: t => {
        onStage(t);
        progress && progress(t);
      },
      tools: {tracer: availableTracer()}
    }
  );

/** Détourage automatique d'un design sans l'ouvrir dans l'éditeur. */
async function detourerAuto(src, signal) {
  await src.ensureWork();
  await src.initMaskAsync(maskRunner(signal)); // si on annule, rien n'est modifié
  src.rmbg = true;
  src.maskVer++;
  src.dropSvg();
  await src.prepare();
  markS(src);
  if (cur() !== src) src.release();
}
async function corriger(e, action) {
  const s = e.source;
  if (action === 'remove') {
    removeEntry(e);
    return;
  }
  if (action === 'cutout') {
    if ((await withProgress('Détourage', ({signal}) => detourerAuto(s, signal))) === null) return;
    for (const x of entries)
      if (x.source === s) {
        refreshItem(x);
        paintThumb(x);
      }
    if (cur() === s) showSubject();
  }
  if (action === 'threshold' || action === 'removeDust') {
    if (action === 'threshold') s.fixAlphaThreshold = true;
    else s.fixDust = true;
    s.version++;
    s._up = null;
    s._th = null;
    markS(s);
    for (const x of entries)
      if (x.source === s) {
        refreshItem(x);
        paintThumb(x);
      }
    buzz();
    toast(
      action === 'threshold' ? 'Bords nets : pixels semi-transparents rendus nets' : 'Poussière retirée',
      {
        label: 'Annuler',
        run: () => {
          if (action === 'threshold') s.fixAlphaThreshold = false;
          else s.fixDust = false;
          s.version++;
          s._up = null;
          s._th = null;
          markS(s);
          later(0);
          refreshFix();
        }
      }
    );
    later(0);
  }
  if (action === 'shrink') {
    const m = maxInches(s.srcPx);
    if (m >= 0.25) setWidth(e, (m * e.widthIn) / inchesPourDpi(e));
  }
  if (action === 'fitToSheet') {
    const sh = sheet(),
      st = settings();
    if (!sh.ok || !st) return;
    const {W, H} = sheetPx(sh),
      aw = W - 2 * st.margin,
      ah = H - 2 * st.margin,
      w = e.widthIn * DPI,
      h = heightIn(e) * DPI;
    const k = Math.max(Math.min(aw / w, ah / h), Math.min(ah / w, aw / h));
    setWidth(e, Math.max(0.25, Math.floor(e.widthIn * Math.min(1, k) * 100) / 100));
  }
  later();
  refreshFix();
}
function refreshFix() {
  refreshFixWithoutPreflight();
  runPreflight();
}
function refreshFixWithoutPreflight() {
  computeDupes();
  const ul = $('fixlist');
  ul.textContent = '';
  const problemRows = entries.map(e => ({e, p: entryProblems(e)})).filter(x => x.p.length);
  const r = summarizeProblems(problemRows.map(x => x.p));
  $('fix').hidden = !problemRows.length;
  $('fix').classList.toggle('calm', !r.designs);
  $('fixTitle').textContent = r.designs ? 'À corriger (' + r.designs + ')' : "Infos sur l'import";
  problemRows.sort(
    (a, b) =>
      ['bad', 'warn', 'info'].indexOf(a.p[0].severity) - ['bad', 'warn', 'info'].indexOf(b.p[0].severity)
  );
  for (const {e, p} of problemRows) {
    const li = document.createElement('li');
    li.className = 'fixi';
    const t = document.createElement('div');
    t.className = 'fixt';
    t.textContent = e.name;
    li.append(t);
    for (const pb of p) {
      const row = document.createElement('div');
      row.className = 'fixr ' + pb.severity;
      const txt = document.createElement('span');
      txt.textContent = pb.text;
      row.append(txt);
      if (pb.action) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'btn';
        b.textContent = ACTIONS[pb.action];
        b.addEventListener('click', () => corriger(e, pb.action));
        row.append(b);
      }
      if (pb.severity !== 'info' && pb.action !== 'keep') {
        const g = document.createElement('button');
        g.type = 'button';
        g.className = 'btn';
        g.textContent = 'Garder';
        g.addEventListener('click', () => {
          skipped.add(pb.code + ':' + e.id);
          refreshFix();
        });
        row.append(g);
      }
      li.append(row);
    }
    li.addEventListener('click', ev => {
      if (!ev.target.closest('button')) openEditor(e.id);
    });
    ul.append(li);
  }
  document.dispatchEvent(new Event('gsg:update'));
}

/* ---------- Sujet : détourage et vectorisation du design sélectionné ---------- */
const cur = () => {
  const e = getEntry(sel);
  return e && e.source;
};
const toolVal = () => document.querySelector('input[name=tool]:checked').value;
const brushTool = () => toolVal() === 'erase' || toolVal() === 'paint';
let ring = null,
  drawing = null,
  raf = 0;

const HINTS = {
  remove: "Touche l'image : la zone de la même couleur est retirée. Le damier montre ce qui est transparent.",
  keep: "Touche l'image : la zone de la même couleur est restaurée.",
  erase: 'Passe le doigt (ou la souris) pour effacer à la main.',
  paint: 'Passe le doigt (ou la souris) pour restaurer ce que tu as effacé.'
};
function syncTool() {
  const b = brushTool();
  $('bsizeRow').hidden = !b;
  $('toolhint').textContent = HINTS[toolVal()];
  $('ed').classList.toggle('brush', b && edTool === 'Detour');
  ring = null;
  drawEditor();
}
function undoUi(s) {
  $('undo').disabled = !s.history.canUndo;
  $('redo').disabled = !s.history.canRedo;
}
function vopt(s) {
  const v = s.vectorOptions;
  $('ncol').value = v.ncol;
  $('noise').value = v.noise;
  $('simp').value = v.simp;
  $('simpv').textContent = v.simp;
  $('minarea').value = v.minArea;
  $('minareav').textContent = v.minArea;
}
function showSubject() {
  const s = cur(),
    e = getEntry(sel);
  if (!s || !e) return;
  $('subjTitle').textContent = e.name || s.name;
  $('trim').checked = s.trim;
  const svg = s.kind === 'svg';
  $('rasterOnly').hidden = svg;
  $('svgNote').hidden = !svg;
  $('vecBlock').hidden = svg;
  $('rmbg').checked = s.rmbg;
  $('tools').hidden = !s.rmbg;
  $('tol').value = s.tol;
  $('tolv').textContent = s.tol;
  $('shrink').value = s.shrink;
  $('shrinkv').textContent = s.shrink;
  $('feather').value = s.feather;
  $('contig').checked = s.contig;
  vopt(s);
  undoUi(s);
  vsay('');
  vectorUi(s);
  syncTool();
  syncSize();
  fillFormat(e);
  drawEditor();
}
/** Panneau Taille : slider, quantité, rotation et la phrase qui explique le DPI. */
function syncSize() {
  const e = getEntry(sel);
  if (!e) return;
  const s = e.source,
    px = entryPx(e),
    svg = s.srcPx === Infinity;
  $('wsl').max = Math.max(13, Math.ceil(e.widthIn));
  $('wsl').value = e.widthIn;
  const hIn = Math.round(heightIn(e) * 100) / 100,
    linked = e.linked !== false;
  $('wval').textContent = fmt(e.widthIn) + ' × ' + fmt(hIn) + ' po';
  if (document.activeElement !== $('edwv')) $('edwv').value = fmt(e.widthIn);
  if (document.activeElement !== $('edhv')) $('edhv').value = fmt(hIn);
  $('edlink').setAttribute('aria-pressed', String(linked));
  $('edlink').classList.toggle('off', !linked);
  $('edlink').setAttribute(
    'aria-label',
    linked ? 'Proportions liées : touche pour les délier' : 'Proportions déliées : touche pour les lier'
  );
  $('edreset').hidden = !isStretched(e);
  $('edreset').textContent = isStretched(e)
    ? "Image étirée · toucher pour rétablir les proportions d'origine"
    : '';
  $('edqv').value = e.qty;
  $('edrot').checked = e.rotate;
  const eq = inchesPourDpi(e),
    info = dpiInfo({srcPx: s.srcPx, inches: eq, vector: svg});
  $('dpiexp').textContent = svg
    ? 'Vectoriel, aucune perte : le design est redessiné net à la taille demandée.'
    : fmt(s.srcPx) +
      ' px ÷ ' +
      fmt(eq) +
      ' po = ' +
      info.dpi +
      ' DPI' +
      (info.level === 'bad'
        ? ' : trop flou pour imprimer (max ' + fmt(info.maxIn) + ' po à 300 DPI).'
        : info.level === 'warn'
          ? ' : correct, mais sous 300 DPI.'
          : ' : net.');
  $('maxdpi').hidden = svg;
  $('edlabel').textContent = fmt(e.widthIn) + ' × ' + fmt(px.h / DPI) + ' po · ×' + e.qty;
}
/** Panneau Format : informations sur la source et téléchargements de cette image seule. */
function fillFormat(e) {
  const s = e.source,
    ul = $('finfo');
  ul.textContent = '';
  const add = (k, v) => {
    const li = document.createElement('li'),
      a = document.createElement('span'),
      b = document.createElement('b');
    a.textContent = k;
    b.textContent = v;
    li.append(a, b);
    ul.append(li);
  };
  add('Format', formatOf(s));
  if (s.srcPx === Infinity) add('Pixels', 'Vectoriel (aucun)');
  else
    add(
      'Pixels utiles',
      fmt(s.canvas ? s.canvas.width : s.srcPx) +
        ' × ' +
        fmt(s.canvas ? s.canvas.height : Math.round(s.srcPx / s.ratio)) +
        ' px'
    );
  const r = s.ratio;
  add(
    'Proportions',
    r >= 0.98 && r <= 1.02
      ? 'Carré'
      : r > 1
        ? fmt(Math.round(r * 100) / 100) + ' : 1 (large)'
        : '1 : ' + fmt(Math.round(100 / r) / 100) + ' (haut)'
  );
  add(
    'Fond',
    s.kind === 'svg'
      ? 'Transparent'
      : s.rmbg
        ? 'Retiré (original intact)'
        : s.opaqueBackground
          ? 'Plein, à détourer'
          : 'Transparent'
  );
  $('dlsvg').hidden = !(s.kind === 'svg' || s.traced);
}
function vectorUi(s) {
  const img = $('svgprev');
  if (img.src) {
    URL.revokeObjectURL(img.src);
    img.removeAttribute('src');
  }
  $('vres').hidden = !s.traced;
  $('vwarn').textContent = s.traced ? svgWarning(s.traced.shapes) || '' : '';
  if (s.traced) {
    img.src = URL.createObjectURL(new Blob([s.traced.text], {type: 'image/svg+xml'}));
    $('usesvg').checked = s.useSvg;
  }
}
async function select(id) {
  const e = getEntry(id);
  if (!e) return;
  const prev = cur();
  sel = id;
  if (prev && prev !== e.source) prev.release();
  await e.source.ensureWork();
  showSubject();
  for (const x of entries) x.el && x.el.classList.toggle('sel', x.id === sel);
  const sc = e.source;
  $('photoBlock').hidden = sc.kind === 'svg';
  $('fixden').value = String(sc.fixDenoise || 0);
  $('fixnet').value = String(sc.fixSharpen || 0);
}
for (const id of ['fixden', 'fixnet'])
  $(id).addEventListener('change', () => {
    const s = cur();
    if (!s) return;
    s.fixDenoise = +$('fixden').value;
    s.fixSharpen = +$('fixnet').value;
    s.version++;
    s._up = null;
    s._th = null;
    s._pf = null;
    markS(s);
    later(0);
    refreshFix();
  });
let edTok = 0,
  baOn = false,
  edTool = 'Taille';
/** Image du design dans l'éditeur : détourage en cours (damier), original (avant/après) ou SVG net. */
async function drawEditor() {
  const s = cur();
  if (!s || (s.kind === 'raster' && !s.wk)) return;
  const tok = ++edTok,
    cut = s.kind === 'raster' && s.rmbg && s.mask && !baOn;
  let c;
  if (baOn && s.kind === 'raster') c = s.fullCanvas();
  else if (cut) c = s.cutCanvas(false);
  else {
    try {
      c = await s.thumb(900);
    } catch {
      return;
    }
  }
  if (tok !== edTok) return;
  const ed = $('ed'),
    k = Math.min(1, 900 / Math.max(c.width, c.height));
  const w = Math.max(1, Math.round(c.width * k)),
    h = Math.max(1, Math.round(c.height * k));
  if (ed.width !== w || ed.height !== h) {
    ed.width = w;
    ed.height = h;
  }
  const g = ed.getContext('2d');
  g.imageSmoothingQuality = 'high';
  g.clearRect(0, 0, w, h);
  g.drawImage(c, 0, 0, w, h);
  if (cut && ring && brushTool() && edTool === 'Detour') {
    const rect = ed.getBoundingClientRect(),
      r = (+$('bsize').value / 2) * (ed.width / Math.max(1, rect.width)),
      kk = w / s.wk.W;
    g.lineWidth = Math.max(1, ed.width / 300);
    g.strokeStyle = '#000';
    g.beginPath();
    g.arc(ring.x * kk, ring.y * kk, r + g.lineWidth, 0, 7);
    g.stroke();
    g.strokeStyle = '#fff';
    g.beginPath();
    g.arc(ring.x * kk, ring.y * kk, r, 0, 7);
    g.stroke();
  }
}
const redraw = () => {
  if (!raf)
    raf = requestAnimationFrame(() => {
      raf = 0;
      drawEditor();
    });
};

/** Appelé quand le détourage d'une source change : on remet à jour ce qui en dépend. */
function sourceChanged(src) {
  if (cur() === src) {
    undoUi(src);
    vsay('');
    vectorUi(src);
    drawEditor();
    syncSize();
  }
  markS(src);
  clearTimeout(srcTimer);
  srcTimer = setTimeout(() => afterPrepare(src), 180);
}
async function afterPrepare(src) {
  await src.prepare();
  markS(src);
  for (const e of entries)
    if (e.source === src) {
      refreshItem(e);
      paintThumb(e);
    }
  if (cur() === src) {
    syncSize();
    drawEditor();
  }
  later(0);
}

$('trim').addEventListener('change', () => {
  const s = cur();
  if (s) {
    s.trim = $('trim').checked;
    afterPrepare(s);
  }
});
$('rmbg').addEventListener('change', () => {
  const s = cur();
  if (!s || !s.wk) return;
  s.rmbg = $('rmbg').checked;
  $('tools').hidden = !s.rmbg;
  if (s.rmbg && !s.mask) {
    recomputeMask(s);
    return;
  }
  s.maskChanged();
  drawEditor();
});
/** Recalcule le fond automatique dans un Worker ; si une demande plus récente est partie entre-temps, celle-ci est ignorée. */
async function recomputeMask(s) {
  const n = (s.maskReq = (s.maskReq || 0) + 1);
  try {
    const ok = await s.initMaskAsync((img, tol) =>
      s.maskReq === n ? runTask('mask', {img, tol}) : Promise.reject(new CancellationError())
    );
    if (!ok || s.maskReq !== n) return;
  } catch (e) {
    if (e instanceof CancellationError) return;
    vsay('Détourage impossible : ' + ((e && e.message) || e));
    return;
  }
  s.maskChanged();
  if (cur() === s) drawEditor();
}
$('tol').addEventListener('input', () => {
  const s = cur();
  $('tolv').textContent = $('tol').value;
  if (!s || !s.mask) return;
  s.tol = +$('tol').value;
  if (s.manual) return;
  clearTimeout(tolTimer);
  tolTimer = setTimeout(() => recomputeMask(s), 120);
});
$('shrink').addEventListener('input', () => {
  const s = cur();
  $('shrinkv').textContent = $('shrink').value;
  if (!s) return;
  s.shrink = +$('shrink').value;
  if (s.mask) {
    clearTimeout(tolTimer);
    tolTimer = setTimeout(() => s.maskChanged(), 120);
  }
});
$('feather').addEventListener('change', () => {
  const s = cur();
  if (s) {
    s.feather = +$('feather').value;
    s.cutCache = {};
    afterPrepare(s);
  }
});
$('contig').addEventListener('change', () => {
  const s = cur();
  if (s) {
    s.contig = $('contig').checked;
    markS(s);
  }
});
$('auto').addEventListener('click', () => {
  const s = cur();
  if (s && s.wk) recomputeMask(s);
});
$('undo').addEventListener('click', () => {
  const s = cur();
  if (s) s.undoLast();
});
$('redo').addEventListener('click', () => {
  const s = cur();
  if (s) s.redoLast();
});
document.querySelectorAll('input[name=tool]').forEach(r => r.addEventListener('change', syncTool));
$('bsize').addEventListener('input', () => {
  $('bsizev').textContent = $('bsize').value;
  redraw();
});

/* Retirer / restaurer une zone d'un toucher */
$('ed').addEventListener('click', e => {
  const s = cur();
  if (!s || !s.wk || !s.mask || brushTool() || edTool !== 'Detour') return;
  const r = $('ed').getBoundingClientRect();
  s.touch(
    Math.floor(((e.clientX - r.left) / r.width) * s.wk.W),
    Math.floor(((e.clientY - r.top) / r.height) * s.wk.H),
    toolVal() === 'keep'
  );
});
/* Pinceau : au doigt ou à la souris, un trait = une étape d'historique */
const imgPos = (s, e) => {
  const r = $('ed').getBoundingClientRect();
  return {
    x: ((e.clientX - r.left) / r.width) * s.wk.W,
    y: ((e.clientY - r.top) / r.height) * s.wk.H,
    k: s.wk.W / r.width
  };
};
$('ed').addEventListener('pointerdown', e => {
  const s = cur();
  if (!s || !s.wk || !s.mask || !brushTool() || edTool !== 'Detour') return;
  e.preventDefault();
  $('ed').setPointerCapture(e.pointerId);
  const p = imgPos(s, e),
    erase = toolVal() === 'erase';
  s.beginStroke();
  drawing = {s, x: p.x, y: p.y, erase};
  s.strokeTo(p.x, p.y, p.x, p.y, (+$('bsize').value / 2) * p.k, erase);
  ring = {x: p.x, y: p.y};
  redraw();
});
$('ed').addEventListener('pointermove', e => {
  const s = cur();
  if (!s || !s.wk || !brushTool()) return;
  const p = imgPos(s, e);
  ring = {x: p.x, y: p.y};
  if (drawing) {
    drawing.s.strokeTo(drawing.x, drawing.y, p.x, p.y, (+$('bsize').value / 2) * p.k, drawing.erase);
    drawing.x = p.x;
    drawing.y = p.y;
  }
  redraw();
});
const endDraw = () => {
  if (drawing) {
    const d = drawing;
    drawing = null;
    d.s.endStroke();
  }
};
$('ed').addEventListener('pointerup', endDraw);
$('ed').addEventListener('pointercancel', endDraw);
$('ed').addEventListener('pointerleave', () => {
  if (!drawing) {
    ring = null;
    redraw();
  }
});

/* Vectorisation */
const readVectorOptions = () => ({
  ncol: +$('ncol').value,
  noise: +$('noise').value,
  simp: +$('simp').value,
  minArea: +$('minarea').value
});
for (const id of ['ncol', 'noise'])
  $(id).addEventListener('change', () => {
    const s = cur();
    if (s) {
      s.vectorOptions = readVectorOptions();
      markS(s);
    }
  });
$('simp').addEventListener('input', () => {
  $('simpv').textContent = $('simp').value;
  const s = cur();
  if (s) s.vectorOptions = readVectorOptions();
});
$('minarea').addEventListener('input', () => {
  $('minareav').textContent = $('minarea').value;
  const s = cur();
  if (s) s.vectorOptions = readVectorOptions();
});
for (const [id, key] of [
  ['pLogo', 'logo'],
  ['pPhoto', 'photo']
])
  $(id).addEventListener('click', () => {
    const s = cur(),
      p = VECTOR_PRESETS[key];
    if (!s) return;
    s.vectorOptions = {ncol: p.ncol, simp: p.simp, minArea: p.minArea, noise: p.noise};
    vopt(s);
    markS(s);
    vsay('Préréglage « ' + p.label + ' » appliqué.');
  });
$('vec').addEventListener('click', async () => {
  const s = cur();
  if (!s) return;
  if (typeof ImageTracer === 'undefined') {
    vsay("La bibliothèque de vectorisation n'a pas pu se charger.");
    return;
  }
  s.vectorOptions = readVectorOptions();
  $('vec').disabled = true;
  vsay('Vectorisation en cours…');
  await new Promise(r => setTimeout(r, 40));
  try {
    const r = await withProgress('Vectorisation', ({signal, update}) =>
      s.vectorize(
        ImageTracer,
        vsay,
        traceRunner(signal, t => update(t))
      )
    );
    if (r === null) {
      vsay('Vectorisation annulée.');
      $('vec').disabled = false;
      return;
    }
    if (cur() === s) {
      vectorUi(s);
      vsay('SVG prêt : ' + r.shapes + ' formes, ' + Math.max(1, Math.round(r.text.length / 1024)) + ' Ko.');
    }
    for (const e of entries)
      if (e.source === s) {
        refreshItem(e);
        paintThumb(e);
      }
    markS(s);
    later(0);
  } catch (err) {
    vsay('Échec : ' + ((err && err.message) || err));
  }
  $('vec').disabled = false;
});
$('usesvg').addEventListener('change', () => {
  const s = cur();
  if (s) {
    s.useSvg = $('usesvg').checked;
    afterPrepare(s);
  }
});

async function saveFile(blob, filename) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
const why = e => 'Échec : ' + ((e && e.message) || e);
$('dlsvg').addEventListener('click', async () => {
  const s = cur();
  if (!s) return;
  const text = s.kind === 'svg' ? s.svgRaw.text : s.traced && s.traced.text;
  if (!text) return;
  try {
    await saveFile(new Blob([text], {type: 'image/svg+xml'}), slug(s.name) + '.svg');
    vsay('SVG enregistré.');
    buzz();
  } catch (e) {
    vsay(why(e));
  }
});
$('dlpng').addEventListener('click', async () => {
  const s = cur(),
    e = getEntry(sel);
  if (!s || !e) return;
  try {
    if (s.kind === 'svg') {
      // un SVG est rendu à 300 DPI à la taille choisie, seulement ici
      const {w, h} = entryPx(e),
        c = await s.upright(w, h),
        blob = await new Promise(r => c.toBlob(r, 'image/png'));
      const bytes = withDpi(new Uint8Array(await blob.arrayBuffer()), DPI);
      await saveFile(
        new Blob([bytes], {type: 'image/png'}),
        slug(s.name) + '_' + fmt(e.widthIn) + 'po_300dpi.png'
      );
      vsay('PNG enregistré (' + w + ' × ' + h + ' px).');
    } else {
      if (!s.wk) return;
      const r = await s.cutoutPng();
      await saveFile(r.blob, slug(s.name) + '_detoure.png');
      vsay('PNG enregistré (' + r.w + ' × ' + r.h + ' px).');
    }
    buzz();
  } catch (err) {
    vsay(why(err));
  }
});

/* ---------- Éditeur : outil Taille, avant/après ---------- */
$('wsl').addEventListener('input', () => {
  const e = getEntry(sel);
  if (!e) return;
  setWidthUi(e, Math.round(+$('wsl').value * 100) / 100);
});
for (const b of document.querySelectorAll('#wpresets [data-w]'))
  b.addEventListener('click', () => {
    const e = getEntry(sel);
    if (!e) return;
    setWidthUi(e, +b.dataset.w);
    buzz(6);
  });
bindStepper({
  minus: $('edwm'),
  plus: $('edwp'),
  input: $('edwv'),
  get: () => (getEntry(sel) || {widthIn: 1}).widthIn,
  set: v => {
    const e = getEntry(sel);
    if (e) setWidthUi(e, v);
  },
  step: 0.1,
  min: 0.25,
  max: 40,
  format: fmt
});
bindStepper({
  minus: $('edhm'),
  plus: $('edhp'),
  input: $('edhv'),
  get: () => {
    const e = getEntry(sel);
    return e ? heightIn(e) : 1;
  },
  set: v => {
    const e = getEntry(sel);
    if (e) setHeightUi(e, v);
  },
  step: 0.1,
  min: 0.25,
  max: 40,
  format: v => fmt(Math.round(v * 100) / 100)
});
$('edlink').addEventListener('click', () => {
  const e = getEntry(sel);
  if (e) toggleLinked(e);
});
$('edreset').addEventListener('click', () => {
  const e = getEntry(sel);
  if (e) resetProp(e);
});
bindStepper({
  minus: $('edqm'),
  plus: $('edqp'),
  input: $('edqv'),
  get: () => (getEntry(sel) || {qty: 0}).qty,
  set: v => {
    const e = getEntry(sel);
    if (e) {
      setQty(e, v);
      later();
    }
  },
  step: 1,
  min: 0,
  max: 9999,
  format: String
});
$('edrot').addEventListener('change', () => {
  const e = getEntry(sel);
  if (!e) return;
  e.rotate = $('edrot').checked;
  later();
});
$('maxdpi').addEventListener('click', () => {
  const e = getEntry(sel);
  if (!e) return;
  const m = (maxInches(e.source.srcPx) * e.widthIn) / inchesPourDpi(e);
  if (m < 0.25) {
    toast('Cette image est trop petite pour imprimer à 300 DPI.');
    return;
  }
  setWidth(e, m);
  later();
  buzz();
});

/** Ce que l'interface affiche (résumé du pack, contrôle avant export). Lecture seule. */
function packName() {
  const p = $('pack').value.trim();
  if (p) return p;
  if (view && view.plan.pages[0]) return exportName(view);
  return entries.length ? entries[0].name : 'pack';
}
function uiState() {
  const sh = sheet(),
    planIsValid = !!plan && sh.ok,
    placed = planIsValid ? plan.pages.reduce((t, p) => t + p.items.length, 0) : 0;
  const needsCutout = entries.filter(e => e.source.backgroundState() === 'opaque').length;
  const lowDpi = entries.filter(
    e =>
      validW(e) &&
      e.qty > 0 &&
      dpiInfo({srcPx: e.source.srcPx, inches: inchesPourDpi(e), vector: e.source.srcPx === Infinity})
        .level === 'bad'
  ).length;
  const valid = entries.filter(validW);
  return {
    designs: entries.length,
    copies: placed,
    pages: planIsValid ? plan.pages.length : 0,
    fills: planIsValid ? plan.pages.map(p => p.fill) : [],
    page,
    sheetLabel: sh.ok ? sheetText(sh) : '',
    sheetId: sh.ok ? sh.id : '',
    mirror: $('mirror').checked,
    needsCutout,
    lowDpi,
    preflight: entries.filter(e =>
      entryProblems(e).some(p =>
        ['semi-transparent', 'isolated-pixels', 'white-on-white', 'thin-lines'].includes(p.code)
      )
    ).length,
    tooLarge: planIsValid ? new Set(plan.unplaced.map(u => u.id)).size : 0,
    problemCount: summarizeProblems(entries.map(entryProblems)).severe,
    sheetAreaIn2: sh.ok ? sh.w * sh.h : 0,
    costDesigns: valid
      .filter(e => e.qty > 0)
      .map(e => ({name: e.name, areaIn2: e.widthIn * heightIn(e), copies: e.qty})),
    exportBaseName: packName(),
    zipDesigns: valid.map(e => ({
      name: e.name,
      widthIn: e.widthIn,
      vector: e.source.kind === 'svg' || !!e.source.traced,
      numero: entries.indexOf(e) + 1
    }))
  };
}

/* ---------- Aperçu ---------- */
function later(ms = 250) {
  closeFill();
  markP();
  clearTimeout(timer);
  view = null;
  $('go').disabled = true;
  timer = setTimeout(recalculate, ms);
}
const wanted = () =>
  [$('outpsd').checked && 'psd', $('outpng').checked && 'png', $('outpdf').checked && 'pdf'].filter(Boolean);
function goLabel() {
  const w = wanted(),
    n = plan ? plan.pages.length : 0,
    more = n > 1 ? ' (' + n + ' pages)' : '';
  const names = {psd: 'PSD', png: 'PNG', pdf: 'PDF'};
  $('go').textContent =
    'Télécharger ' +
    (w.length
      ? w
          .map(k => names[k])
          .join(', ')
          .replace(/, ([^,]*)$/, ' et $1')
      : 'les fichiers') +
    more;
  $('go').disabled = !view || !w.length;
  $('zip').disabled = !view;
  updateMemoryWarning();
}
/** Prévient quand l'export risque de dépasser la mémoire de l'appareil (surtout sur téléphone). */
function updateMemoryWarning() {
  const el = $('memwarn');
  el.hidden = true;
  if (!plan || !plan.pages.length) return;
  const b = outlineSettings().px,
    sprites = [...new Set(plan.pages.flatMap(p => p.items.map(i => i.id)))]
      .map(id => {
        const e = getEntry(id),
          {w, h} = entryPx(e);
        return e
          ? {w: w + 2 * b, h: h + 2 * b, rot: plan.pages.some(p => p.items.some(i => i.id === id && i.rot))}
          : null;
      })
      .filter(Boolean);
  const {W: pageW} = sheetPx(sheet()),
    mo = estimateExportMb({sprites, psd: $('outpsd').checked, pageW}),
    n = memoryLevel(mo, navigator.deviceMemory);
  if (n === 'ok') return;
  el.hidden = false;
  el.classList.toggle('trop', n === 'trop');
  el.textContent =
    (n === 'trop' ? 'Export très lourd' : 'Export lourd') +
    ' (environ ' +
    Math.round(mo) +
    ' Mo de mémoire) : ' +
    ($('outpsd').checked ? 'décoche le PSD, ' : '') +
    'réduis la taille des designs ou exporte une page à la fois pour éviter un plantage.';
}

const tick = () => document.dispatchEvent(new Event('gsg:update'));
async function recalculate() {
  try {
    await updateInner();
  } finally {
    tick();
  }
}
async function updateInner() {
  const my = ++upTok,
    sh = sheet(),
    pv = $('pv'),
    g = pv.getContext('2d');
  const {W, H} = sh.ok ? sheetPx(sh) : {W: 2550, H: 3300},
    scale = W / pv.width;
  plan = null;
  view = null;
  $('go').disabled = true;
  $('zip').disabled = true;
  $('warn').textContent = '';
  const blank = () => {
    pv.height = Math.round(H / scale);
    g.clearRect(0, 0, pv.width, pv.height);
    $('pager').hidden = true;
  };
  const st = settings();
  $('newproj').hidden = !entries.length;
  refreshFix();
  if (!sh.ok) {
    blank();
    $('count').textContent = sh.why;
    goLabel();
    return;
  }
  if (!entries.length) {
    blank();
    $('count').textContent = 'Ajoute une image pour commencer';
    goLabel();
    return;
  }
  if (!st) {
    blank();
    $('count').textContent = 'Marge et espace : entre 0 et 50 mm';
    goLabel();
    return;
  }
  let masks = null;
  if (prefs.placement === 'contour') {
    say('Calcul du placement serré…');
    try {
      masks = await computeMasks(nestingCellSize(W, H), $('mirror').checked);
    } catch {
      masks = null;
    }
    say('');
    if (my !== upTok) return;
  }
  plan = planFor(sh, st, masks);
  const bad = entries.filter(e => !validW(e));
  const notes = [];
  if (bad.length)
    notes.push(
      "Taille invalide (largeur d'au moins 0,25 po, et au plus ~16 millions de pixels soit 13 × 13 po) : " +
        bad.map(e => e.name).join(', ') +
        '.'
    );
  const big = plan.unplaced.map(u => entries.find(e => e.id === u.id)).filter(Boolean);
  if (big.length)
    notes.push(
      'Trop grand pour cette feuille (ou rotation désactivée) : ' +
        big.map(e => e.name).join(', ') +
        '. Ces designs ne sont pas placés.'
    );
  const low = entries.filter(
    e =>
      validW(e) &&
      e.qty > 0 &&
      dpiInfo({srcPx: e.source.srcPx, inches: e.widthIn, vector: e.source.srcPx === Infinity}).level === 'bad'
  );
  if (low.length)
    notes.push(
      'Résolution trop basse (sous 200 DPI) : ' +
        low.map(e => e.name).join(', ') +
        '. Réduis leur taille ou vectorise-les.'
    );
  $('warn').textContent = notes.join(' ');
  const total = plan.pages.reduce((t, x) => t + x.items.length, 0);
  if (!plan.pages.length) {
    blank();
    $('count').textContent = notes.length
      ? 'Rien à placer sur cette feuille'
      : 'Quantité à 0 : rien à placer';
    goLabel();
    return;
  }
  page = Math.min(page, plan.pages.length - 1);
  $('count').textContent =
    plural(total, 'design', 'designs') +
    ' sur ' +
    plural(plan.pages.length, 'page', 'pages') +
    ' · ' +
    sheetText(sh) +
    (plan.mode === 'contour' ? ' · placement serré' : '');
  await drawPage(my, scale);
}

async function drawPage(my, scale) {
  const sh = sheet(),
    {W, H} = sheetPx(sh),
    pv = $('pv'),
    g = pv.getContext('2d'),
    st = settings(),
    mirror = $('mirror').checked;
  const pg = plan.pages[page];
  const need = [...new Set(pg.items.map(i => i.id))],
    pre = new Map();
  try {
    for (const id of need) {
      const e = getEntry(id),
        {w, h} = entryPx(e);
      pre.set(id, await previewSprites(e.source, w, h, mirror, scale, outlineSettings()));
    }
  } catch {
    if (my === upTok) $('count').textContent = 'Impossible de dessiner une des images.';
    return;
  }
  if (my !== upTok) return;
  pv.height = Math.round(H / scale);
  g.clearRect(0, 0, pv.width, pv.height);
  g.save();
  g.setLineDash([5, 4]);
  g.strokeStyle = '#d0306c';
  g.strokeRect(
    st.margin / scale,
    st.margin / scale,
    (W - 2 * st.margin) / scale,
    (H - 2 * st.margin) / scale
  );
  g.restore();
  for (const p of pg.items)
    g.drawImage(pre.get(p.id)[p.rot ? 'rot' : 'up'], p.x / scale, p.y / scale, p.w / scale, p.h / scale);
  // étiquette « format · largeur » sur chaque tuile (aperçu seulement, jamais dans les exports)
  g.save();
  g.font = '600 10px system-ui,sans-serif';
  g.textBaseline = 'middle';
  for (const p of pg.items) {
    const e = getEntry(p.id);
    if (!e || p.w / scale < 58) continue;
    const t = formatOf(e.source) + ' · ' + fmt(e.widthIn) + ' po',
      tw = g.measureText(t).width + 10,
      x = p.x / scale + 3,
      y = p.y / scale + 3;
    g.fillStyle = 'rgba(20,22,26,.78)';
    g.beginPath();
    g.roundRect ? g.roundRect(x, y, tw, 15, 7) : g.rect(x, y, tw, 15);
    g.fill();
    g.fillStyle = '#fff';
    g.fillText(t, x + 5, y + 8);
  }
  g.restore();
  const n = plan.pages.length;
  $('pager').hidden = false;
  $('pageinfo').textContent =
    'Page ' + (page + 1) + ' / ' + n + ' · ' + fmt(Math.round(pg.fill * 10) / 10) + ' % rempli';
  $('prev').disabled = page === 0;
  $('next').disabled = page >= n - 1;
  view = {sh, plan, mirror, outline: outlineSettings()};
  goLabel();
  tick();
}
const turn = d => {
  if (!plan) return;
  page = Math.max(0, Math.min(plan.pages.length - 1, page + d));
  const my = ++upTok;
  drawPage(my, sheetPx(sheet()).W / $('pv').width);
};
$('pvwrap').addEventListener('click', ev => {
  if (!plan || !view) return;
  const pg = plan.pages[page];
  if (!pg) return;
  const r = $('pv').getBoundingClientRect(),
    {W, H} = sheetPx(sheet()),
    x = ((ev.clientX - r.left) / r.width) * W,
    y = ((ev.clientY - r.top) / r.height) * H;
  let picked = null; // plusieurs cadres peuvent se chevaucher (placement serré) : on prend le plus petit sous le doigt
  for (const p of pg.items)
    if (
      x >= p.x &&
      x <= p.x + p.w &&
      y >= p.y &&
      y <= p.y + p.h &&
      (!picked || p.w * p.h < picked.w * picked.h)
    )
      picked = p;
  if (picked) openEditor(picked.id);
});
$('prev').addEventListener('click', () => turn(-1));
$('next').addEventListener('click', () => turn(1));

/* ---------- Remplir l'espace libre ---------- */
let fillProposal = null;
const updateAllCards = () => {
  for (const e of entries) {
    refreshItem(e);
    if (e.el) {
      e.el.querySelector('.w').value = fmt(e.widthIn);
      e.el.querySelector('.q').value = e.qty;
    }
  }
  syncSize();
};
function closeFill() {
  fillProposal = null;
  $('fillcard').hidden = true;
}
$('fillgo').addEventListener('click', () => {
  const st = settings(),
    sh = sheet();
  if (!st || !sh.ok) {
    toast("Vérifie d'abord la taille de la feuille et les marges");
    return;
  }
  const {W, H} = sheetPx(sh),
    designs = entries.filter(validW).map(e => ({id: e.id, ...slotPx(e), qty: e.qty, rotate: e.rotate}));
  const r = proposeFill({pageW: W, pageH: H, margin: st.margin, gap: st.gap, designs});
  const pts = x => fmt(Math.round(x));
  if (!r) {
    fillProposal = null;
    $('filltxt').textContent = designs.some(d => d.qty > 0)
      ? "Rien à ajouter : il n'y a pas de place pour une copie de plus dans la dernière page."
      : "Ajoute d'abord un design à la feuille.";
    $('fillok').hidden = true;
    $('fillno').textContent = 'Fermer';
  } else {
    fillProposal = r;
    const total = r.additions.reduce((t, a) => t + a.count, 0);
    $('filltxt').textContent =
      plural(total, 'copie', 'copies') +
      ' dans les trous de la dernière page : ' +
      r.additions.map(a => (getEntry(a.id) || {name: '?'}).name + ' ×' + a.count).join(', ') +
      '. Remplissage de la dernière page : ' +
      pts(r.before) +
      ' % → ' +
      pts(r.after) +
      ' % (+' +
      pts(r.gain) +
      ' points).';
    $('fillok').hidden = false;
    $('fillno').textContent = 'Ne rien changer';
  }
  $('fillcard').hidden = false;
  $('fillcard').scrollIntoView({block: 'nearest', behavior: 'smooth'});
});
$('fillno').addEventListener('click', closeFill);
$('fillok').addEventListener('click', () => {
  const r = fillProposal;
  if (!r) return;
  const snap = snapshot(entries);
  let total = 0;
  for (const a of r.additions) {
    const e = getEntry(a.id);
    if (e) {
      e.qty += a.count;
      total += a.count;
    }
  }
  closeFill();
  updateAllCards();
  later(0);
  buzz();
  toast(plural(total, 'copie ajoutée', 'copies ajoutées'), {
    label: 'Annuler',
    run: () => {
      restore(entries, snap);
      updateAllCards();
      later(0);
    }
  });
});

/* ---------- Export ---------- */
for (const id of ['outpsd', 'outpng', 'outpdf'])
  $(id).addEventListener('change', () => {
    goLabel();
    markP();
  });
$('pack').addEventListener('input', markP);
const pause = ms => new Promise(r => setTimeout(r, ms));
/** Rend la main au navigateur toutes les ~24 ms et s'arrête net si la personne a annulé. */
const yieldWithCancel = signal => {
  const b = budget(24);
  return async () => {
    if (signal.aborted) throw new CancellationError();
    return b();
  };
};
const mo = blob => (blob.size / 1048576).toFixed(1).replace('.', ',') + ' Mo';

/** Pixels de chaque design de la vue, une seule fois (à l'endroit, et tourné si une copie l'est). */
async function renderSprites(v, yieldNow = async () => {}) {
  const sprites = new Map();
  for (const id of new Set(v.plan.pages.flatMap(p => p.items.map(i => i.id)))) {
    const e = getEntry(id),
      {w, h} = entryPx(e),
      rot = v.plan.pages.some(p => p.items.some(i => i.id === id && i.rot));
    sprites.set(id, await entrySprites(e.source, w, h, v.mirror, rot, v.outline));
    await yieldNow();
  }
  return sprites;
}
const polysCache = new WeakMap();
const vecCache = new Map(),
  svgFallbacks = new Map(); // conversion SVG → PDF par source ; designs restés en image (avec la raison)
let vectorCount = 0;
/** Conversion vectorielle d'un design pour le PDF, ou null (désactivée, contour raster, SVG trop complexe : le design reste en image). */
function vectorOf(e, outline) {
  if (prefs.pdfVec === false || outline.px > 0 || !e.source.vec || !e.source.vec.text) return null;
  const k = e.source.id + ':' + e.source.version;
  if (!vecCache.has(k)) {
    vecCache.set(k, convertSvgToPdf(e.source.vec.text));
    if (vecCache.size > 80) vecCache.delete(vecCache.keys().next().value);
  }
  const r = vecCache.get(k);
  if (!r.ok) {
    svgFallbacks.set(e.name, r.reason);
    return null;
  }
  return r;
}
const vectorReport = () => {
  const r = [...svgFallbacks].map(([n, reason]) => n + ' (' + reason + ')');
  const t =
    (vectorCount ? ' Vectoriel dans le PDF : ' + plural(vectorCount, 'copie', 'copies') + '.' : '') +
    (r.length ? ' Gardés en image dans le PDF : ' + r.join(' ; ') + '.' : '');
  return t;
};
/** Un fichier de feuille (une page, un format). Aucun canvas : composition ligne par ligne. */
async function sheetFile(v, sprites, planes, n, kind, baseName, yieldNow) {
  const {W, H} = sheetPx(v.sh),
    pg = v.plan.pages[n];
  const placed = pg.items.map(it => {
    const sp = sprites.get(it.id);
    return {x: it.x, y: it.y, ...(it.rot ? sp.rot : sp.up), name: it.id, copy: it.copy};
  });
  const name = sheetFileName(baseName, v.sh.id, n + 1, kind, v.mirror);
  if (kind === 'psd') {
    const items = pg.items.map(it => {
      const sp = sprites.get(it.id),
        s = it.rot ? sp.rot : sp.up;
      if (!planes.has(s)) planes.set(s, planesOf(s));
      return {x: it.x, y: it.y, sprite: planes.get(s), name: getEntry(it.id).name + ' ' + (it.copy + 1)};
    });
    return {name, blob: await buildPSDAsync(W, H, items, yieldNow)};
  }
  const row = new Uint8ClampedArray(W * 4);
  let rows = y => {
    composeRow(placed, y, W, row, v.plan.mode === 'contour');
    return row;
  };
  if (kind === 'png') return {name, blob: await encodePngRows(W, H, rows, DPI, yieldNow)};
  // SVG : dessinés en vectoriel par-dessus l'image ; les autres designs restent dans l'image
  const vecItems = [],
    vec = new Map();
  for (const it of pg.items) {
    const e = getEntry(it.id);
    if (!vec.has(it.id)) vec.set(it.id, e ? vectorOf(e, v.outline) : null);
    if (vec.get(it.id)) vecItems.push(it);
  }
  let vectors = null;
  if (vecItems.length) {
    const ops = [],
      seen = new Map();
    for (const it of vecItems) {
      const r = vec.get(it.id),
        e = getEntry(it.id),
        m = pdfMatrix({
          vb: e.source.vec.vb,
          w: it.rot ? it.h : it.w,
          h: it.rot ? it.w : it.h,
          x: it.x,
          y: it.y,
          rot: it.rot,
          mirror: v.mirror,
          pageH: H,
          dpi: DPI
        });
      ops.push('q ' + m.join(' ') + ' cm\n' + r.ops + '\nQ');
      for (const a of r.alphas) seen.set(a.join('_'), a);
    }
    vectors = {ops: ops.join('\n'), alphas: [...seen.values()]};
    vectorCount += vecItems.length;
    const kept = new Set(vecItems);
    const row2 = new Uint8ClampedArray(W * 4),
      remaining = placed.filter((p, i) => !kept.has(pg.items[i]));
    rows = y => {
      composeRow(remaining, y, W, row2, v.plan.mode === 'contour');
      return row2;
    };
  }
  const cuts = [];
  if (prefs.cutLines)
    for (const it of pg.items) {
      // lignes de découpe : contour de chaque copie, décalé à sa place sur la page
      const s = it.rot ? sprites.get(it.id).rot : sprites.get(it.id).up;
      if (!polysCache.has(s)) polysCache.set(s, extractPolygons(s.rgba, s.w, s.h));
      for (const poly of polysCache.get(s)) cuts.push(poly.map(([x, y]) => [it.x + x, it.y + y]));
      await yieldNow();
    }
  return {name, blob: await buildPdfRows(W, H, rows, DPI, yieldNow, cuts, vectors)};
}
const exportName = v => {
  const p = $('pack').value.trim();
  if (p) return p;
  const f = entries.find(e => v.plan.pages[0].items.some(i => i.id === e.id));
  return f ? f.name : 'pack';
};

$('go').addEventListener('click', async () => {
  if (!view || !wanted().length) return;
  svgFallbacks.clear();
  vectorCount = 0;
  const v = view,
    pk = exportName(v),
    done = [],
    kinds = wanted(),
    total = v.plan.pages.length * kinds.length;
  $('go').disabled = true;
  $('zip').disabled = true;
  try {
    const r = await withProgress(
      'Préparation des images…',
      async ({signal, update}) => {
        const yieldNow = yieldWithCancel(signal);
        say('Préparation des images…');
        await pause(40);
        const sprites = await renderSprites(v, yieldNow),
          planes = new Map();
        let i = 0;
        for (let n = 0; n < v.plan.pages.length; n++)
          for (const kind of kinds) {
            const t =
              'Création du ' +
              kind.toUpperCase() +
              (v.plan.pages.length > 1 ? ' (page ' + (n + 1) + ' / ' + v.plan.pages.length + ')' : '');
            update(t, i, total);
            say(t + '…');
            await pause(40);
            const f = await sheetFile(v, sprites, planes, n, kind, pk, yieldNow);
            await saveFile(f.blob, f.name);
            done.push(f.name + ' (' + mo(f.blob) + ')');
            i++;
            update(undefined, i, total);
            await pause(250);
          }
        return true;
      },
      {total}
    );
    say(
      r === null
        ? done.length
          ? done.length + " fichier(s) enregistré(s) avant l'annulation."
          : 'Export annulé : aucun fichier créé.'
        : 'Prêt : ' + done.join(', ') + '.' + vectorReport()
    );
  } catch (e) {
    say((done.length ? done.length + ' fichier(s) enregistré(s). ' : '') + why(e));
  }
  goLabel();
});

const zipOptions = () => ({
  indiv: $('zindiv').checked,
  svg: $('zsvg').checked,
  png: $('outpng').checked,
  psd: $('outpsd').checked,
  pdf: $('outpdf').checked,
  mock: $('zmock').checked
});
$('zip').addEventListener('click', async () => {
  if (!view) return;
  svgFallbacks.clear();
  vectorCount = 0;
  const v = view,
    pk = exportName(v),
    files = [],
    o = zipOptions(),
    valid = entries.filter(validW);
  if (
    !zipContents({
      pack: pk,
      sheet: v.sh.id,
      pages: v.plan.pages.length,
      mirror: v.mirror,
      designs: valid.map(e => ({name: e.name, widthIn: e.widthIn, vector: true})),
      options: o
    }).length
  ) {
    say('Coche au moins un type de fichier pour le ZIP.');
    return;
  }
  $('go').disabled = true;
  $('zip').disabled = true;
  const kinds = ['png', 'psd', 'pdf'].filter(k => o[k]);
  const total = (o.indiv ? valid.length : 0) + v.plan.pages.length * kinds.length + (o.mock ? 1 : 0) + 1;
  try {
    const zip = await withProgress(
      'Préparation des images…',
      async ({signal, update}) => {
        const yieldNow = yieldWithCancel(signal);
        let i = 0;
        const nextStep = t => {
          update(t, i, total);
          say(t + '…');
          i++;
        };
        say('Préparation des images…');
        await pause(40);
        if (o.indiv)
          for (let k = 0; k < valid.length; k++) {
            const e = valid[k],
              {w, h} = entryPx(e);
            nextStep('Design ' + (k + 1) + ' / ' + valid.length);
            await pause(20);
            const rgba = await entryRgba(e.source, w, h, v.mirror);
            await yieldNow();
            files.push({
              name: pngFileName(pk, entries.indexOf(e) + 1, e.widthIn, DPI, v.mirror),
              data: await encodePngRows(w, h, y => rgba.subarray(y * w * 4, (y + 1) * w * 4), DPI, yieldNow)
            });
          }
        if (o.svg)
          for (const e of valid) {
            const src = e.source,
              text = src.kind === 'svg' ? src.svgRaw.text : src.traced && src.traced.text;
            if (text)
              files.push({
                name: svgFileName(pk, entries.indexOf(e) + 1, e.widthIn),
                data: new TextEncoder().encode(text)
              });
          }
        if (kinds.length) {
          const sprites = await renderSprites(v, yieldNow),
            planes = new Map();
          for (let n = 0; n < v.plan.pages.length; n++)
            for (const kind of kinds) {
              nextStep('Feuille ' + (n + 1) + ' / ' + v.plan.pages.length + ' : ' + kind.toUpperCase());
              await pause(20);
              const f = await sheetFile(v, sprites, planes, n, kind, pk, yieldNow);
              files.push({name: f.name, data: f.blob});
            }
        }
        if (o.mock) {
          nextStep('Mockups et annonce');
          await pause(20);
          const mini = [];
          for (const e of valid) {
            const {w, h} = entryPx(e),
              k = Math.min(1, 700 / Math.max(w, h)),
              tw = Math.max(1, Math.round(w * k)),
              th = Math.max(1, Math.round(h * k));
            const rgba = await entryRgba(e.source, tw, th, false),
              c = document.createElement('canvas');
            c.width = tw;
            c.height = th;
            c.getContext('2d').putImageData(
              new ImageData(
                new Uint8ClampedArray(rgba.buffer.slice(rgba.byteOffset, rgba.byteOffset + tw * th * 4)),
                tw,
                th
              ),
              0,
              0
            );
            mini.push(c);
            await yieldNow();
          }
          const usage = prefs.mode === 'dtf' ? 'DTF gang sheet' : 'Sublimation';
          const imgs = await createMockupImages(mini, {pack: pk, n: valid.length, usage}, yieldNow);
          for (const im of imgs)
            files.push({
              name: mockupFileName(pk, im.mockupKind),
              data: new Uint8Array(await im.blob.arrayBuffer())
            });
          const l = listing({
            pack: pk,
            mode: prefs.mode,
            mirror: v.mirror,
            sheet: (presetById(v.sh.id) || {}).label || v.sh.id,
            pages: v.plan.pages.length,
            designs: valid.map(e => ({
              name: e.name,
              widthIn: e.widthIn,
              vector: e.source.kind === 'svg' || !!e.source.traced
            })),
            options: o
          });
          files.push({name: listingFileName(pk), data: new TextEncoder().encode(l.text)});
        }
        nextStep('Assemblage du ZIP');
        await pause(20);
        return buildZip(files);
      },
      {total}
    );
    if (zip === null) say('Export annulé : aucun fichier créé.');
    else {
      await saveFile(zip, slug(pk, 'pack') + '_pack.zip');
      say('Pack prêt : ' + files.length + ' fichiers, ' + mo(zip) + '.' + vectorReport());
      buzz(30);
      toast('Pack exporté : ' + files.length + ' fichiers');
    }
  } catch (e) {
    say(why(e));
  }
  goLabel();
});

/* ---------- Réglages de la feuille ---------- */
$('file').addEventListener('change', e => {
  addFiles(e.target.files);
  e.target.value = '';
});
for (const ev of ['dragover', 'dragleave', 'drop'])
  $('drop').addEventListener(ev, e => {
    e.preventDefault();
    $('drop').classList.toggle('over', ev === 'dragover');
    if (ev === 'drop') addFiles(e.dataTransfer.files);
  });
for (const id of ['margin', 'gap', 'bord', 'cw', 'ch'])
  $(id).addEventListener('input', () => {
    page = 0;
    later();
  });
$('bord').addEventListener('change', () => {
  page = 0;
  later();
});
$('mirror').addEventListener('change', () => later(0));
$('sheet').innerHTML =
  PRESETS.map(
    p => '<option value="' + p.id + '">' + p.label + (p.note ? ' (' + p.note + ')' : '') + '</option>'
  ).join('') + '<option value="custom">Taille personnalisée…</option>';
$('sheet').addEventListener('change', () => {
  $('customRow').hidden = $('sheet').value !== 'custom';
  page = 0;
  later(0);
});
document.querySelectorAll('input[name=bg]').forEach(r =>
  r.addEventListener('change', () => {
    $('pv').className = 'bg-' + document.querySelector('input[name=bg]:checked').value;
    markP();
  })
);
goLabel();
applyDefaults();
initLot({
  entries: () => entries,
  problemsOf: entryProblems,
  removeEntries,
  cutout: async (s, signal) => {
    await detourerAuto(s, signal);
    for (const x of entries)
      if (x.source === s) {
        refreshItem(x);
        paintThumb(x);
      }
  },
  restoreBackground,
  createVariants,
  refreshAll: () => {
    for (const e of entries) {
      refreshItem(e);
      const li = e.el;
      if (li) {
        li.querySelector('.w').value = fmt(e.widthIn);
        li.querySelector('.q').value = e.qty;
      }
    }
    syncSize();
  },
  later: () => later(),
  toast,
  buzz,
  progress: withProgress
});
initRecipes({
  applyBatch: r => {
    applyRecipeSettings(r);
  },
  currentSettings: () => ({
    mode: prefs.mode,
    sheet: $('sheet').value,
    mirror: $('mirror').checked,
    margin: $('margin').value,
    gap: $('gap').value,
    outline: $('bord').value,
    outlineColor: prefs.outlineColor,
    cutLines: !!prefs.cutLines,
    placement: prefs.placement,
    outputs: {
      indiv: $('zindiv').checked,
      svg: $('zsvg').checked,
      png: $('outpng').checked,
      psd: $('outpsd').checked,
      pdf: $('outpdf').checked
    }
  }),
  widthForAll: po => {
    const l = entries.filter(e => e.source.srcPx !== undefined);
    for (const e of l) setWidth(e, po);
    later();
    return l.length;
  },
  toast,
  buzz
});
initUi({
  state: uiState,
  saveNow: () => (saver ? saver.flush() : null),
  setPage: n => {
    page = n;
    const my = ++upTok;
    if (plan) drawPage(my, sheetPx(sheet()).W / $('pv').width);
  },
  refresh: () => later(0),
  editorClosed: () => {
    for (const e of entries) {
      refreshItem(e);
      paintThumb(e);
    }
    refreshFix();
    later(0);
  },
  beforeAfter: v => {
    baOn = v;
    drawEditor();
  },
  toolChanged: n => {
    edTool = n;
    syncTool();
    drawEditor();
  }
});
recalculate();
initSaver();
