/* global ImageTracer */
// Interface : plusieurs designs sur une ou plusieurs feuilles, export PSD / PNG.
import {t, dateLocale, formatList, applyTranslations} from './i18n.js';
import {DPI, mmToPx, fmt, inch, dims, parseNum} from './units.js';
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
import {initBulk} from './bulk-ui.js';
import {
  heightIn,
  changeWidth,
  changeHeight,
  inchesForDpi,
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
let selectedId = null,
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
  if (v === 'custom') return customSheet(num('customWidth'), num('customHeight'));
  const p = presetById(v);
  return {ok: true, w: p.w, h: p.h, id: p.id};
}
const sheetPx = sh => toPx(sh.w, sh.h);
const sheetText = sh => dims(sh.w, sh.h);
const entryPx = e => {
  const w = Math.max(1, Math.round(e.widthIn * DPI));
  return {w, h: Math.max(1, Math.round(heightIn(e) * DPI))};
};
/** Contour demandé (px à 300 DPI + couleur) : seulement sur les feuilles, jamais sur les fichiers individuels. */
const outlineSettings = () => {
  const mm = num('outlineWidth');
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
const say = text => {
  $('msg').textContent = text;
};
const vsay = text => {
  $('vmsg').textContent = text;
};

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
  const mime = (src.blob && src.blob.type) || '',
    n = (src.blob && src.blob.name) || '';
  if (/jpe?g/i.test(mime) || /\.jpe?g$/i.test(n)) return 'JPG';
  if (/webp/i.test(mime) || /\.webp$/i.test(n)) return 'WebP';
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

/** Text of the DPI badge on a design card. */
function dpiBadgeText(info, sizeIsValid) {
  if (info.vector) return t('card.vector');
  return sizeIsValid ? info.dpi + ' DPI' : t('card.invalidSize');
}
const isSelecting = () => document.body.classList.contains('selecting');

/** Width / height / quantity steppers of a design card, with their limits and number formats. */
function bindCardSteppers(e, q) {
  const roundedHundredths = v => fmt(Math.round(v * 100) / 100),
    bounds = {step: 0.1, min: 0.25, max: 40};
  bindStepper({
    ...bounds,
    minus: q('.wm'),
    plus: q('.wp'),
    input: q('.w'),
    get: () => e.widthIn,
    set: v => setWidthUi(e, v),
    format: fmt
  });
  bindStepper({
    ...bounds,
    minus: q('.hm'),
    plus: q('.hp'),
    input: q('.h'),
    get: () => heightIn(e),
    set: v => setHeightUi(e, v),
    format: roundedHundredths
  });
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
}

/** Click and swipe actions of a design card: open the editor, link toggle, fill sheet, duplicate, delete. */
function bindCardActions(e, q) {
  const inner = q('.in');
  inner.addEventListener('click', ev => {
    if (isSelecting()) return;
    if (!ev.target.closest('input,button,label')) openEditor(e.id);
  });
  q('.nm').addEventListener('input', ev => {
    e.name = ev.target.value;
    markP();
  });
  q('.lk').addEventListener('click', () => toggleLinked(e));
  q('.lkhint').addEventListener('click', () => resetProp(e));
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
      if (!isSelecting()) duplicate(e);
    },
    right: () => {
      if (!isSelecting()) removeEntry(e);
    }
  });
}

function itemEl(e) {
  const li = document.createElement('li');
  li.className = 'item';
  li.dataset.id = e.id;
  li.append(document.getElementById('designCardTemplate').content.cloneNode(true));
  applyTranslations(li);
  const q = selector => li.querySelector(selector);
  q('.nm').value = e.name;
  q('.w').value = fmt(e.widthIn);
  q('.h').value = fmt(Math.round(heightIn(e) * 100) / 100);
  q('.q').value = e.qty;
  bindCardActions(e, q);
  bindCardSteppers(e, q);
  e.el = li;
  paintThumb(e);
  return li;
}
function duplicate(e) {
  const c = {...e, id: nextEntry++, name: t('library.copyOf', {name: e.name})};
  entries.splice(entries.indexOf(e) + 1, 0, c);
  renderList();
  later();
  buzz();
  toast(t('app.designDuplicated', {name: e.name}));
}
function refreshItem(e) {
  const li = e.el;
  if (!li) return;
  const ok = validW(e),
    s = e.source,
    info = dpiInfo({srcPx: s.srcPx, inches: inchesForDpi(e), vector: s.srcPx === Infinity});
  const linked = e.linked !== false,
    lk = li.querySelector('.lk'),
    hint = li.querySelector('.lkhint');
  lk.setAttribute('aria-pressed', String(linked));
  lk.classList.toggle('off', !linked);
  lk.setAttribute('aria-label', linked ? t('card.proportionsLinked') : t('card.proportionsUnlinked'));
  hint.hidden = !isStretched(e);
  hint.textContent = isStretched(e) ? t('card.stretched') : '';
  li.querySelector('.chip.fmt').textContent = formatOf(s);
  const b = li.querySelector('.dpi');
  b.className = 'dpi ' + info.level;
  b.textContent = dpiBadgeText(info, ok);
  b.title = info.vector ? t('card.resizedLossless') : t('card.maxAt300', {max: fmt(info.maxIn)});
  const st = li.querySelector('.chip.st'),
    isOpaque = s.backgroundState() === 'opaque';
  st.className = 'chip st ' + (isOpaque ? 'warn' : 'ok');
  st.textContent = isOpaque ? t('card.needsCutout') : t('card.ready');
  st.title = s.backgroundState() === 'removed' ? t('card.backgroundRemovedAuto') : '';
  li.querySelector('canvas.th').classList.toggle(
    'solid',
    s.kind === 'raster' && !s.rmbg && !!s.opaqueBackground
  );
  li.classList.toggle('sel', e.id === selectedId);
}
async function paintThumb(e) {
  try {
    const c = await e.source.thumb(76),
      thumb = e.el.querySelector('canvas.th'),
      g = thumb.getContext('2d');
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
  if (selectedId === e.id) {
    selectedId = null;
    if (entries.length) select(entries[0].id);
    else showSubject();
  }
  renderList();
  later();
  const hideTimer = setTimeout(finish, 5200);
  toast(t('app.designRemoved', {name: e.name}), {
    label: t('common.undo'),
    run: () => {
      clearTimeout(hideTimer);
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
  if (selectedId && !entries.some(x => x.id === selectedId)) {
    selectedId = null;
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
    cw: $('customWidth').value,
    ch: $('customHeight').value,
    margin: $('margin').value,
    gap: $('gap').value,
    outline: $('outlineWidth').value,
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
    ['cw', 'customWidth'],
    ['ch', 'customHeight'],
    ['margin', 'margin'],
    ['gap', 'gap'],
    ['outline', 'outlineWidth'],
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
  const savedText = r.ok ? t('save.saved') : t('save.notSaved');
  $('saved').textContent = r.paused ? '' : savedText;
  $('saved').title = r.ok ? t('save.projectSavedOnDevice') : t('save.autosaveFailed', {error: r.error});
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
      $('resumeinfo').textContent = t('app.resumeInfo', {
        designs: t('count.designs', {count: n}),
        date: d.toLocaleDateString(dateLocale()),
        time: d.toLocaleTimeString(dateLocale(), {hour: '2-digit', minute: '2-digit'})
      });
      $('resume').hidden = false;
    }
  } catch (err) {
    $('saved').textContent = t('save.notSaved');
    $('saved').title = t('save.autosaveUnavailable', {err: (err && err.message) || err});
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
  say(t('save.loadingProject'));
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
      say(t('save.designUnreadable', {err: (err && err.message) || err}));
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
  selectedId = null;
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
  await saveVersion(t('project.beforeNew'));
  clearState();
  applyDefaults();
  renderList();
  if (saver) {
    await saver.clear();
    saver.paused = false;
  }
  say(t('project.newProject'));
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
armed($('newproj'), t('project.confirmEraseAll'), newProject);
armed($('resumeno'), t('project.confirmEraseProject'), newProject);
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
    li.textContent = t('project.nothingSaved');
    ul.append(li);
    return;
  }
  for (const m of l) {
    const li = document.createElement('li'),
      d = new Date(m.date);
    const typeBadge = document.createElement('span');
    typeBadge.className = 'pjtype ' + m.type;
    typeBadge.textContent = TYPES[m.type];
    const name = document.createElement('b');
    name.textContent = m.name;
    const inf = document.createElement('small');
    inf.textContent =
      d.toLocaleDateString('fr-CA', {day: 'numeric', month: 'short'}) +
      ' ' +
      d.toLocaleTimeString('fr-CA', {hour: '2-digit', minute: '2-digit'}) +
      ' · ' +
      t('count.designs', {count: m.designCount}) +
      ' · ' +
      mo2(m.bytes);
    const openButton = document.createElement('button');
    openButton.type = 'button';
    openButton.className = 'btn small';
    openButton.textContent = m.type === 'template' ? t('library.use') : t('library.open');
    const sup = document.createElement('button');
    sup.type = 'button';
    sup.className = 'btn quiet small';
    sup.textContent = t('common.delete');
    sup.setAttribute('aria-label', t('project.deleteItem', {name: m.name}));
    openButton.addEventListener('click', () => openSavedProject(m));
    armed(sup, t('project.confirm'), async () => {
      await bib.remove(m.id);
      refreshProjectList();
    });
    li.append(typeBadge, name, inf, openButton, sup);
    ul.append(li);
  }
}
/** Remplace le projet en cours (après en avoir gardé une version). */
async function replaceProject(saved, message) {
  await saveVersion(t('project.beforeOpening'));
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
    toast(t('project.cannotReopen', {name: m.name}));
    return;
  }
  await replaceProject({project: e.project, sources: e.records}, t('project.opened', {name: m.name}));
}
async function saveProjectState(type, name, message) {
  if (!bib) {
    toast(t('project.saveFailedNoStorage'));
    return;
  }
  if (!entries.length) {
    toast(t('project.addDesignsFirst'));
    return;
  }
  try {
    await bib.save({type, name, ...projectState()});
    refreshProjectList();
    buzz();
    toast(message);
    $('projcard').open = true;
  } catch (err) {
    toast(t('save.failed', {reason: (err && err.message) || t('project.notEnoughSpace')}));
  }
}
const packDisplayName = () =>
  $('pack').value.trim() || (entries[0] ? entries[0].name : t('project.defaultName'));
$('pjver').addEventListener('click', () =>
  saveProjectState('version', versionName(new Date()), t('project.versionSaved'))
);
$('pjdup').addEventListener('click', async () => {
  const l = bib ? await bib.list() : [];
  saveProjectState(
    'copy',
    copyName(
      packDisplayName(),
      l.map(x => x.name)
    ),
    t('project.copySaved')
  );
});
$('pjmod').addEventListener('click', async () => {
  const l = bib ? await bib.list() : [],
    base = t('project.templateName', {packDisplayName: packDisplayName()});
  saveProjectState(
    'template',
    l.some(x => x.name === base)
      ? copyName(
          base,
          l.map(x => x.name)
        )
      : base,
    t('project.templateSaved')
  );
});
$('pjexp').addEventListener('click', async () => {
  if (!entries.length) {
    toast(t('project.addDesignsFirst'));
    return;
  }
  try {
    const blob = await buildZip(await packProjectFile(projectState()));
    await saveFile(blob, slug(packDisplayName(), 'projet') + '.gangsheet');
    toast(t('project.fileExported', {size: mo2(blob.size)}));
  } catch (err) {
    toast(t('project.exportFailed', {reason: (err && err.message) || err}));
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
      t('project.imported', {name: f.name.replace(/\.[a-z]+$/i, '')})
    );
  } catch (err) {
    toast(t('project.importFailed', {reason: (err && err.message) || err}));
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
const importMsg = message => {
  $('importmsg').textContent = message;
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
        if (!imgs.length) errors.push(t('import.noImage', {name: f.name}));
        for (const c of imgs.slice(0, 300)) {
          const ext = c.name.split('.').pop().toLowerCase();
          files.push(new File([c.data], c.name.split('/').pop(), {type: MIME[ext] || ''}));
        }
        if (imgs.length > 300) errors.push(t('import.onlyFirst300', {name: f.name}));
      } catch (err) {
        errors.push('« ' + f.name + ' » : ' + ((err && err.message) || t('import.zipUnreadable')));
      }
    } else if (isImageFile(f)) files.push(f);
    else {
      skipped++;
      errors.push(t('import.unsupportedFormat', {name: f.name || 'fichier'}));
    }
  }
  return {files, skipped, errors};
}

/** Reads one image file into a source and a new design entry (the first design fills the sheet). */
async function importFile(file, releaseSource) {
  const src = await Source.fromFile(file);
  src.onChange = () => sourceChanged(src);
  await src.signature();
  sources.set(src.id, src);
  markS(src);
  const ratio = src.ratio,
    name = uniqueName(
      cleanName(file.name),
      entries.map(x => x.name)
    ),
    entry = {id: nextEntry++, source: src, name, widthIn: ratio >= 1 ? 2 : 2 * ratio, qty: 1, rotate: true};
  if (!entries.length) {
    const st = settings();
    if (st) entry.qty = Math.max(1, capacity(entry, st));
  }
  entries.push(entry);
  if (releaseSource) src.release();
}

/** Import result line: designs added, how many need fixing, and the errors met. */
function importSummary(added, errors) {
  const fixCount = summarizeProblems(entries.map(entryProblems)).designs,
    addedText = added
      ? t('count.designsAdded', {count: added}) +
        ' · ' +
        (fixCount ? t('import.toFix', {count: fixCount}) : t('import.nothingToFix'))
      : t('import.noneAdded');
  return addedText + (errors.length ? ' · ' + errors.join(' ') : '').replace(/\.*$/, '') + '.';
}

async function addFiles(inputFiles) {
  const list = [...inputFiles];
  if (!list.length) return;
  if (pendingResume) await resumeProject();
  say('');
  importMsg(t('import.reading'));
  const {files, errors} = await expandZips(list);
  let added = 0;
  const before = entries.length;
  for (const [k, file] of files.entries()) {
    try {
      importMsg(t('import.progress', {index: k + 1, total: files.length, name: file.name}));
      await importFile(file, files.length > 1);
      added++;
    } catch (err) {
      errors.push('« ' + file.name + ' » : ' + ((err && err.message) || t('import.cannotRead')));
    }
  }
  if (added) {
    renderList();
    await select(entries[entries.length - added].id);
  }
  refreshFix();
  importMsg(importSummary(added, errors));
  if (added && entries.length > before) later();
}

/** Coller : événement « paste » (ordinateur) ou bouton « Coller une image » (téléphone). */
const pastedImageName = (blob, i) =>
  new File(
    [blob],
    t('import.pastedImage', {
      index: i ? ' ' + (i + 1) : '',
      ext: (blob.type.split('/')[1] || 'png').replace('jpeg', 'jpg').replace('svg+xml', 'svg')
    }),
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
    importMsg(t('import.pasteBlocked'));
    return;
  }
  try {
    const out = [];
    for (const item of await navigator.clipboard.read()) {
      const imageType = item.types.find(x => /^image\/(png|jpeg|webp|svg\+xml)$/.test(x));
      if (imageType) out.push(pastedImageName(await item.getType(imageType), out.length));
    }
    if (!out.length) {
      importMsg(t('import.clipboardNoImage'));
      return;
    }
    await addFiles(out);
  } catch {
    importMsg(t('import.pasteDenied'));
  }
});

/* ---------- Problems to fix ---------- */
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
    widthIn: inchesForDpi(e),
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
  remove: t('editor.remove'),
  cutout: t('editor.cutOut'),
  shrink: t('editor.shrink'),
  fitToSheet: t('editor.fitToSheet'),
  keep: t('editor.keep'),
  threshold: t('editor.edgeSharpness'),
  removeDust: t('editor.cleanDust')
};
/** Préflight : l'analyse des pixels se fait une image à la fois, sans bloquer l'écran, puis « À fixProblem » se met à jour. */
const dpiReel = e => e.source.srcPx / Math.max(0.05, inchesForDpi(e));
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
  const update = (message, f, n) => {
    if (message !== undefined) label = message;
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
      toast(t('editor.cancelledNothingChanged'));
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
      progress: text => {
        onStage(text);
        progress && progress(text);
      },
      tools: {tracer: availableTracer()}
    }
  );

/** Automatic background cut-out of a design, without opening the editor. */
async function autoCutout(src, signal) {
  await src.ensureWork();
  await src.initMaskAsync(maskRunner(signal)); // si on annule, rien n'est modifié
  src.rmbg = true;
  src.maskVersion++;
  src.dropSvg();
  await src.prepare();
  markS(src);
  if (cur() !== src) src.release();
}
/** Refreshes the card and thumbnail of every design that uses this source. */
function refreshSourceCards(source) {
  for (const x of entries) {
    if (x.source !== source) continue;
    refreshItem(x);
    paintThumb(x);
  }
}

/** Turns an automatic print fix on or off on a source, and invalidates its cached images. */
function setSourceFix(source, flag, on) {
  source[flag] = on;
  source.version++;
  source._up = null;
  source._th = null;
  markS(source);
}

const SOURCE_FIXES = {
  threshold: {flag: 'fixAlphaThreshold', message: 'editor.sharpEdges'},
  removeDust: {flag: 'fixDust', message: 'editor.dustRemoved'}
};

/** Applies a one-tap source fix (sharp edges, dust removal) with an undo button in the toast. */
function applySourceFix(source, action) {
  const {flag, message} = SOURCE_FIXES[action];
  setSourceFix(source, flag, true);
  refreshSourceCards(source);
  buzz();
  toast(t(message), {
    label: t('common.undo'),
    run: () => {
      setSourceFix(source, flag, false);
      later(0);
      refreshFix();
    }
  });
  later(0);
}

/** Largest width (inches) at which the design still fits the printable area of the sheet. */
function widthToFitSheet(e, st, sh) {
  const {W, H} = sheetPx(sh),
    areaW = W - 2 * st.margin,
    areaH = H - 2 * st.margin,
    w = e.widthIn * DPI,
    h = heightIn(e) * DPI,
    k = Math.max(Math.min(areaW / w, areaH / h), Math.min(areaH / w, areaW / h));
  return Math.max(0.25, Math.floor(e.widthIn * Math.min(1, k) * 100) / 100);
}

/** Fix handlers by action id. Returning false means nothing changed, so the caller skips the relayout. */
const FIX_ACTIONS = {
  async cutout(e, source) {
    const done = await withProgress(t('editor.cutout'), ({signal}) => autoCutout(source, signal));
    if (done === null) return false;
    refreshSourceCards(source);
    if (cur() === source) showSubject();
    return true;
  },
  threshold: (e, source) => applySourceFix(source, 'threshold'),
  removeDust: (e, source) => applySourceFix(source, 'removeDust'),
  shrink(e, source) {
    const maxIn = maxInches(source.srcPx);
    if (maxIn >= 0.25) setWidth(e, (maxIn * e.widthIn) / inchesForDpi(e));
  },
  fitToSheet(e) {
    const sh = sheet(),
      st = settings();
    if (!sh.ok || !st) return false;
    setWidth(e, widthToFitSheet(e, st, sh));
  }
};

async function fixProblem(e, action) {
  if (action === 'remove') {
    removeEntry(e);
    return;
  }
  const handler = FIX_ACTIONS[action];
  if (handler && (await handler(e, e.source)) === false) return;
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
  $('fixTitle').textContent = r.designs ? t('fix.toFix', {designs: r.designs}) : t('fix.importInfo');
  problemRows.sort(
    (a, b) =>
      ['bad', 'warn', 'info'].indexOf(a.p[0].severity) - ['bad', 'warn', 'info'].indexOf(b.p[0].severity)
  );
  for (const {e, p} of problemRows) {
    const li = document.createElement('li');
    li.className = 'fixi';
    const box = document.createElement('div');
    box.className = 'fixt';
    box.textContent = e.name;
    li.append(box);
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
        b.addEventListener('click', () => fixProblem(e, pb.action));
        row.append(b);
      }
      if (pb.severity !== 'info' && pb.action !== 'keep') {
        const g = document.createElement('button');
        g.type = 'button';
        g.className = 'btn';
        g.textContent = t('editor.keep');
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
  const e = getEntry(selectedId);
  return e && e.source;
};
const toolVal = () => document.querySelector('input[name=tool]:checked').value;
const brushTool = () => toolVal() === 'erase' || toolVal() === 'paint';
let ring = null,
  drawing = null,
  raf = 0;

const HINTS = {
  remove: t('editor.hintRemove'),
  keep: t('editor.hintRestore'),
  erase: t('editor.hintErase'),
  paint: t('editor.hintPaint')
};
function syncTool() {
  const b = brushTool();
  $('bsizeRow').hidden = !b;
  $('toolhint').textContent = HINTS[toolVal()];
  $('ed').classList.toggle('brush', b && edTool === 'cutout');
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
    e = getEntry(selectedId);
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
  const e = getEntry(selectedId);
  if (!e) return;
  const s = e.source,
    px = entryPx(e),
    svg = s.srcPx === Infinity;
  $('wsl').max = Math.max(13, Math.ceil(e.widthIn));
  $('wsl').value = e.widthIn;
  const hIn = Math.round(heightIn(e) * 100) / 100,
    linked = e.linked !== false;
  $('wval').textContent = dims(e.widthIn, hIn);
  if (document.activeElement !== $('edwv')) $('edwv').value = fmt(e.widthIn);
  if (document.activeElement !== $('edhv')) $('edhv').value = fmt(hIn);
  $('edlink').setAttribute('aria-pressed', String(linked));
  $('edlink').classList.toggle('off', !linked);
  $('edlink').setAttribute(
    'aria-label',
    linked ? t('card.proportionsLinked') : t('card.proportionsUnlinked')
  );
  $('edreset').hidden = !isStretched(e);
  $('edreset').textContent = isStretched(e) ? t('card.stretched') : '';
  $('edqv').value = e.qty;
  $('edrot').checked = e.rotate;
  const eq = inchesForDpi(e),
    info = dpiInfo({srcPx: s.srcPx, inches: eq, vector: svg});
  $('dpiexp').textContent = svg
    ? t('editor.vectorNoLoss')
    : fmt(s.srcPx) + ' px ÷ ' + inch(eq) + ' = ' + info.dpi + ' DPI' + dpiVerdict(info);
  $('maxdpi').hidden = svg;
  $('edlabel').textContent = dims(e.widthIn, px.h / DPI) + ' · ×' + e.qty;
}
/** Short verdict printed after the DPI figure in the editor. */
function dpiVerdict(info) {
  if (info.level === 'bad') return t('editor.tooBlurry', {max: fmt(info.maxIn)});
  if (info.level === 'warn') return t('editor.below300');
  return t('editor.sharp');
}
/** Aspect-ratio line of the Format panel. */
function ratioText(ratio) {
  if (ratio >= 0.98 && ratio <= 1.02) return t('editor.square');
  if (ratio > 1) return t('editor.ratioWide', {ratio: fmt(Math.round(ratio * 100) / 100)});
  return t('editor.ratioTall', {ratio: fmt(Math.round(100 / ratio) / 100)});
}
/** Background line of the Format panel. */
function backgroundText(source) {
  if (source.kind === 'svg') return t('info.transparent');
  if (source.rmbg) return t('editor.removedOriginalIntact');
  return source.opaqueBackground ? t('editor.solidNeedsCutout') : t('info.transparent');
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
  add(t('info.format'), formatOf(s));
  if (s.srcPx === Infinity) add(t('info.pixels'), t('editor.vectorNone'));
  else
    add(
      t('editor.usefulPixels'),
      fmt(s.canvas ? s.canvas.width : s.srcPx) +
        ' × ' +
        fmt(s.canvas ? s.canvas.height : Math.round(s.srcPx / s.ratio)) +
        ' px'
    );
  const r = s.ratio;
  add(t('info.proportions'), ratioText(r));
  add(t('info.background'), backgroundText(s));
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
  selectedId = id;
  if (prev && prev !== e.source) prev.release();
  await e.source.ensureWork();
  showSubject();
  for (const x of entries) x.el && x.el.classList.toggle('sel', x.id === selectedId);
  const sc = e.source;
  $('photoBlock').hidden = sc.kind === 'svg';
  $('fixDenoise').value = String(sc.fixDenoise || 0);
  $('fixnet').value = String(sc.fixSharpen || 0);
}
for (const id of ['fixDenoise', 'fixnet'])
  $(id).addEventListener('change', () => {
    const s = cur();
    if (!s) return;
    s.fixDenoise = +$('fixDenoise').value;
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
  edTool = 'size';
/** Image du design dans l'éditeur : détourage en cours (damier), original (avant/après) ou SVG net. */
/** Picture the editor shows for a source: the full image, the cut-out result, or the thumbnail. */
async function editorImage(source, showCut) {
  if (baOn && source.kind === 'raster') return source.fullCanvas();
  if (showCut) return source.cutCanvas(false);
  try {
    return await source.thumb(900);
  } catch {
    return null;
  }
}

/** Strokes one circle (black halo + white ring) around the brush position of the cut-out tool. */
function drawBrushRing(g, canvas, source) {
  const rect = canvas.getBoundingClientRect(),
    radius = (+$('bsize').value / 2) * (canvas.width / Math.max(1, rect.width)),
    scale = canvas.width / source.wk.W,
    lineWidth = Math.max(1, canvas.width / 300);
  g.lineWidth = lineWidth;
  for (const [color, r] of [
    ['#000', radius + lineWidth],
    ['#fff', radius]
  ]) {
    g.strokeStyle = color;
    g.beginPath();
    g.arc(ring.x * scale, ring.y * scale, r, 0, 7);
    g.stroke();
  }
}

async function drawEditor() {
  const s = cur();
  if (!s || (s.kind === 'raster' && !s.wk)) return;
  const token = ++edTok,
    showCut = s.kind === 'raster' && s.rmbg && s.mask && !baOn,
    image = await editorImage(s, showCut);
  if (!image || token !== edTok) return;
  const canvas = $('ed'),
    k = Math.min(1, 900 / Math.max(image.width, image.height)),
    w = Math.max(1, Math.round(image.width * k)),
    h = Math.max(1, Math.round(image.height * k));
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  const g = canvas.getContext('2d');
  g.imageSmoothingQuality = 'high';
  g.clearRect(0, 0, w, h);
  g.drawImage(image, 0, 0, w, h);
  if (showCut && ring && brushTool() && edTool === 'cutout') drawBrushRing(g, canvas, s);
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
    vsay(t('editor.cutoutFailed', {e: (e && e.message) || e}));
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
  if (!s || !s.wk || !s.mask || brushTool() || edTool !== 'cutout') return;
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
  if (!s || !s.wk || !s.mask || !brushTool() || edTool !== 'cutout') return;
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
    vsay(t('vector.presetApplied', {label: p.label}));
  });
$('vec').addEventListener('click', async () => {
  const s = cur();
  if (!s) return;
  if (typeof ImageTracer === 'undefined') {
    vsay(t('vector.libraryFailed'));
    return;
  }
  s.vectorOptions = readVectorOptions();
  $('vec').disabled = true;
  vsay(t('vector.tracing'));
  await new Promise(r => setTimeout(r, 40));
  try {
    const r = await withProgress(t('vector.title'), ({signal, update}) =>
      s.vectorize(
        ImageTracer,
        vsay,
        traceRunner(signal, text => update(text))
      )
    );
    if (r === null) {
      vsay(t('vector.cancelled'));
      $('vec').disabled = false;
      return;
    }
    if (cur() === s) {
      vectorUi(s);
      vsay(t('vector.ready', {shapes: r.shapes, kb: Math.max(1, Math.round(r.text.length / 1024))}));
    }
    for (const e of entries)
      if (e.source === s) {
        refreshItem(e);
        paintThumb(e);
      }
    markS(s);
    later(0);
  } catch (err) {
    vsay(t('vector.failed', {err: (err && err.message) || err}));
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
const why = e => t('vector.failed', {e: (e && e.message) || e});
$('dlsvg').addEventListener('click', async () => {
  const s = cur();
  if (!s) return;
  const text = s.kind === 'svg' ? s.svgRaw.text : s.traced && s.traced.text;
  if (!text) return;
  try {
    await saveFile(new Blob([text], {type: 'image/svg+xml'}), slug(s.name) + '.svg');
    vsay(t('vector.svgSaved'));
    buzz();
  } catch (e) {
    vsay(why(e));
  }
});
$('dlpng').addEventListener('click', async () => {
  const s = cur(),
    e = getEntry(selectedId);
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
      vsay(t('vector.pngSaved', {w, h}));
    } else {
      if (!s.wk) return;
      const r = await s.cutoutPng();
      await saveFile(r.blob, slug(s.name) + '_detoure.png');
      vsay(t('vector.pngSaved', {w: r.w, h: r.h}));
    }
    buzz();
  } catch (err) {
    vsay(why(err));
  }
});

/* ---------- Éditeur : outil Taille, avant/après ---------- */
$('wsl').addEventListener('input', () => {
  const e = getEntry(selectedId);
  if (!e) return;
  setWidthUi(e, Math.round(+$('wsl').value * 100) / 100);
});
for (const b of document.querySelectorAll('#wpresets [data-w]'))
  b.addEventListener('click', () => {
    const e = getEntry(selectedId);
    if (!e) return;
    setWidthUi(e, +b.dataset.w);
    buzz(6);
  });
bindStepper({
  minus: $('edwm'),
  plus: $('edwp'),
  input: $('edwv'),
  get: () => (getEntry(selectedId) || {widthIn: 1}).widthIn,
  set: v => {
    const e = getEntry(selectedId);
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
    const e = getEntry(selectedId);
    return e ? heightIn(e) : 1;
  },
  set: v => {
    const e = getEntry(selectedId);
    if (e) setHeightUi(e, v);
  },
  step: 0.1,
  min: 0.25,
  max: 40,
  format: v => fmt(Math.round(v * 100) / 100)
});
$('edlink').addEventListener('click', () => {
  const e = getEntry(selectedId);
  if (e) toggleLinked(e);
});
$('edreset').addEventListener('click', () => {
  const e = getEntry(selectedId);
  if (e) resetProp(e);
});
bindStepper({
  minus: $('edqm'),
  plus: $('edqp'),
  input: $('edqv'),
  get: () => (getEntry(selectedId) || {qty: 0}).qty,
  set: v => {
    const e = getEntry(selectedId);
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
  const e = getEntry(selectedId);
  if (!e) return;
  e.rotate = $('edrot').checked;
  later();
});
$('maxdpi').addEventListener('click', () => {
  const e = getEntry(selectedId);
  if (!e) return;
  const m = (maxInches(e.source.srcPx) * e.widthIn) / inchesForDpi(e);
  if (m < 0.25) {
    toast(t('editor.imageTooSmall'));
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
    placed = planIsValid ? plan.pages.reduce((sum, p) => sum + p.items.length, 0) : 0;
  const needsCutout = entries.filter(e => e.source.backgroundState() === 'opaque').length;
  const lowDpi = entries.filter(
    e =>
      validW(e) &&
      e.qty > 0 &&
      dpiInfo({srcPx: e.source.srcPx, inches: inchesForDpi(e), vector: e.source.srcPx === Infinity}).level ===
        'bad'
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
    more = n > 1 ? ' (' + t('count.pages', {count: n}) + ')' : '';
  const names = {psd: 'PSD', png: 'PNG', pdf: 'PDF'};
  $('go').textContent = t('export.download', {
    what: w.length ? formatList(w.map(k => names[k])) : t('export.theFiles'),
    more
  });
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
  el.classList.toggle('very-heavy', n === 'veryHeavy');
  el.textContent = t(n === 'veryHeavy' ? 'memwarn.veryHeavy' : 'memwarn.heavy', {
    mb: Math.round(mo),
    psdTip: $('outpsd').checked ? t('memwarn.untickPsd') : ''
  });
}

const tick = () => document.dispatchEvent(new Event('gsg:update'));
async function recalculate() {
  try {
    await updateInner();
  } finally {
    tick();
  }
}
/** Empties the preview canvas and shows a message in place of the sheet. */
function showEmptyPreview(H, scale, message) {
  const pv = $('pv');
  pv.height = Math.round(H / scale);
  pv.getContext('2d').clearRect(0, 0, pv.width, pv.height);
  $('pager').hidden = true;
  $('count').textContent = message;
  goLabel();
}

/** Why there is nothing to preview (invalid sheet, no design, unusable margin), or null when there is. */
function previewBlocker(sh, st) {
  if (!sh.ok) return sh.why;
  if (!entries.length) return t('sheet.addImageToStart');
  if (!st) return t('sheet.marginRange');
  return null;
}

/** Nesting masks for the tight placement mode (null when they cannot be computed: the rectangle layout is used). */
async function tightMasks(W, H) {
  say(t('sheet.computingTight'));
  try {
    return await computeMasks(nestingCellSize(W, H), $('mirror').checked);
  } catch {
    return null;
  } finally {
    say('');
  }
}

/** Warnings under the preview: invalid sizes, designs too big for the sheet, designs below the DPI floor. */
function sheetNotes(currentPlan) {
  const names = list => list.map(e => e.name).join(', '),
    invalid = entries.filter(e => !validW(e)),
    tooBig = currentPlan.unplaced.map(u => entries.find(e => e.id === u.id)).filter(Boolean),
    lowRes = entries.filter(
      e =>
        validW(e) &&
        e.qty > 0 &&
        dpiInfo({srcPx: e.source.srcPx, inches: e.widthIn, vector: e.source.srcPx === Infinity}).level ===
          'bad'
    ),
    notes = [];
  if (invalid.length) notes.push(t('sheet.invalidSizes', {names: names(invalid)}));
  if (tooBig.length) notes.push(t('sheet.tooBig', {names: names(tooBig)}));
  if (lowRes.length) notes.push(t('sheet.lowResolution', {names: names(lowRes)}));
  return notes;
}

/** The "N designs on M pages · sheet" line. */
function sheetSummary(currentPlan, sh) {
  const total = currentPlan.pages.reduce((sum, x) => sum + x.items.length, 0);
  return (
    t('sheet.designsOnPages', {
      designs: t('count.designs', {count: total}),
      pages: t('count.pages', {count: currentPlan.pages.length})
    }) +
    ' · ' +
    sheetText(sh) +
    (currentPlan.mode === 'contour' ? t('sheet.tightSuffix') : '')
  );
}

async function updateInner() {
  const my = ++upTok,
    sh = sheet(),
    {W, H} = sh.ok ? sheetPx(sh) : {W: 2550, H: 3300},
    scale = W / $('pv').width,
    st = settings();
  plan = null;
  view = null;
  $('go').disabled = true;
  $('zip').disabled = true;
  $('warn').textContent = '';
  $('newproj').hidden = !entries.length;
  refreshFix();
  const blocker = previewBlocker(sh, st);
  if (blocker) {
    showEmptyPreview(H, scale, blocker);
    return;
  }
  const masks = prefs.placement === 'contour' ? await tightMasks(W, H) : null;
  if (my !== upTok) return;
  plan = planFor(sh, st, masks);
  const notes = sheetNotes(plan);
  $('warn').textContent = notes.join(' ');
  if (!plan.pages.length) {
    showEmptyPreview(H, scale, notes.length ? t('sheet.nothingToPlace') : t('sheet.quantityZero'));
    return;
  }
  page = Math.min(page, plan.pages.length - 1);
  $('count').textContent = sheetSummary(plan, sh);
  await drawPage(my, scale);
}

/** Preview sprites (upright and rotated) of every design used on the page, by entry id. */
async function pageSprites(pg, mirror, scale) {
  const sprites = new Map();
  for (const id of new Set(pg.items.map(i => i.id))) {
    const e = getEntry(id),
      {w, h} = entryPx(e);
    sprites.set(id, await previewSprites(e.source, w, h, mirror, scale, outlineSettings()));
  }
  return sprites;
}

/** Preview-only label ("format · width") on each tile, never part of the exports. */
function drawTileLabels(g, items, scale) {
  g.save();
  g.font = '600 10px system-ui,sans-serif';
  g.textBaseline = 'middle';
  for (const p of items) {
    const e = getEntry(p.id);
    if (!e || p.w / scale < 58) continue;
    const label = formatOf(e.source) + ' · ' + inch(e.widthIn),
      width = g.measureText(label).width + 10,
      x = p.x / scale + 3,
      y = p.y / scale + 3;
    g.fillStyle = 'rgba(20,22,26,.78)';
    g.beginPath();
    if (g.roundRect) g.roundRect(x, y, width, 15, 7);
    else g.rect(x, y, width, 15);
    g.fill();
    g.fillStyle = '#fff';
    g.fillText(label, x + 5, y + 8);
  }
  g.restore();
}

/** Page counter and previous / next buttons. */
function updatePager(pg) {
  const n = plan.pages.length;
  $('pager').hidden = false;
  $('pageinfo').textContent = t('sheet.pageOf', {
    page: page + 1,
    pages: n,
    fill: fmt(Math.round(pg.fill * 10) / 10)
  });
  $('prev').disabled = page === 0;
  $('next').disabled = page >= n - 1;
}

async function drawPage(my, scale) {
  const sh = sheet(),
    {W, H} = sheetPx(sh),
    pv = $('pv'),
    g = pv.getContext('2d'),
    st = settings(),
    mirror = $('mirror').checked,
    pg = plan.pages[page];
  let sprites;
  try {
    sprites = await pageSprites(pg, mirror, scale);
  } catch {
    if (my === upTok) $('count').textContent = t('sheet.cannotDraw');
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
  for (const p of pg.items) {
    g.drawImage(sprites.get(p.id)[p.rot ? 'rot' : 'up'], p.x / scale, p.y / scale, p.w / scale, p.h / scale);
  }
  drawTileLabels(g, pg.items, scale);
  updatePager(pg);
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
    toast(t('fill.checkSheetFirst'));
    return;
  }
  const {W, H} = sheetPx(sh),
    designs = entries.filter(validW).map(e => ({id: e.id, ...slotPx(e), qty: e.qty, rotate: e.rotate}));
  const r = proposeFill({pageW: W, pageH: H, margin: st.margin, gap: st.gap, designs});
  const pts = x => fmt(Math.round(x));
  if (!r) {
    fillProposal = null;
    $('filltxt').textContent = designs.some(d => d.qty > 0)
      ? t('fill.nothingToAdd')
      : t('fill.addDesignFirst');
    $('fillok').hidden = true;
    $('fillno').textContent = t('common.close');
  } else {
    fillProposal = r;
    const total = r.additions.reduce((sum, a) => sum + a.count, 0);
    $('filltxt').textContent = t('fill.summary', {
      copies: t('count.copies', {count: total}),
      list: r.additions.map(a => (getEntry(a.id) || {name: '?'}).name + ' ×' + a.count).join(', '),
      before: pts(r.before),
      after: pts(r.after),
      gain: pts(r.gain)
    });
    $('fillok').hidden = false;
    $('fillno').textContent = t('fill.changeNothing');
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
  toast(t('count.copiesAdded', {count: total}), {
    label: t('common.undo'),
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
  return (
    (vectorCount ? t('export.vectorInPdf', {copies: t('count.copies', {count: vectorCount})}) : '') +
    (r.length ? t('export.keptAsImages', {list: r.join(' ; ')}) : '')
  );
};
/** Un fichier de feuille (une page, un format). Aucun canvas : composition ligne par ligne. */
/** Sprite of a placed item, rotated when the nesting rotated it. */
const spriteOf = (sprites, item) => (item.rot ? sprites.get(item.id).rot : sprites.get(item.id).up);

/** PSD page: one layer per placed copy, named after its design. */
async function psdSheetFile(v, sprites, planes, {pg, W, H, yieldNow}) {
  const items = pg.items.map(it => {
    const sprite = spriteOf(sprites, it);
    if (!planes.has(sprite)) planes.set(sprite, planesOf(sprite));
    return {x: it.x, y: it.y, sprite: planes.get(sprite), name: getEntry(it.id).name + ' ' + (it.copy + 1)};
  });
  return buildPSDAsync(W, H, items, yieldNow);
}

/**
 * Vector overlay of the PDF: the items whose design is vector are drawn as PDF operators over the image, the others
 * stay in the image. Returns the overlay (or null) and the items that remain to rasterise.
 */
function vectorOverlay(v, pg, H) {
  const vectorOps = new Map(),
    vectorItems = [];
  for (const it of pg.items) {
    const e = getEntry(it.id);
    if (!vectorOps.has(it.id)) vectorOps.set(it.id, e ? vectorOf(e, v.outline) : null);
    if (vectorOps.get(it.id)) vectorItems.push(it);
  }
  if (!vectorItems.length) return {vectors: null, rasterItems: pg.items};
  const ops = [],
    alphas = new Map();
  for (const it of vectorItems) {
    const converted = vectorOps.get(it.id),
      matrix = pdfMatrix({
        vb: getEntry(it.id).source.vec.vb,
        w: it.rot ? it.h : it.w,
        h: it.rot ? it.w : it.h,
        x: it.x,
        y: it.y,
        rot: it.rot,
        mirror: v.mirror,
        pageH: H,
        dpi: DPI
      });
    ops.push('q ' + matrix.join(' ') + ' cm\n' + converted.ops + '\nQ');
    for (const pair of converted.alphas) alphas.set(pair.join('_'), pair);
  }
  vectorCount += vectorItems.length;
  const kept = new Set(vectorItems);
  return {
    vectors: {ops: ops.join('\n'), alphas: [...alphas.values()]},
    rasterItems: pg.items.filter(it => !kept.has(it))
  };
}

/** Cut lines: the contour of every placed copy, moved to its place on the page. */
async function cutPathsOf(pg, sprites, yieldNow) {
  const cuts = [];
  for (const it of pg.items) {
    const sprite = spriteOf(sprites, it);
    if (!polysCache.has(sprite)) polysCache.set(sprite, extractPolygons(sprite.rgba, sprite.w, sprite.h));
    for (const poly of polysCache.get(sprite)) cuts.push(poly.map(([x, y]) => [it.x + x, it.y + y]));
    await yieldNow();
  }
  return cuts;
}

/** Row source for the streamed encoders: composes the placed items row by row into one reused buffer. */
function rowSource(v, items, sprites, W) {
  const placed = items.map(it => ({x: it.x, y: it.y, ...spriteOf(sprites, it), name: it.id, copy: it.copy})),
    row = new Uint8ClampedArray(W * 4);
  return y => {
    composeRow(placed, y, W, row, v.plan.mode === 'contour');
    return row;
  };
}

async function sheetFile(v, sprites, planes, {n, kind, baseName, yieldNow}) {
  const {W, H} = sheetPx(v.sh),
    pg = v.plan.pages[n],
    name = sheetFileName(baseName, v.sh.id, n + 1, kind, v.mirror);
  if (kind === 'psd') return {name, blob: await psdSheetFile(v, sprites, planes, {pg, W, H, yieldNow})};
  if (kind === 'png') {
    return {name, blob: await encodePngRows(W, H, rowSource(v, pg.items, sprites, W), DPI, yieldNow)};
  }
  const {vectors, rasterItems} = vectorOverlay(v, pg, H),
    cutPaths = prefs.cutLines ? await cutPathsOf(pg, sprites, yieldNow) : [];
  return {
    name,
    blob: await buildPdfRows(W, H, rowSource(v, rasterItems, sprites, W), {
      dpi: DPI,
      yieldNow,
      cutPaths,
      vectors
    })
  };
}
const exportName = v => {
  const p = $('pack').value.trim();
  if (p) return p;
  const f = entries.find(e => v.plan.pages[0].items.some(i => i.id === e.id));
  return f ? f.name : 'pack';
};

/** Saves each wanted sheet as its own file, page by page. Resolves to null when cancelled. */
function saveSheetsSeparately(v, pk, kinds, done) {
  const pageCount = v.plan.pages.length,
    total = pageCount * kinds.length;
  return withProgress(
    t('export.preparingImages'),
    async ({signal, update}) => {
      const yieldNow = yieldWithCancel(signal);
      say(t('export.preparingImages'));
      await pause(40);
      const sprites = await renderSprites(v, yieldNow),
        planes = new Map();
      let i = 0;
      for (let n = 0; n < pageCount; n++) {
        for (const kind of kinds) {
          const label = t(pageCount > 1 ? 'export.creatingPage' : 'export.creating', {
            kind: kind.toUpperCase(),
            page: n + 1,
            pages: pageCount
          });
          update(label, i, total);
          say(label + '…');
          await pause(40);
          const file = await sheetFile(v, sprites, planes, {n, kind, baseName: pk, yieldNow});
          await saveFile(file.blob, file.name);
          done.push(file.name + ' (' + mo(file.blob) + ')');
          i++;
          update(undefined, i, total);
          await pause(250);
        }
      }
      return true;
    },
    {total}
  );
}

$('go').addEventListener('click', async () => {
  if (!view || !wanted().length) return;
  svgFallbacks.clear();
  vectorCount = 0;
  const v = view,
    done = [];
  $('go').disabled = true;
  $('zip').disabled = true;
  try {
    const result = await saveSheetsSeparately(v, exportName(v), wanted(), done);
    const cancelledText = done.length
      ? t('export.savedBeforeCancel', {count: done.length})
      : t('export.cancelledNoFile');
    say(
      result === null
        ? cancelledText
        : t('export.ready', {files: done.join(', '), vectorReport: vectorReport()})
    );
  } catch (e) {
    say((done.length ? t('export.filesSaved', {count: done.length}) + ' ' : '') + why(e));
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

/*
 * ZIP pack: each add* function appends the files of one kind to ctx.files.
 * ctx = {v (the preview view), pk (pack name), valid (designs with a valid size), files, nextStep(text), yieldNow}
 */

/** One PNG per design, at its printed size. */
async function addDesignPngs(ctx) {
  const {v, pk, valid, files, nextStep, yieldNow} = ctx;
  for (const [k, e] of valid.entries()) {
    const {w, h} = entryPx(e);
    nextStep(t('export.designOf', {index: k + 1, total: valid.length}));
    await pause(20);
    const rgba = await entryRgba(e.source, w, h, v.mirror);
    await yieldNow();
    files.push({
      name: pngFileName(pk, entries.indexOf(e) + 1, e.widthIn, DPI, v.mirror),
      data: await encodePngRows(w, h, y => rgba.subarray(y * w * 4, (y + 1) * w * 4), DPI, yieldNow)
    });
  }
}

/** The SVG of every vector (or traced) design. */
function addDesignSvgs({pk, valid, files}) {
  for (const e of valid) {
    const src = e.source,
      text = src.kind === 'svg' ? src.svgRaw.text : src.traced && src.traced.text;
    if (text) {
      files.push({
        name: svgFileName(pk, entries.indexOf(e) + 1, e.widthIn),
        data: new TextEncoder().encode(text)
      });
    }
  }
}

/** Every sheet page in each requested format. */
async function addSheetFiles(ctx, kinds) {
  const {v, pk, files, nextStep, yieldNow} = ctx,
    sprites = await renderSprites(v, yieldNow),
    planes = new Map(),
    pageCount = v.plan.pages.length;
  for (let n = 0; n < pageCount; n++) {
    for (const kind of kinds) {
      nextStep(t('export.sheetKind', {page: n + 1, pages: pageCount, kind: kind.toUpperCase()}));
      await pause(20);
      const file = await sheetFile(v, sprites, planes, {n, kind, baseName: pk, yieldNow});
      files.push({name: file.name, data: file.blob});
    }
  }
}

/** Downscaled canvas of every design (700 px at most), the input of the mockup drawings. */
async function previewCanvases(valid, yieldNow) {
  const canvases = [];
  for (const e of valid) {
    const {w, h} = entryPx(e),
      k = Math.min(1, 700 / Math.max(w, h)),
      width = Math.max(1, Math.round(w * k)),
      height = Math.max(1, Math.round(h * k)),
      rgba = await entryRgba(e.source, width, height, false),
      canvas = document.createElement('canvas'),
      pixels = new Uint8ClampedArray(
        rgba.buffer.slice(rgba.byteOffset, rgba.byteOffset + width * height * 4)
      );
    canvas.width = width;
    canvas.height = height;
    canvas.getContext('2d').putImageData(new ImageData(pixels, width, height), 0, 0);
    canvases.push(canvas);
    await yieldNow();
  }
  return canvases;
}

/** Listing images (cover, t-shirt, mug) and the listing text. */
async function addMockupsAndListing(ctx, options) {
  const {v, pk, valid, files, nextStep, yieldNow} = ctx;
  nextStep(t('export.mockupsListing'));
  await pause(20);
  const usage = prefs.mode === 'dtf' ? 'DTF gang sheet' : 'Sublimation',
    images = await createMockupImages(
      await previewCanvases(valid, yieldNow),
      {pack: pk, n: valid.length, usage},
      yieldNow
    );
  for (const image of images) {
    files.push({
      name: mockupFileName(pk, image.mockupKind),
      data: new Uint8Array(await image.blob.arrayBuffer())
    });
  }
  const text = listing({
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
    options
  }).text;
  files.push({name: listingFileName(pk), data: new TextEncoder().encode(text)});
}

/** Builds the whole pack ZIP behind a progress card. Resolves to the ZIP blob, or null when cancelled. */
function buildPackZip(v, pk, valid, options, files) {
  const kinds = ['png', 'psd', 'pdf'].filter(k => options[k]),
    total =
      (options.indiv ? valid.length : 0) + v.plan.pages.length * kinds.length + (options.mock ? 1 : 0) + 1;
  return withProgress(
    t('export.preparingImages'),
    async ({signal, update}) => {
      let i = 0;
      const nextStep = text => {
          update(text, i, total);
          say(text + '…');
          i++;
        },
        ctx = {v, pk, valid, files, nextStep, yieldNow: yieldWithCancel(signal)};
      say(t('export.preparingImages'));
      await pause(40);
      if (options.indiv) await addDesignPngs(ctx);
      if (options.svg) addDesignSvgs(ctx);
      if (kinds.length) await addSheetFiles(ctx, kinds);
      if (options.mock) await addMockupsAndListing(ctx, options);
      nextStep(t('export.assemblingZip'));
      await pause(20);
      return buildZip(files);
    },
    {total}
  );
}

$('zip').addEventListener('click', async () => {
  if (!view) return;
  svgFallbacks.clear();
  vectorCount = 0;
  const v = view,
    pk = exportName(v),
    files = [],
    options = zipOptions(),
    valid = entries.filter(validW),
    anyFile = zipContents({
      pack: pk,
      sheet: v.sh.id,
      pages: v.plan.pages.length,
      mirror: v.mirror,
      designs: valid.map(e => ({name: e.name, widthIn: e.widthIn, vector: true})),
      options
    }).length;
  if (!anyFile) {
    say(t('export.tickOneType'));
    return;
  }
  $('go').disabled = true;
  $('zip').disabled = true;
  try {
    const zip = await buildPackZip(v, pk, valid, options, files);
    if (zip === null) say(t('export.cancelledNoFile'));
    else {
      await saveFile(zip, slug(pk, 'pack') + '_pack.zip');
      say(t('export.packReady', {count: files.length, size: mo(zip), vectorReport: vectorReport()}));
      buzz(30);
      toast(t('export.packExported', {count: files.length}));
    }
  } catch (e) {
    say(why(e));
  }
  goLabel();
});

/* ---------- Sheet settings ---------- */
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
for (const id of ['margin', 'gap', 'outlineWidth', 'customWidth', 'customHeight'])
  $(id).addEventListener('input', () => {
    page = 0;
    later();
  });
$('outlineWidth').addEventListener('change', () => {
  page = 0;
  later();
});
$('mirror').addEventListener('change', () => later(0));
$('sheet').innerHTML =
  PRESETS.map(
    p => '<option value="' + p.id + '">' + p.label + (p.note ? ' (' + p.note + ')' : '') + '</option>'
  ).join('') +
  '<option value="custom">' +
  t('sheet.customSize') +
  '</option>';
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
initBulk({
  entries: () => entries,
  problemsOf: entryProblems,
  removeEntries,
  cutout: async (s, signal) => {
    await autoCutout(s, signal);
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
    outline: $('outlineWidth').value,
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
