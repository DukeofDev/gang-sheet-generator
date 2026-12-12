// Interface : plusieurs designs sur une ou plusieurs feuilles, export PSD / PNG.
import {DPI, mmToPx, fmt, parseNum} from './units.js';
import {pack} from './packing.js';
import {planSheet} from './multipack.js';
import {dpiInfo} from './dpi.js';
import {slug, nomPng, nomGangsheet} from './noms-fichiers.js';
import {buildPSD} from './psd.js';
import {encodePngRows} from './pngstream.js';
import {buildPdfRows} from './pdf.js';
import {buildZip} from './zip.js';
import {composeRow} from './compose.js';
import {PRESETS, presetById, customSheet, sheetPx as toPx} from './sheets.js';
import {Source} from './source.js';
import {previewSprites, entrySprites, entryRgba, planesOf} from './render.js';

const MAX_DESIGN_PX = 16e6;      // limite des canvas des navigateurs mobiles
const $ = id => document.getElementById(id);
const num = id => parseNum($(id).value);
const entries = [];
let sel = null, page = 0, plan = null, view = null, nextEntry = 1, timer = 0, srcTimer = 0, tolTimer = 0, upTok = 0;

/** Format de feuille choisi : {ok, w, h, id} (pouces) ou {ok:false, why}. */
function sheet() {
  const v = $('sheet').value;
  if (v === 'custom') return customSheet(num('cw'), num('ch'));
  const p = presetById(v); return {ok: true, w: p.w, h: p.h, id: p.id};
}
const sheetPx = sh => toPx(sh.w, sh.h);
const sheetText = sh => fmt(sh.w) + ' × ' + fmt(sh.h) + ' po';
const entryPx = e => { const w = Math.max(1, Math.round(e.widthIn * DPI)); return {w, h: Math.max(1, Math.round(w / e.source.ratio))}; };
const validW = e => { const {w, h} = entryPx(e); return e.widthIn >= 0.25 && h >= 8 && w * h <= MAX_DESIGN_PX; };
const getEntry = id => entries.find(e => e.id === id);
const say = t => { $('msg').textContent = t; };
const vsay = t => { $('vmsg').textContent = t; };
const plural = (n, one, many) => n + ' ' + (n > 1 ? many : one);

/* ---------- Plan de feuille ---------- */
function settings() {
  const margin = num('margin'), gap = num('gap');
  if (!(margin >= 0 && margin <= 50 && gap >= 0 && gap <= 50)) return null;
  return {margin: mmToPx(margin), gap: mmToPx(gap)};
}
function planFor(sh, st) {
  const {W, H} = sheetPx(sh);
  const designs = entries.filter(validW).map(e => ({id: e.id, ...entryPx(e), qty: e.qty, rotate: e.rotate}));
  return planSheet({pageW: W, pageH: H, margin: st.margin, gap: st.gap, designs});
}
function capacity(e, st) {
  const sh = sheet(); if (!sh.ok) return 1;
  const {W, H} = sheetPx(sh), {w, h} = entryPx(e);
  return pack(W - 2 * st.margin, H - 2 * st.margin, w, h, st.gap, e.rotate).length;
}

/* ---------- Liste des designs ---------- */
function itemEl(e) {
  const li = document.createElement('li'); li.className = 'item'; li.dataset.id = e.id;
  li.innerHTML = '<canvas class="th" width="64" height="64"></canvas><div class="im">' +
    '<input type="text" class="nm" aria-label="Nom du design">' +
    '<div class="r"><span>Largeur</span><input type="text" inputmode="decimal" class="w" aria-label="Largeur en pouces"><span>po × <b class="hh"></b> po</span></div>' +
    '<div class="r"><span>Quantité</span><input type="text" inputmode="numeric" class="q" aria-label="Quantité"><button class="btn mx" type="button">Max</button>' +
    '<label class="chk" style="margin:0"><input type="checkbox" class="rot"> Rotation</label></div>' +
    '<span class="dpi"></span>' +
    '<div class="acts"><button class="btn ed" type="button">Détourer / SVG</button><button class="btn dup" type="button">Dupliquer</button><button class="btn del" type="button">Retirer</button></div></div>';
  const q = s => li.querySelector(s);
  q('.nm').value = e.name; q('.w').value = fmt(e.widthIn); q('.q').value = e.qty; q('.rot').checked = e.rotate;
  li.addEventListener('click', ev => { if (!ev.target.closest('input,button,label')) select(e.id); });
  q('.nm').addEventListener('input', ev => { e.name = ev.target.value; });
  q('.nm').addEventListener('focus', () => select(e.id));
  q('.w').addEventListener('input', ev => { const v = parseNum(ev.target.value); if (v > 0) { e.widthIn = v; refreshItem(e); later(); } });
  q('.q').addEventListener('input', ev => { const v = parseNum(ev.target.value); e.qty = v >= 0 ? Math.floor(v) : 0; later(); });
  q('.mx').addEventListener('click', () => { const st = settings(); if (!st) return; e.qty = Math.max(1, capacity(e, st)); q('.q').value = e.qty; later(); });
  q('.rot').addEventListener('change', ev => { e.rotate = ev.target.checked; later(); });
  q('.ed').addEventListener('click', () => { select(e.id); $('subj').scrollIntoView({behavior: 'smooth', block: 'start'}); });
  q('.dup').addEventListener('click', () => {
    const c = {...e, id: nextEntry++, name: e.name + ' (copie)'}; entries.splice(entries.indexOf(e) + 1, 0, c);
    renderList(); select(c.id); later();
  });
  q('.del').addEventListener('click', () => removeEntry(e));
  e.el = li; paintThumb(e);
  return li;
}
function refreshItem(e) {
  const li = e.el; if (!li) return;
  const ok = validW(e), px = entryPx(e);
  li.querySelector('.hh').textContent = ok ? fmt(px.h / DPI) : '?';
  const info = dpiInfo({srcPx: e.source.srcPx, inches: e.widthIn, vector: e.source.srcPx === Infinity}), b = li.querySelector('.dpi');
  b.className = 'dpi ' + info.level; b.textContent = info.text;
  li.classList.toggle('sel', e.id === sel);
}
async function paintThumb(e) {
  try {
    const c = await e.source.thumb(64), t = e.el.querySelector('canvas.th'), g = t.getContext('2d');
    g.clearRect(0, 0, 64, 64); g.drawImage(c, (64 - c.width) / 2, (64 - c.height) / 2, c.width, c.height);
  } catch { /* vignette facultative */ }
}
function renderList() {
  const ul = $('list'); ul.textContent = '';
  for (const e of entries) { ul.append(itemEl(e)); refreshItem(e); }
}
function removeEntry(e) {
  entries.splice(entries.indexOf(e), 1);
  if (!entries.some(x => x.source === e.source)) e.source.release();
  if (sel === e.id) { sel = null; if (entries.length) select(entries[Math.min(entries.length - 1, 0)].id); else showSubject(); }
  renderList(); later();
}

/* ---------- Ajout d'images ---------- */
async function addFiles(files) {
  const list = [...files]; if (!list.length) return;
  say('');
  let added = 0;
  for (const file of list) {
    const name = file.name || '';
    if (!(/^image\/(png|jpeg|webp|svg\+xml)$/.test(file.type) || /\.(png|jpe?g|webp|svg)$/i.test(name))) { say('« ' + name + ' » : formats acceptés : PNG, JPG, WebP et SVG.'); continue; }
    try {
      say('Lecture de ' + name + '…');
      const src = await Source.fromFile(file); src.onChange = () => sourceChanged(src);
      const r = src.ratio, two = 2;
      const e = {id: nextEntry++, source: src, name: src.name, widthIn: r >= 1 ? two : two * r, qty: 1, rotate: true};
      if (!entries.length) { const st = settings(); if (st) e.qty = Math.max(1, capacity(e, st)); }
      entries.push(e); added++;
      if (list.length > 1) src.release();
    } catch (err) { say('« ' + name + ' » : ' + (err && err.message || 'impossible de lire cette image.')); }
  }
  if (!added) return;
  renderList();
  await select(entries[entries.length - added].id);
  say(''); later();
}

/* ---------- Sujet : détourage et vectorisation du design sélectionné ---------- */
const cur = () => { const e = getEntry(sel); return e && e.source; };
function showSubject() {
  const s = cur();
  $('subj').hidden = !s;
  if (!s) return;
  $('subjTitle').textContent = 'Sujet : ' + (getEntry(sel).name || s.name);
  $('trim').checked = s.trim;
  $('rasterOnly').hidden = s.kind === 'svg';
  $('rmbg').checked = s.rmbg; $('tools').hidden = !s.rmbg;
  $('tol').value = s.tol; $('tolv').textContent = s.tol; $('shrink').value = s.shrink; $('shrinkv').textContent = s.shrink;
  $('contig').checked = s.contig;
  $('ncol').value = s.vopts.ncol; $('prec').value = s.vopts.prec; $('noise').value = s.vopts.noise;
  $('undo').disabled = !s.undo.length;
  vsay(''); vectorUi(s); drawEditor();
}
function vectorUi(s) {
  const img = $('svgprev');
  if (img.src) { URL.revokeObjectURL(img.src); img.removeAttribute('src'); }
  $('vres').hidden = !s.traced;
  if (s.traced) { img.src = URL.createObjectURL(new Blob([s.traced.text], {type: 'image/svg+xml'})); $('usesvg').checked = s.usesvg; }
}
async function select(id) {
  const e = getEntry(id); if (!e) return;
  const prev = cur();
  sel = id;
  if (prev && prev !== e.source && !entries.some(x => x.source === prev && x.id === id)) prev.release();
  await e.source.ensureWork();
  showSubject();
  for (const x of entries) x.el && x.el.classList.toggle('sel', x.id === sel);
}
function drawEditor() {
  const s = cur();
  if (!s || !s.wk || !s.mask || !s.rmbg) return;
  const ed = $('ed'), k = Math.min(1, 900 / Math.max(s.wk.W, s.wk.H));
  ed.width = Math.max(1, Math.round(s.wk.W * k)); ed.height = Math.max(1, Math.round(s.wk.H * k));
  const g = ed.getContext('2d'); g.imageSmoothingQuality = 'high';
  g.drawImage(s.cutCanvas(false), 0, 0, ed.width, ed.height);
}
/** Appelé quand le détourage d'une source change : on remet à jour ce qui en dépend. */
function sourceChanged(src) {
  if (cur() === src) { $('undo').disabled = !src.undo.length; vsay(''); vectorUi(src); drawEditor(); }
  clearTimeout(srcTimer); srcTimer = setTimeout(() => afterPrepare(src), 180);
}
async function afterPrepare(src) {
  await src.prepare();
  for (const e of entries) if (e.source === src) { refreshItem(e); paintThumb(e); }
  later(0);
}

$('trim').addEventListener('change', () => { const s = cur(); if (s) { s.trim = $('trim').checked; afterPrepare(s); } });
$('rmbg').addEventListener('change', () => {
  const s = cur(); if (!s || !s.wk) return;
  s.rmbg = $('rmbg').checked; if (s.rmbg && !s.mask) s.initMask();
  $('tools').hidden = !s.rmbg; s.maskChanged();
});
$('tol').addEventListener('input', () => {
  const s = cur(); $('tolv').textContent = $('tol').value;
  if (!s || !s.mask) return;
  s.tol = +$('tol').value;
  if (s.manual) return;
  clearTimeout(tolTimer); tolTimer = setTimeout(() => { s.initMask(); s.maskChanged(); }, 120);
});
$('shrink').addEventListener('input', () => {
  const s = cur(); $('shrinkv').textContent = $('shrink').value; if (!s) return;
  s.shrink = +$('shrink').value; if (s.mask) { clearTimeout(tolTimer); tolTimer = setTimeout(() => s.maskChanged(), 120); }
});
$('contig').addEventListener('change', () => { const s = cur(); if (s) s.contig = $('contig').checked; });
$('auto').addEventListener('click', () => { const s = cur(); if (s && s.wk) { s.initMask(); s.maskChanged(); } });
$('undo').addEventListener('click', () => { const s = cur(); if (s) s.undoLast(); });
$('ed').addEventListener('click', e => {
  const s = cur(); if (!s || !s.wk || !s.mask) return;
  const r = $('ed').getBoundingClientRect();
  s.touch(Math.floor((e.clientX - r.left) / r.width * s.wk.W), Math.floor((e.clientY - r.top) / r.height * s.wk.H), document.querySelector('input[name=tool]:checked').value === 'keep');
});
for (const id of ['ncol', 'prec', 'noise']) $(id).addEventListener('change', () => { const s = cur(); if (s) s.vopts = {ncol: +$('ncol').value, prec: $('prec').value, noise: +$('noise').value}; });
$('vec').addEventListener('click', async () => {
  const s = cur(); if (!s) return;
  if (typeof ImageTracer === 'undefined') { vsay('La bibliothèque de vectorisation n\'a pas pu se charger.'); return; }
  $('vec').disabled = true; vsay('Vectorisation en cours…');
  await new Promise(r => setTimeout(r, 40));
  try {
    const r = await s.vectorize(ImageTracer, vsay);
    if (cur() === s) { vectorUi(s); vsay('SVG prêt : ' + r.shapes + ' formes, ' + Math.max(1, Math.round(r.text.length / 1024)) + ' Ko.'); }
    for (const e of entries) if (e.source === s) { refreshItem(e); paintThumb(e); }
    later(0);
  } catch (err) { vsay('Échec : ' + (err && err.message || err)); }
  $('vec').disabled = false;
});
$('usesvg').addEventListener('change', () => { const s = cur(); if (s) { s.usesvg = $('usesvg').checked; afterPrepare(s); } });

async function saveFile(blob, filename) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = filename; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
const why = e => 'Échec : ' + (e && e.message || e);
$('dlsvg').addEventListener('click', async () => {
  const s = cur(); if (!s || !s.traced) return;
  try { await saveFile(new Blob([s.traced.text], {type: 'image/svg+xml'}), slug(s.name) + '.svg'); vsay('SVG enregistré.'); } catch (e) { vsay(why(e)); }
});
$('dlpng').addEventListener('click', async () => {
  const s = cur(); if (!s || !s.wk) return;
  try { const r = await s.detouredPng(); await saveFile(r.blob, slug(s.name) + '_detoure.png'); vsay('PNG enregistré (' + r.w + ' × ' + r.h + ' px).'); } catch (e) { vsay(why(e)); }
});

/* ---------- Aperçu ---------- */
function later(ms = 250) { clearTimeout(timer); view = null; $('go').disabled = true; timer = setTimeout(update, ms); }
const wanted = () => [$('outpsd').checked && 'psd', $('outpng').checked && 'png', $('outpdf').checked && 'pdf'].filter(Boolean);
function goLabel() {
  const w = wanted(), n = plan ? plan.pages.length : 0, more = n > 1 ? ' (' + n + ' pages)' : '';
  const names = {psd: 'PSD', png: 'PNG', pdf: 'PDF'};
  $('go').textContent = 'Télécharger ' + (w.length ? w.map(k => names[k]).join(', ').replace(/, ([^,]*)$/, ' et $1') : 'les fichiers') + more;
  $('go').disabled = !view || !w.length;
  $('zip').disabled = !view;
}

async function update() {
  const my = ++upTok, sh = sheet(), pv = $('pv'), g = pv.getContext('2d');
  const {W, H} = sh.ok ? sheetPx(sh) : {W: 2550, H: 3300}, scale = W / pv.width;
  plan = null; view = null; $('go').disabled = true; $('zip').disabled = true; $('warn').textContent = '';
  const blank = () => { pv.height = Math.round(H / scale); g.clearRect(0, 0, pv.width, pv.height); $('pager').hidden = true; };
  const st = settings();
  if (!sh.ok) { blank(); $('count').textContent = sh.why; goLabel(); return; }
  if (!entries.length) { blank(); $('count').textContent = 'Ajoute une image pour commencer'; goLabel(); return; }
  if (!st) { blank(); $('count').textContent = 'Marge et espace : entre 0 et 50 mm'; goLabel(); return; }
  plan = planFor(sh, st);
  const bad = entries.filter(e => !validW(e));
  const notes = [];
  if (bad.length) notes.push('Taille invalide (largeur d\'au moins 0,25 po, et au plus ~16 millions de pixels soit 13 × 13 po) : ' + bad.map(e => e.name).join(', ') + '.');
  const big = plan.unplaced.map(u => entries.find(e => e.id === u.id)).filter(Boolean);
  if (big.length) notes.push('Trop grand pour cette feuille (ou rotation désactivée) : ' + big.map(e => e.name).join(', ') + '. Ces designs ne sont pas placés.');
  const low = entries.filter(e => validW(e) && e.qty > 0 && dpiInfo({srcPx: e.source.srcPx, inches: e.widthIn, vector: e.source.srcPx === Infinity}).level === 'bad');
  if (low.length) notes.push('Résolution trop basse (sous 200 DPI) : ' + low.map(e => e.name).join(', ') + '. Réduis leur taille ou vectorise-les.');
  $('warn').textContent = notes.join(' ');
  const total = plan.pages.reduce((t, x) => t + x.items.length, 0);
  if (!plan.pages.length) { blank(); $('count').textContent = notes.length ? 'Rien à placer sur cette feuille' : 'Quantité à 0 : rien à placer'; goLabel(); return; }
  page = Math.min(page, plan.pages.length - 1);
  $('count').textContent = plural(total, 'design', 'designs') + ' sur ' + plural(plan.pages.length, 'page', 'pages') + ' · ' + sheetText(sh);
  await drawPage(my, scale);
}

async function drawPage(my, scale) {
  const sh = sheet(), {W, H} = sheetPx(sh), pv = $('pv'), g = pv.getContext('2d'), st = settings(), mirror = $('mirror').checked;
  const pg = plan.pages[page];
  const need = [...new Set(pg.items.map(i => i.id))], pre = new Map();
  try {
    for (const id of need) { const e = getEntry(id), {w, h} = entryPx(e); pre.set(id, await previewSprites(e.source, w, h, mirror, scale)); }
  } catch { if (my === upTok) $('count').textContent = 'Impossible de dessiner une des images.'; return; }
  if (my !== upTok) return;
  pv.height = Math.round(H / scale); g.clearRect(0, 0, pv.width, pv.height);
  g.save(); g.setLineDash([5, 4]); g.strokeStyle = '#d0306c';
  g.strokeRect(st.margin / scale, st.margin / scale, (W - 2 * st.margin) / scale, (H - 2 * st.margin) / scale); g.restore();
  for (const p of pg.items) g.drawImage(pre.get(p.id)[p.rot ? 'rot' : 'up'], p.x / scale, p.y / scale, p.w / scale, p.h / scale);
  const n = plan.pages.length;
  $('pager').hidden = false;
  $('pageinfo').textContent = 'Page ' + (page + 1) + ' / ' + n + ' · ' + fmt(Math.round(pg.fill * 10) / 10) + ' % rempli';
  $('prev').disabled = page === 0; $('next').disabled = page >= n - 1;
  view = {sh, plan, mirror};
  goLabel();
}
const turn = d => { if (!plan) return; page = Math.max(0, Math.min(plan.pages.length - 1, page + d)); const my = ++upTok; drawPage(my, sheetPx(sheet()).W / $('pv').width); };
$('prev').addEventListener('click', () => turn(-1));
$('next').addEventListener('click', () => turn(1));

/* ---------- Export ---------- */
for (const id of ['outpsd', 'outpng', 'outpdf']) $(id).addEventListener('change', goLabel);
const pause = ms => new Promise(r => setTimeout(r, ms));
const mo = blob => (blob.size / 1048576).toFixed(1).replace('.', ',') + ' Mo';

/** Pixels de chaque design de la vue, une seule fois (à l'endroit, et tourné si une copie l'est). */
async function renderSprites(v) {
  const sprites = new Map();
  for (const id of new Set(v.plan.pages.flatMap(p => p.items.map(i => i.id)))) {
    const e = getEntry(id), {w, h} = entryPx(e), rot = v.plan.pages.some(p => p.items.some(i => i.id === id && i.rot));
    sprites.set(id, await entrySprites(e.source, w, h, v.mirror, rot));
  }
  return sprites;
}
/** Un fichier de feuille (une page, un format). Aucun canvas : composition ligne par ligne. */
async function sheetFile(v, sprites, planes, n, kind, packName) {
  const {W, H} = sheetPx(v.sh), pg = v.plan.pages[n];
  const placed = pg.items.map(it => { const sp = sprites.get(it.id); return {x: it.x, y: it.y, ...(it.rot ? sp.rot : sp.up), name: it.id, copy: it.copy}; });
  const name = nomGangsheet(packName, v.sh.id, n + 1, kind, v.mirror);
  if (kind === 'psd') {
    const items = pg.items.map(it => {
      const sp = sprites.get(it.id), s = it.rot ? sp.rot : sp.up;
      if (!planes.has(s)) planes.set(s, planesOf(s));
      return {x: it.x, y: it.y, sprite: planes.get(s), name: getEntry(it.id).name + ' ' + (it.copy + 1)};
    });
    return {name, blob: buildPSD(W, H, items)};
  }
  const row = new Uint8ClampedArray(W * 4), rows = y => { composeRow(placed, y, W, row); return row; };
  return {name, blob: kind === 'png' ? await encodePngRows(W, H, rows, DPI) : await buildPdfRows(W, H, rows, DPI)};
}
const exportName = v => { const p = $('pack').value.trim(); if (p) return p; const f = entries.find(e => v.plan.pages[0].items.some(i => i.id === e.id)); return f ? f.name : 'pack'; };

$('go').addEventListener('click', async () => {
  if (!view || !wanted().length) return;
  const v = view, pk = exportName(v), done = [];
  $('go').disabled = true; $('zip').disabled = true;
  try {
    say('Préparation des images…'); await pause(40);
    const sprites = await renderSprites(v), planes = new Map();
    for (let n = 0; n < v.plan.pages.length; n++) for (const kind of wanted()) {
      say('Création du ' + kind.toUpperCase() + (v.plan.pages.length > 1 ? ' (page ' + (n + 1) + ' / ' + v.plan.pages.length + ')' : '') + '…'); await pause(40);
      const f = await sheetFile(v, sprites, planes, n, kind, pk);
      await saveFile(f.blob, f.name); done.push(f.name + ' (' + mo(f.blob) + ')'); await pause(250);
    }
    say('Prêt : ' + done.join(', ') + '.');
  } catch (e) { say((done.length ? done.length + ' fichier(s) enregistré(s). ' : '') + why(e)); }
  goLabel();
});

$('zip').addEventListener('click', async () => {
  if (!view) return;
  const v = view, pk = exportName(v), files = [];
  $('go').disabled = true; $('zip').disabled = true;
  try {
    say('Préparation des images…'); await pause(40);
    const sprites = await renderSprites(v), planes = new Map(), valid = entries.filter(validW);
    for (let i = 0; i < valid.length; i++) {
      const e = valid[i], {w, h} = entryPx(e);
      say('Design ' + (i + 1) + ' / ' + valid.length + '…'); await pause(20);
      const rgba = await entryRgba(e.source, w, h, v.mirror);
      files.push({name: nomPng(pk, entries.indexOf(e) + 1, e.widthIn, DPI, v.mirror), data: await encodePngRows(w, h, y => rgba.subarray(y * w * 4, (y + 1) * w * 4), DPI)});
    }
    for (let n = 0; n < v.plan.pages.length; n++) for (const kind of ['png', 'psd', 'pdf']) {
      say('Feuille ' + (n + 1) + ' / ' + v.plan.pages.length + ' : ' + kind.toUpperCase() + '…'); await pause(20);
      const f = await sheetFile(v, sprites, planes, n, kind, pk);
      files.push({name: f.name, data: f.blob});
    }
    say('Assemblage du ZIP…'); await pause(20);
    const zip = await buildZip(files);
    await saveFile(zip, slug(pk, 'pack') + '_pack.zip');
    say('Pack prêt : ' + files.length + ' fichiers, ' + mo(zip) + '.');
  } catch (e) { say(why(e)); }
  goLabel();
});

/* ---------- Réglages de la feuille ---------- */
$('file').addEventListener('change', e => { addFiles(e.target.files); e.target.value = ''; });
for (const ev of ['dragover', 'dragleave', 'drop']) $('drop').addEventListener(ev, e => {
  e.preventDefault(); $('drop').classList.toggle('over', ev === 'dragover');
  if (ev === 'drop') addFiles(e.dataTransfer.files);
});
for (const id of ['margin', 'gap', 'cw', 'ch']) $(id).addEventListener('input', () => { page = 0; later(); });
$('mirror').addEventListener('change', () => later(0));
$('sheet').innerHTML = PRESETS.map(p => '<option value="' + p.id + '">' + p.label + (p.note ? ' (' + p.note + ')' : '') + '</option>').join('') + '<option value="custom">Taille personnalisée…</option>';
$('sheet').addEventListener('change', () => { $('customRow').hidden = $('sheet').value !== 'custom'; page = 0; later(0); });
document.querySelectorAll('input[name=bg]').forEach(r => r.addEventListener('change', () => { $('pv').className = 'bg-' + document.querySelector('input[name=bg]:checked').value; }));
goLabel();
update();
