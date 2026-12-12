// Presentation: themes, tabs, toasts, settings sheet, zoom, pre-export check. No printing logic here.
import {gauge} from './gauge.js';
import {estimateCost, parsePrice} from './cost.js';
import {THEMES, tokens} from './themes.js';
import {loadPrefs, savePrefs, MODES, modeSettings} from './prefs.js';
import {checklist, zipContents} from './preparation.js';
import {parseNum, fmt} from './units.js';
import {t, applyTranslations} from './i18n.js';

const $ = id => document.getElementById(id);
const storage = (() => {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
})();
export const prefs = loadPrefs(storage);
applyTranslations();
const persistPrefs = () => savePrefs(storage, prefs);
const fire = (el, type) => el.dispatchEvent(new Event(type, {bubbles: true}));
let api = null;

/** Vibration légère quand une action réussit (ignorée si le téléphone ne la permet pas). */
export const buzz = (ms = 12) => {
  try {
    if (navigator.vibrate) navigator.vibrate(ms);
  } catch {
    /* facultatif */
  }
};

/* ---------- Thèmes ---------- */
const mq = window.matchMedia
  ? window.matchMedia('(prefers-color-scheme: dark)')
  : {matches: false, addEventListener() {}};
function schemeNow() {
  if (prefs.scheme !== 'auto') return prefs.scheme;
  return mq.matches ? 'dark' : 'light';
}
function applyTheme() {
  const s = schemeNow(),
    k = tokens(prefs.theme, s),
    r = document.documentElement;
  r.dataset.scheme = s;
  for (const [v, c] of Object.entries({
    bg: k.bg,
    card: k.card,
    ink: k.ink,
    muted: k.muted,
    line: k.line,
    acc: k.acc,
    accink: k.accink,
    acctext: k.accText,
    ck1: k.ck1,
    ck2: k.ck2
  }))
    r.style.setProperty('--' + v, c);
  const m = document.querySelector('meta[name=theme-color]');
  if (m) m.content = k.bg;
  for (const b of document.querySelectorAll('.th-opt'))
    b.setAttribute('aria-checked', String(b.dataset.theme === prefs.theme));
  for (const b of document.querySelectorAll('#schemeseg .segb'))
    b.setAttribute('aria-checked', String(b.dataset.scheme === prefs.scheme));
}
function initThemes() {
  const list = $('themelist');
  for (const theme of THEMES) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'th-opt';
    b.dataset.theme = theme.id;
    b.setAttribute('role', 'radio');
    b.innerHTML = '<i></i><span></span>';
    b.querySelector('i').style.background = theme.light.acc;
    b.querySelector('span').textContent = theme.label;
    b.addEventListener('click', () => {
      prefs.theme = theme.id;
      persistPrefs();
      applyTheme();
      buzz();
    });
    list.append(b);
  }
  for (const b of document.querySelectorAll('#schemeseg .segb'))
    b.addEventListener('click', () => {
      prefs.scheme = b.dataset.scheme;
      persistPrefs();
      applyTheme();
    });
  for (const b of document.querySelectorAll('#langseg .segb')) {
    b.setAttribute('aria-checked', String(b.dataset.lang === prefs.language));
    b.addEventListener('click', async () => {
      if (b.dataset.lang === prefs.language) return;
      prefs.language = b.dataset.lang;
      persistPrefs();
      // Texts built at render time are only rewritten on reload; make sure the project is saved first.
      if (api && api.saveNow) await api.saveNow();
      location.reload();
    });
  }
  const box = $('themes'),
    btn = $('themebtn');
  const close = () => {
    box.hidden = true;
    btn.setAttribute('aria-expanded', 'false');
  };
  btn.addEventListener('click', e => {
    e.stopPropagation();
    box.hidden = !box.hidden;
    btn.setAttribute('aria-expanded', String(!box.hidden));
  });
  document.addEventListener('click', e => {
    if (!box.hidden && !box.contains(e.target)) close();
  });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') close();
  });
  if (mq.addEventListener)
    mq.addEventListener('change', () => {
      if (prefs.scheme === 'auto') applyTheme();
    });
  applyTheme();
}

/* ---------- Onglets, toast ---------- */
export function goTab(name) {
  closeSettings();
  document.body.dataset.tab = name;
  window.scrollTo(0, 0);
}
let toastTimer = 0;
/** Message court ; avec `action` ({label, run}), un bouton comme « Annuler ». */
export function toast(msg, action, ms = 5000) {
  const toastEl = $('toast');
  clearTimeout(toastTimer);
  toastEl.textContent = '';
  const s = document.createElement('span');
  s.textContent = msg;
  toastEl.append(s);
  if (action) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = action.label;
    b.addEventListener('click', () => {
      clearTimeout(toastTimer);
      toastEl.hidden = true;
      action.run();
    });
    toastEl.append(b);
  }
  toastEl.hidden = false;
  toastTimer = setTimeout(() => {
    toastEl.hidden = true;
  }, ms);
}

/* ---------- Feuille du bas (réglages) ---------- */
function openSettings() {
  $('bsheet').classList.add('open');
  $('scrim').hidden = false;
}
function closeSettings() {
  $('bsheet').classList.remove('open');
  $('scrim').hidden = true;
}
/** Swipe down on the sheet's handle or header to close the settings sheet. */
function initSwipeToClose() {
  let startY = null;
  for (const el of [$('grab'), document.querySelector('.bshead')]) {
    el.addEventListener('pointerdown', e => {
      startY = e.clientY;
    });
    el.addEventListener('pointerup', e => {
      if (startY !== null && e.clientY - startY > 50) closeSettings();
      startY = null;
    });
  }
}

/** Sheet-size chips, wired to the existing <select>. */
function initSheetChips(sheetSelect) {
  const box = $('sheetchips');
  for (const option of sheetSelect.options) {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'chip';
    chip.dataset.v = option.value;
    chip.setAttribute('role', 'radio');
    chip.textContent =
      option.value === 'custom'
        ? t('ui.otherSize')
        : option.textContent.replace(/ \(.*\)$/, '').replace(' ' + t('unit.in'), '');
    chip.addEventListener('click', () => {
      sheetSelect.value = option.value;
      fire(sheetSelect, 'change');
      syncControls();
      buzz();
    });
    box.append(chip);
  }
}

/** Margin, gap and outline width: sliders linked to the text fields (which stay the source of truth). */
function initSliders() {
  for (const id of ['margin', 'gap', 'outlineWidth']) {
    const slider = $(id + '_r'),
      field = $(id);
    slider.addEventListener('input', () => {
      field.value = String(slider.value).replace('.', ',');
      fire(field, 'input');
      $(id + '_v').textContent = fmt(+slider.value) + ' mm';
    });
    field.addEventListener('input', () => {
      prefs[id] = field.value;
      persistPrefs();
    });
  }
}

/** Outline colour swatches and the free colour picker. */
function initOutlineColor() {
  const setColor = color => {
    prefs.outlineColor = color;
    persistPrefs();
    syncControls();
    fire($('outlineWidth'), 'change');
  };
  for (const button of $('outlineColor').querySelectorAll('button')) {
    button.addEventListener('click', () => {
      setColor(button.dataset.c);
      buzz();
    });
  }
  $('outlinePick').addEventListener('input', () => setColor($('outlinePick').value));
}

function initSettings() {
  $('openSet').addEventListener('click', openSettings);
  $('closeSet').addEventListener('click', closeSettings);
  $('scrim').addEventListener('click', closeSettings);
  initSwipeToClose();
  const sheetSelect = $('sheet');
  initSheetChips(sheetSelect);
  initSliders();
  sheetSelect.addEventListener('change', () => {
    prefs.sheet = sheetSelect.value;
    persistPrefs();
    syncControls();
  });
  initOutlineColor();
  $('cutLines').addEventListener('change', () => {
    prefs.cutLines = $('cutLines').checked;
    persistPrefs();
  });
  $('pdfvec').addEventListener('change', () => {
    prefs.pdfVec = $('pdfvec').checked;
    persistPrefs();
  });
  $('tightPlacement').addEventListener('change', () => {
    prefs.placement = $('tightPlacement').checked ? 'contour' : 'rect';
    persistPrefs();
    fire($('outlineWidth'), 'change');
  });
  $('outlineWidth').addEventListener('input', () => syncControls());
}
/** Remet les contrôles de la feuille d'accord avec les champs (après une reprise de projet, par exemple). */
export function syncControls() {
  for (const b of $('sheetchips').children)
    b.setAttribute('aria-checked', String(b.dataset.v === $('sheet').value));
  for (const id of ['margin', 'gap', 'outlineWidth']) {
    const v = parseNum($(id).value);
    if (Number.isFinite(v)) {
      $(id + '_r').value = v;
      $(id + '_v').textContent = fmt(v) + ' mm';
    }
  }
  const bc = (prefs.outlineColor || '#ffffff').toLowerCase(),
    std = bc === '#ffffff' || bc === '#000000';
  for (const b of $('outlineColor').querySelectorAll('button'))
    b.setAttribute('aria-checked', String(b.dataset.c === bc));
  $('outlinePickLabel').setAttribute('aria-checked', String(!std));
  if (!std) $('outlinePick').value = bc;
  $('cutLines').checked = !!prefs.cutLines;
  $('tightPlacement').checked = prefs.placement === 'contour';
  $('pdfvec').checked = prefs.pdfVec !== false;
  $('outlineColor').hidden = !(parseNum($('outlineWidth').value) > 0);
  for (const b of document.querySelectorAll('#modeSeg .segb'))
    b.setAttribute('aria-checked', String(b.dataset.mode === prefs.mode));
  const m = MODES[prefs.mode];
  $('modeHint').textContent = m.mirror ? t('ui.mirrorOnLetter') : t('ui.noMirrorLarge');
}
/** Défauts mémorisés : feuille, marge, espace, miroir du mode. */
export function applyDefaults() {
  const sheetSelect = $('sheet');
  if ([...sheetSelect.options].some(o => o.value === prefs.sheet)) sheetSelect.value = prefs.sheet;
  $('customRow').hidden = sheetSelect.value !== 'custom';
  $('margin').value = prefs.margin;
  $('gap').value = prefs.gap;
  $('outlineWidth').value = prefs.outline || '0';
  $('mirror').checked = modeSettings(prefs.mode).mirror;
  syncControls();
}
/** Applique une recette : mode, feuille, miroir, marges, espace et exports (tout se recalcule tout de suite). */
export function applyRecipeSettings(r) {
  prefs.mode = r.mode;
  $('mirror').checked = r.mirror;
  fire($('mirror'), 'change');
  $('sheet').value = r.sheet;
  fire($('sheet'), 'change');
  for (const id of ['margin', 'gap', 'outlineWidth'])
    if (r[id] !== undefined) {
      $(id).value = r[id];
      fire($(id), 'input');
    }
  if (r.outlineColor) {
    prefs.outlineColor = r.outlineColor;
    fire($('outlineWidth'), 'change');
  }
  if (r.cutLines !== undefined) {
    prefs.cutLines = !!r.cutLines;
    fire($('cutLines'), 'change');
  }
  if (r.placement) {
    prefs.placement = r.placement;
    fire($('tightPlacement'), 'change');
  }
  for (const [k, id] of [
    ['indiv', 'zindiv'],
    ['svg', 'zsvg'],
    ['png', 'outpng'],
    ['psd', 'outpsd'],
    ['pdf', 'outpdf']
  ]) {
    $(id).checked = !!r.outputs[k];
    fire($(id), 'change');
  }
  persistPrefs();
  syncControls();
}
function initMode() {
  for (const b of document.querySelectorAll('#modeSeg .segb'))
    b.addEventListener('click', () => {
      prefs.mode = b.dataset.mode;
      const r = modeSettings(prefs.mode);
      $('mirror').checked = r.mirror;
      fire($('mirror'), 'change');
      $('sheet').value = r.sheet;
      fire($('sheet'), 'change');
      persistPrefs();
      syncControls();
      buzz();
      toast(
        t(r.mirror ? 'ui.modeToastMirror' : 'ui.modeToastNoMirror', {
          mode: MODES[prefs.mode].label,
          sheet: $('sheetchips').querySelector('[data-v="' + r.sheet + '"]').textContent
        })
      );
    });
}

/* ---------- Preview zoom (pinch, drag, buttons, wheel) ---------- */
const MAX_ZOOM = 6;
const TAP_MAX_MOVE = 8; // px of finger travel above which a touch is a drag, not a tap
const TAP_MAX_MS = 350;
const DOUBLE_TAP_MS = 300;

/** Zoom / pan state of the preview canvas and the gestures that drive it. */
class PreviewZoom {
  constructor(wrap, canvas) {
    this.wrap = wrap;
    this.canvas = canvas;
    this.pointers = new Map();
    this.scale = 1;
    this.tx = 0;
    this.ty = 0;
    this.moved = 0;
    this.touchStart = 0;
    this.lastTap = 0;
    this.pinchDistance = 0;
    this.suppressClick = false;
  }

  /** Clamps the pan to the zoomed canvas and writes the CSS transform. */
  apply() {
    const r = this.canvas.getBoundingClientRect(),
      maxX = ((this.scale - 1) * (r.width / this.scale)) / 2,
      maxY = ((this.scale - 1) * (r.height / this.scale)) / 2;
    this.tx = Math.max(-maxX, Math.min(maxX, this.tx));
    this.ty = Math.max(-maxY, Math.min(maxY, this.ty));
    this.canvas.style.transform =
      this.scale === 1 ? '' : 'translate(' + this.tx + 'px,' + this.ty + 'px) scale(' + this.scale + ')';
    this.wrap.style.cursor = this.scale > 1 ? 'grab' : '';
  }

  /** Zooms to `newScale`, keeping the point (clientX, clientY) fixed when given. */
  zoomTo(newScale, clientX, clientY) {
    newScale = Math.max(1, Math.min(MAX_ZOOM, newScale));
    const r = this.canvas.getBoundingClientRect(),
      originX = r.left + r.width / 2 - this.tx,
      originY = r.top + r.height / 2 - this.ty;
    if (clientX !== undefined) {
      this.tx += (clientX - originX - this.tx) * (1 - newScale / this.scale);
      this.ty += (clientY - originY - this.ty) * (1 - newScale / this.scale);
    }
    this.scale = newScale;
    if (this.scale === 1) this.tx = this.ty = 0;
    this.apply();
  }

  /** Distance between the first two active pointers (pinch gesture). */
  pinchSpan() {
    const [a, b] = [...this.pointers.values()];
    return Math.hypot(a.x - b.x, a.y - b.y);
  }

  onPointerDown(e) {
    this.pointers.set(e.pointerId, {x: e.clientX, y: e.clientY});
    this.wrap.setPointerCapture(e.pointerId);
    if (this.pointers.size === 1) {
      this.moved = 0;
      this.touchStart = Date.now();
      this.suppressClick = false;
    } else {
      this.pinchDistance = this.pinchSpan();
      this.suppressClick = true;
    }
  }

  onPointerMove(e) {
    const p = this.pointers.get(e.pointerId);
    if (!p) return;
    const dx = e.clientX - p.x,
      dy = e.clientY - p.y;
    p.x = e.clientX;
    p.y = e.clientY;
    this.moved += Math.abs(dx) + Math.abs(dy);
    if (this.pointers.size === 2) this.pinch();
    else if (this.scale > 1) {
      this.tx += dx;
      this.ty += dy;
      this.apply();
      if (this.moved > TAP_MAX_MOVE) this.suppressClick = true;
    }
  }

  /** Two-finger move: scales by the change of finger distance, around the midpoint. */
  pinch() {
    const [a, b] = [...this.pointers.values()],
      span = this.pinchSpan();
    if (this.pinchDistance) {
      this.zoomTo((this.scale * span) / this.pinchDistance, (a.x + b.x) / 2, (a.y + b.y) / 2);
    }
    this.pinchDistance = span;
  }

  /** Pointer up / cancel: a quick still tap, twice in a row, toggles between fit and 2.5x. */
  endGesture(e) {
    if (!this.pointers.has(e.pointerId)) return;
    this.pointers.delete(e.pointerId);
    const isTap =
      !this.pointers.size &&
      e.type === 'pointerup' &&
      this.moved < TAP_MAX_MOVE &&
      Date.now() - this.touchStart < TAP_MAX_MS;
    if (isTap) this.registerTap(e);
    if (this.pointers.size < 2) this.pinchDistance = 0;
  }

  registerTap(e) {
    if (Date.now() - this.lastTap < DOUBLE_TAP_MS) {
      this.zoomTo(this.scale > 1 ? 1 : 2.5, e.clientX, e.clientY);
      this.suppressClick = true;
      this.lastTap = 0;
    } else this.lastTap = Date.now();
  }
}

function initZoom() {
  const wrap = $('pvwrap'),
    zoom = new PreviewZoom(wrap, $('pv'));
  $('zin').addEventListener('click', () => zoom.zoomTo(zoom.scale * 1.5));
  $('zout').addEventListener('click', () => zoom.zoomTo(zoom.scale / 1.5));
  $('zreset').addEventListener('click', () => zoom.zoomTo(1));
  wrap.addEventListener(
    'wheel',
    e => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      zoom.zoomTo(zoom.scale * (e.deltaY < 0 ? 1.15 : 1 / 1.15), e.clientX, e.clientY);
    },
    {passive: false}
  );
  wrap.addEventListener('pointerdown', e => zoom.onPointerDown(e));
  wrap.addEventListener('pointermove', e => zoom.onPointerMove(e));
  wrap.addEventListener('pointerup', e => zoom.endGesture(e));
  wrap.addEventListener('pointercancel', e => zoom.endGesture(e));
  // after a pinch or drag the browser still sends a click: swallow it so it does not open the page
  wrap.addEventListener(
    'click',
    e => {
      if (zoom.suppressClick) {
        e.stopImmediatePropagation();
        zoom.suppressClick = false;
      }
    },
    true
  );
  window.addEventListener('resize', () => zoom.apply());
}

/* ---------- Résumé du pack, aperçu miniature, pages, contrôle avant export ---------- */
function renderPack(s) {
  $('sumBig').textContent = s.designs
    ? t('count.designs', {count: s.designs}) + ' · ' + t('count.copiesOnSheet', {count: s.copies})
    : t('ui.importDesigns');
  const chips = $('sumChips');
  chips.textContent = '';
  const add = text => {
    const c = document.createElement('span');
    c.className = 'chip';
    c.textContent = text;
    chips.append(c);
  };
  if (s.designs) {
    add(t('count.pages', {count: s.pages}));
    add(s.sheetLabel);
    if (s.mirror) add(t('ui.mirror'));
  }
  const fill = s.pages ? s.fills.reduce((a, b) => a + b, 0) / s.pages : 0;
  $('sumBar').style.width = Math.min(100, fill) + '%';
  $('sumBar').parentElement.setAttribute('aria-valuenow', String(Math.round(fill)));
  if (s.pages) add(t('ui.percentFilled', {pct: fmt(Math.round(fill * 10) / 10)}));
  document.body.classList.toggle('has-designs', s.designs > 0);
  $('dotPack').hidden = !s.problemCount;
}
function renderGauge(s) {
  const j = gauge(s),
    g = $('gauge');
  g.hidden = !j.visible;
  if (!j.visible) return;
  $('gaugetxt').textContent = j.text;
  $('gaugebar').style.width = j.pct + '%';
  g.dataset.level = j.level;
}
function renderMini(s) {
  const w = $('miniwrap'),
    m = $('mini'),
    pv = $('pv');
  w.hidden = !s.pages;
  if (!s.pages || !pv.width) return;
  m.width = 200;
  m.height = Math.max(1, Math.round((200 * pv.height) / pv.width));
  const g = m.getContext('2d');
  g.clearRect(0, 0, m.width, m.height);
  g.fillStyle = '#fff';
  g.fillRect(0, 0, m.width, m.height);
  g.drawImage(pv, 0, 0, m.width, m.height);
  $('minihint').textContent = t('ui.pageTapToEnlarge', {page: s.page + 1});
}
function renderPages(s) {
  const box = $('pagechips');
  box.textContent = '';
  if (s.pages < 2) return;
  for (let i = 0; i < s.pages; i++) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'chip';
    b.textContent = t('ui.pageNumber', {page: i + 1});
    b.setAttribute('aria-checked', String(i === s.page));
    b.addEventListener('click', () => api.setPage(i));
    box.append(b);
  }
}
/** One row of the pre-export checklist; a failing row is a button that takes the user to the fix. */
function checklistItem(row) {
  const li = document.createElement('li');
  li.className = 'chk ' + (row.ok ? 'ok' : 'bad');
  li.innerHTML = '<span class="mk"></span><span class="tx"></span><span class="go"></span>';
  li.querySelector('.mk').textContent = row.ok ? '✓' : '!';
  li.querySelector('.tx').textContent = row.text;
  if (row.ok) return li;
  li.querySelector('.go').textContent = '›';
  li.tabIndex = 0;
  li.setAttribute('role', 'button');
  const fix = () => {
    if (row.id === 'name') {
      $('pack').focus();
      $('pack').select();
    } else goTab(row.screen);
  };
  li.addEventListener('click', fix);
  li.addEventListener('keydown', e => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      fix();
    }
  });
  return li;
}

/** Lists the files the ZIP will contain, for the options currently ticked. */
function renderZipList(s) {
  const options = {
      indiv: $('zindiv').checked,
      svg: $('zsvg').checked,
      png: $('outpng').checked,
      psd: $('outpsd').checked,
      pdf: $('outpdf').checked,
      mock: $('zmock').checked
    },
    files = s.pages
      ? zipContents({
          pack: s.exportBaseName,
          sheet: s.sheetId,
          pages: s.pages,
          mirror: s.mirror,
          designs: s.zipDesigns,
          options
        })
      : [],
    list = $('ziplist');
  list.textContent = '';
  for (const file of files) {
    const li = document.createElement('li');
    li.textContent = file.name;
    list.append(li);
  }
  $('zipsum').textContent = files.length ? t('count.filesInZip', {count: files.length}) : t('ui.tickOneType');
  $('zip').dataset.empty = files.length ? '' : '1';
}

function renderExport(s) {
  const ul = $('check');
  ul.textContent = '';
  const rows = checklist({
    designs: s.designs,
    copies: s.copies,
    pages: s.pages,
    needsCutout: s.needsCutout,
    lowDpi: s.lowDpi,
    tooLarge: s.tooLarge,
    mode: prefs.mode,
    mirror: s.mirror,
    packName: $('pack').value
  });
  for (const row of rows) ul.append(checklistItem(row));
  // ticked by default only when the pack is light
  if (!mockEdited) $('zmock').checked = s.zipDesigns.length > 0 && s.zipDesigns.length <= 12;
  renderZipList(s);
}
const formatMoney = n => (Math.round(n * 100) / 100).toFixed(2).replace('.', ',') + ' $';
function renderCost(s) {
  const price = parsePrice($('price').value),
    ul = $('costList');
  ul.textContent = '';
  const r =
    price === null || !s.pages
      ? null
      : estimateCost({
          sheetPrice: price,
          pages: s.pages,
          sheetAreaIn2: s.sheetAreaIn2,
          designs: s.costDesigns
        });
  if (!r) {
    $('costResult').textContent =
      $('price').value.trim() && price === null ? t('ui.invalidPrice') : t('ui.enterSheetPrice');
    return;
  }
  $('costResult').textContent = t('ui.costSummary', {
    total: formatMoney(r.total),
    sheets: t('count.sheets', {count: s.pages}),
    average: formatMoney(r.averagePerCopy),
    waste: r.wastePct
  });
  for (const d of r.designs) {
    const li = document.createElement('li');
    li.textContent = t('ui.costPerCopy', {name: d.name, cost: formatMoney(d.perCopy)});
    ul.append(li);
  }
}
let mockEdited = false; // dès que la personne coche ou décoche elle-même, on ne touche plus à la case
export function refresh() {
  if (!api) return;
  const s = api.state();
  renderPack(s);
  renderMini(s);
  renderGauge(s);
  renderPages(s);
  renderExport(s);
  renderCost(s);
  syncControls();
}

/* ---------- Éditeur d'une image ---------- */
let edOpen = false,
  poppingState = false;
export function openEditor() {
  if (edOpen) return;
  edOpen = true;
  $('subj').hidden = false;
  document.body.style.overflow = 'hidden';
  try {
    history.pushState({gsgEditor: true}, '');
  } catch {
    /* facultatif */
  }
  setTool('size');
}
export function closeEditor() {
  if (!edOpen) return;
  edOpen = false;
  $('subj').hidden = true;
  document.body.style.overflow = '';
  if (!poppingState && history.state && history.state.gsgEditor) {
    try {
      history.back();
    } catch {
      /* facultatif */
    }
  }
  if (api) api.editorClosed();
}
/** Editor tool id -> id of the panel it shows. */
const EDITOR_PANELS = {size: 'pSize', cutout: 'pCutout', format: 'pFormat'};
function setTool(n) {
  for (const b of document.querySelectorAll('#edtools .tool')) b.classList.toggle('on', b.dataset.tool === n);
  for (const [tool, panelId] of Object.entries(EDITOR_PANELS)) $(panelId).hidden = tool !== n;
  if (api) api.toolChanged(n);
}
function initEditor() {
  for (const b of document.querySelectorAll('#edtools .tool'))
    b.addEventListener('click', () => setTool(b.dataset.tool));
  $('edclose').addEventListener('click', closeEditor);
  $('eddone').addEventListener('click', () => {
    closeEditor();
    buzz();
  });
  window.addEventListener('popstate', () => {
    if (edOpen) {
      poppingState = true;
      closeEditor();
      poppingState = false;
    }
  });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && edOpen && !document.activeElement.matches('input[type=text]')) closeEditor();
  });
  for (const b of document.querySelectorAll('#stagebar [data-stage]'))
    b.addEventListener('click', () => {
      $('stage').className = 'bg-' + b.dataset.stage;
      for (const x of document.querySelectorAll('#stagebar [data-stage]'))
        x.setAttribute('aria-checked', String(x === b));
    });
  const ba = $('ba'),
    on = v => {
      if (api) api.beforeAfter(v);
    };
  ba.addEventListener('pointerdown', e => {
    e.preventDefault();
    ba.setPointerCapture(e.pointerId);
    on(true);
  });
  for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture'])
    ba.addEventListener(ev, () => on(false));
  ba.addEventListener('keydown', e => {
    if (e.key === ' ' || e.key === 'Enter') on(true);
  });
  ba.addEventListener('keyup', () => on(false));
}

/* ---------- Outils pour les cartes : swipe et steppers ---------- */
/** Glisser une carte : gauche = left(), droite = right(). Le défilement vertical reste libre. */
export function makeSwipe(inner, {left, right}) {
  let x0 = null,
    y0 = 0,
    dx = 0,
    on = false;
  inner.addEventListener('pointerdown', e => {
    if (e.target.closest('input,button,select,label')) return;
    x0 = e.clientX;
    y0 = e.clientY;
    dx = 0;
    on = false;
  });
  inner.addEventListener('pointermove', e => {
    if (x0 === null) return;
    const mx = e.clientX - x0,
      my = e.clientY - y0;
    if (!on && Math.abs(mx) > 12 && Math.abs(mx) > Math.abs(my) * 1.4) {
      on = true;
      inner.setPointerCapture(e.pointerId);
      inner.style.transition = 'none';
    }
    if (on) {
      dx = Math.max(-140, Math.min(140, mx));
      inner.style.transform = 'translateX(' + dx + 'px)';
    }
  });
  const end = () => {
    if (x0 === null) return;
    const completed = on;
    x0 = null;
    inner.style.transition = '';
    inner.style.transform = '';
    if (completed) {
      inner.dataset.swiped = '1';
      setTimeout(() => delete inner.dataset.swiped, 50);
      if (dx < -80) left();
      else if (dx > 80) right();
    }
    on = false;
  };
  inner.addEventListener('pointerup', end);
  inner.addEventListener('pointercancel', end);
  inner.addEventListener(
    'click',
    e => {
      if (inner.dataset.swiped) e.stopImmediatePropagation();
    },
    true
  );
}
/** Boutons − et + (avec répétition en maintenant) et champ texte reliés à une valeur. */
export function bindStepper({
  minus,
  plus,
  input,
  get,
  set,
  step,
  min,
  max,
  format = String,
  parse = parseNum
}) {
  const clamp = v => Math.max(min, Math.min(max, (Math.round((v / step) * 1e6) / 1e6) * step));
  const apply = v => {
    v = clamp(v);
    set(v);
    input.value = format(v);
  };
  let rep = 0,
    hold = 0;
  const go = d => () => apply(get() + d * step);
  for (const [btn, d] of [
    [minus, -1],
    [plus, 1]
  ]) {
    btn.addEventListener('pointerdown', e => {
      if (e.button) return;
      go(d)();
      buzz(6);
      hold = setTimeout(() => {
        rep = setInterval(go(d), 90);
      }, 450);
    });
    for (const ev of ['pointerup', 'pointerleave', 'pointercancel'])
      btn.addEventListener(ev, () => {
        clearTimeout(hold);
        clearInterval(rep);
      });
    btn.addEventListener('keydown', e => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        go(d)();
      }
    });
  }
  input.addEventListener('input', () => {
    const v = parse(input.value);
    if (Number.isFinite(v) && v >= min && v <= max) set(v);
  });
  input.addEventListener('blur', () => {
    input.value = format(get());
  });
}

/* ---------- Démarrage ---------- */
export function initUi(a) {
  api = a;
  initThemes();
  initSettings();
  initMode();
  initZoom();
  initEditor();
  for (const b of document.querySelectorAll('.tab')) b.addEventListener('click', () => goTab(b.dataset.go));
  $('miniwrap').addEventListener('click', () => goTab('sheet'));
  $('gauge').addEventListener('click', () => goTab('sheet'));
  $('price').value = prefs.price || '';
  $('price').addEventListener('input', () => {
    prefs.price = $('price').value;
    persistPrefs();
    refresh();
  });
  $('fab').addEventListener('click', () => $('file').click());
  for (const id of ['zindiv', 'zsvg', 'outpng', 'outpsd', 'outpdf', 'zmock'])
    $(id).addEventListener('change', () => {
      if (id === 'zmock') mockEdited = true;
      refresh();
    });
  $('pack').addEventListener('input', refresh);
  $('pack').addEventListener('keydown', e => {
    if (e.key === 'Enter') $('pack').blur();
  });
  document.addEventListener('gsg:update', refresh);
  syncControls();
}
