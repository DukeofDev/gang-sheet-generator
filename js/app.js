// Interface : une image (ou un SVG) répétée sur une feuille, export PSD / PNG.
import {DPI, PER_INCH, mmToPx, fmt, parseNum} from './units.js';
import {layout} from './packing.js';
import {flood, autoMask, erode, buildCutData, alphaMask} from './mask.js';
import {withDpi} from './png.js';
import {buildPSD, toPlanes} from './psd.js';
import {svgInfo, traceRgba} from './vector.js';
import {canvas, trimmed, resize, rotated, putRgba, renderSvg, trimSvg, nextId} from './canvas.js';

const PAGE_W = 2550, PAGE_H = {11: 3300, 14: 4200};
const $ = id => document.getElementById(id);
const num = id => parseNum($(id).value);

/* ---------- Détourage : état ---------- */
const MAXWORK = 3000;
let wk = null, mask = null, undo = [], manual = 0, maskVer = 0, fullC = null, eroCache = null;
const cutCache = {};
let imported = null, importedRaw = null, traced = null;
let source = null, fileName = '', state = null, timer = 0, srcTimer = 0, tolTimer = 0;

const tolDist = () => +$('tol').value * 1.8;
const shrink = () => +$('shrink').value;

function makeWork(bmp) {
  const k = Math.min(1, MAXWORK / Math.max(bmp.width, bmp.height));
  const W = Math.max(1, Math.round(bmp.width * k)), H = Math.max(1, Math.round(bmp.height * k));
  const c = canvas(W, H), g = c.getContext('2d', {willReadFrequently: true});
  g.imageSmoothingQuality = 'high'; g.drawImage(bmp, 0, 0, W, H);
  const d = g.getImageData(0, 0, W, H).data;
  let clear = 0; for (let i = 3; i < d.length; i += 4) if (d[i] < 16) clear++;
  return {W, H, d, bmp, clearRatio: clear / (W * H)};
}

function erodedMask() {
  const key = maskVer + '|' + shrink();
  if (!eroCache || eroCache.key !== key) eroCache = {key, m: shrink() > 0 ? erode(mask, wk.W, wk.H, shrink()) : mask};
  return eroCache.m;
}
function cutCanvas(soft) {
  const key = maskVer + '|' + shrink() + '|' + soft, e = cutCache[soft];
  if (!e || e.key !== key) cutCache[soft] = {key, c: putRgba(buildCutData(wk, erodedMask(), soft), wk.W, wk.H)};
  return cutCache[soft].c;
}
function fullCanvas() {
  if (!fullC) { fullC = canvas(wk.bmp.width, wk.bmp.height); fullC.getContext('2d').drawImage(wk.bmp, 0, 0); }
  return fullC;
}
function makeSource() {
  if (!wk) return null;
  const c = $('rmbg').checked && mask ? cutCanvas(true) : fullCanvas();
  return $('trim').checked ? trimmed(c) : c;
}
/** Masque réellement utilisé pour vectoriser */
function effectiveMask() { return $('rmbg').checked && mask ? erodedMask() : alphaMask(wk); }

function drawEditor() {
  if (!wk || !mask || !$('rmbg').checked) return;
  const ed = $('ed'), k = Math.min(1, 900 / Math.max(wk.W, wk.H));
  ed.width = Math.max(1, Math.round(wk.W * k)); ed.height = Math.max(1, Math.round(wk.H * k));
  const g = ed.getContext('2d'); g.imageSmoothingQuality = 'high';
  g.drawImage(cutCanvas(false), 0, 0, ed.width, ed.height);
}

function vsay(t) { $('vmsg').textContent = t; }
function dropSvg() {
  traced = null; $('usesvg').checked = false; $('vres').hidden = true;
  if ($('svgprev').src) { URL.revokeObjectURL($('svgprev').src); $('svgprev').removeAttribute('src'); }
}
function maskChanged() {
  maskVer++; dropSvg(); vsay('');
  $('undo').disabled = !undo.length;
  drawEditor();
  clearTimeout(srcTimer); srcTimer = setTimeout(() => prepare(false), 180);
}
function initMask() { mask = autoMask(wk, tolDist()); undo = []; manual = 0; }

/* ---------- Vectorisation ---------- */
async function vectorize() {
  if (!wk) return;
  if (typeof ImageTracer === 'undefined') { vsay('La bibliothèque de vectorisation n\'a pas pu se charger.'); return; }
  $('vec').disabled = true; vsay('Vectorisation en cours…');
  await new Promise(r => setTimeout(r, 40));
  try {
    let c = trimmed(putRgba(buildCutData(wk, effectiveMask(), false), wk.W, wk.H));
    const L = Math.max(c.width, c.height), s = L < 900 ? Math.min(4, 1100 / L) : (L > 1500 ? 1500 / L : 1);
    if (s !== 1) c = resize(c, Math.max(1, Math.round(c.width * s)), Math.max(1, Math.round(c.height * s)));
    const id = c.getContext('2d', {willReadFrequently: true}).getImageData(0, 0, c.width, c.height);
    const r = await traceRgba(ImageTracer, id, {ncol: +$('ncol').value, prec: $('prec').value, noise: +$('noise').value}, vsay);
    traced = {text: r.text, vb: [0, 0, r.W, r.H], id: nextId(), solid: true};
    const url = URL.createObjectURL(new Blob([r.text], {type: 'image/svg+xml'}));
    if ($('svgprev').src) URL.revokeObjectURL($('svgprev').src);
    $('svgprev').src = url; $('vres').hidden = false; $('usesvg').checked = true;
    vsay('SVG prêt : ' + r.shapes + ' formes, ' + Math.max(1, Math.round(r.text.length / 1024)) + ' Ko.');
    prepare(false);
  } catch (e) { vsay('Échec : ' + (e && e.message || e)); }
  $('vec').disabled = false;
}

/* ---------- Interface ---------- */
function currentVec() { return imported || (traced && $('usesvg').checked ? traced : null); }
function has() { return !!(currentVec() || source); }
function ratio() { const v = currentVec(); return v ? v.vb[2] / v.vb[3] : source ? source.width / source.height : 1; }

function syncSize(changed) {
  if (!$('lock').checked || !has()) return;
  const v = num(changed);
  if (v > 0) $(changed === 'w' ? 'h' : 'w').value = fmt(changed === 'w' ? v / ratio() : v * ratio());
}

function say(text) { $('msg').textContent = text; }

let upTok = 0, upCache = null;
async function getUpright(w, h) {
  const v = currentVec();
  if (!v) return resize(source, w, h);
  const key = v.id + ':' + w + 'x' + h;
  if (!upCache || upCache.key !== key) upCache = {key, c: await renderSvg(v, w, h)};
  return upCache.c;
}

async function update() {
  const my = ++upTok;
  state = null; $('go').disabled = true; $('warn').textContent = '';
  const sheet = $$sheet();
  const u = PER_INCH[$('unit').value], wi = num('w') / u, hi = num('h') / u;
  const margin = num('margin'), gap = num('gap');
  const pv = $('pv'), g = pv.getContext('2d');
  $('n11').textContent = $('n14').textContent = '–';
  const blank = () => { pv.height = PAGE_H[sheet] / 4; g.clearRect(0, 0, pv.width, pv.height); };
  if (!has()) { blank(); $('count').textContent = 'Ajoute une image pour commencer'; return; }
  if (!(wi >= .25 && hi >= .25 && wi <= 14 && hi <= 14)) { blank(); $('count').textContent = 'Dimensions invalides (entre 0,25 et 14 po)'; return; }
  if (!(margin >= 0 && margin <= 50 && gap >= 0 && gap <= 50)) { blank(); $('count').textContent = 'Marge et espace : entre 0 et 50 mm'; return; }
  const w = Math.round(wi * DPI), h = Math.round(hi * DPI), m = mmToPx(margin), gp = mmToPx(gap);
  const all = {};
  for (const s of [11, 14]) {
    all[s] = layout(PAGE_W, PAGE_H[s], w, h, m, gp, $('rot').checked);
    const n = all[s].items.length; $('n' + s).textContent = n + (n > 1 ? ' designs' : ' design');
  }
  const L = all[sheet];
  const frame = () => { g.setLineDash([5, 4]); g.strokeStyle = '#d0306c'; g.strokeRect(m / 4, m / 4, (PAGE_W - 2 * m) / 4, (L.H - 2 * m) / 4); };
  if (!L.items.length) { blank(); frame(); $('count').textContent = 'Le design est trop grand pour cette feuille'; return; }
  let upright;
  try { upright = await getUpright(w, h); } catch { if (my === upTok) { blank(); $('count').textContent = 'Impossible de dessiner cette image.'; } return; }
  if (my !== upTok) return;
  const turned = L.items.some(p => p.rot) ? rotated(upright) : null;
  const small = resize(upright, Math.max(1, Math.round(w / 4)), Math.max(1, Math.round(h / 4)));
  const smallR = turned ? rotated(small) : null;
  blank(); frame();
  for (const p of L.items) g.drawImage(p.rot ? smallR : small, p.x / 4, p.y / 4, p.w / 4, p.h / 4);
  const n = L.items.length;
  $('count').textContent = n + (n > 1 ? ' designs' : ' design') + ' sur 8,5 × ' + sheet + ' po' + (currentVec() ? ' (vectoriel)' : '');
  if (!currentVec()) {
    const eff = Math.min(source.width / wi, source.height / hi);
    if (eff < DPI - 1) $('warn').textContent = 'Ton image donne environ ' + Math.round(eff) + ' DPI à cette taille : elle sera agrandie et pourrait être floue. Idéal : au moins ' + w + ' × ' + h + ' px. Vectoriser le sujet règle ce problème.';
  }
  state = {sheet, L, upright, turned};
  $('go').disabled = !wanted().length;
}
function wanted() { return [$('outpsd').checked && 'psd', $('outpng').checked && 'png'].filter(Boolean); }
function goLabel() {
  const w = wanted();
  $('go').textContent = w.length === 2 ? 'Télécharger le PSD et le PNG' : w[0] === 'png' ? 'Télécharger le PNG' : 'Télécharger le PSD';
  if (state) $('go').disabled = !w.length;
}
function $$sheet() { return +document.querySelector('input[name=sheet]:checked').value; }
function later() { clearTimeout(timer); state = null; $('go').disabled = true; timer = setTimeout(update, 250); }

async function prepare(isNew) {
  if (importedRaw) { imported = $('trim').checked ? await trimSvg(importedRaw) : importedRaw; source = null; }
  else { imported = null; source = makeSource(); }
  if (isNew) {
    const two = 2 * PER_INCH[$('unit').value], r = ratio();
    $('w').value = fmt(r >= 1 ? two : two * r);
    $('h').value = fmt(r >= 1 ? two / r : two);
  } else syncSize('w');
  update();
}

async function loadRaster(file) {
  const bmp = await createImageBitmap(file);
  importedRaw = null; imported = null; dropSvg(); vsay('');
  fileName = file.name.replace(/\.[^.]+$/, '');
  wk = makeWork(bmp); fullC = null; maskVer++; mask = null; undo = []; manual = 0;
  $('dropText').textContent = file.name + ' (' + bmp.width + ' × ' + bmp.height + ' px)';
  $('subj').hidden = false;
  $('rmbg').checked = wk.clearRatio < 0.002;
  if ($('rmbg').checked) initMask();
  $('tools').hidden = !$('rmbg').checked;
  $('undo').disabled = true;
  drawEditor();
  await prepare(true);
}
async function loadSvg(file) {
  const text = await file.text(), vb = svgInfo(text);
  if (!vb) { say('Ce SVG est illisible (il doit avoir une taille ou un viewBox).'); return; }
  wk = null; mask = null; dropSvg(); vsay('');
  fileName = file.name.replace(/\.[^.]+$/, '');
  importedRaw = {text, vb, id: nextId()};
  $('dropText').textContent = file.name + ' (SVG)';
  $('subj').hidden = true;
  await prepare(true);
}
async function load(file) {
  if (!file) return;
  say('');
  const name = file.name || '';
  try {
    if (file.type === 'image/svg+xml' || /\.svg$/i.test(name)) await loadSvg(file);
    else if (/^image\/(png|jpeg|webp)$/.test(file.type) || /\.(png|jpe?g|webp)$/i.test(name)) await loadRaster(file);
    else say('Formats acceptés : PNG, JPG, WebP et SVG.');
  } catch { say('Impossible de lire cette image.'); }
}

$('file').addEventListener('change', e => load(e.target.files[0]));
for (const ev of ['dragover', 'dragleave', 'drop']) $('drop').addEventListener(ev, e => {
  e.preventDefault(); $('drop').classList.toggle('over', ev === 'dragover');
  if (ev === 'drop') load(e.dataTransfer.files[0]);
});
$('trim').addEventListener('change', () => prepare(false));
for (const id of ['w', 'h']) $(id).addEventListener('input', () => { syncSize(id); later(); });
for (const id of ['margin', 'gap']) $(id).addEventListener('input', later);
$('lock').addEventListener('change', () => { syncSize('w'); update(); });
let unit = 'in';
$('unit').addEventListener('change', () => {
  const k = PER_INCH[$('unit').value] / PER_INCH[unit]; unit = $('unit').value;
  for (const id of ['w', 'h']) if (num(id) > 0) $(id).value = fmt(num(id) * k);
  update();
});
$('rot').addEventListener('change', update);
document.querySelectorAll('input[name=sheet]').forEach(r => r.addEventListener('change', update));

/* Détourage */
$('rmbg').addEventListener('change', () => {
  if (!wk) return;
  if ($('rmbg').checked && !mask) initMask();
  $('tools').hidden = !$('rmbg').checked;
  maskChanged();
});
$('tol').addEventListener('input', () => {
  $('tolv').textContent = $('tol').value;
  if (!wk || !mask || manual) return;
  clearTimeout(tolTimer); tolTimer = setTimeout(() => { mask = autoMask(wk, tolDist()); maskChanged(); }, 120);
});
$('shrink').addEventListener('input', () => { $('shrinkv').textContent = $('shrink').value; if (wk && mask) { clearTimeout(tolTimer); tolTimer = setTimeout(maskChanged, 120); } });
$('auto').addEventListener('click', () => { if (!wk) return; initMask(); maskChanged(); });
$('undo').addEventListener('click', () => { if (!undo.length) return; mask = undo.pop(); manual = Math.max(0, manual - 1); maskChanged(); });
$('ed').addEventListener('click', e => {
  if (!wk || !mask) return;
  const r = $('ed').getBoundingClientRect();
  const x = Math.min(wk.W - 1, Math.max(0, Math.floor((e.clientX - r.left) / r.width * wk.W)));
  const y = Math.min(wk.H - 1, Math.max(0, Math.floor((e.clientY - r.top) / r.height * wk.H)));
  const i = y * wk.W + x, o = i * 4, d = wk.d;
  if (d[o + 3] < 16) return;
  const keep = document.querySelector('input[name=tool]:checked').value === 'keep';
  undo.push(mask.slice()); if (undo.length > 8) undo.shift();
  flood(wk, mask, [i], [d[o], d[o + 1], d[o + 2]], tolDist(), keep ? 1 : 0, $('contig').checked);
  manual++; maskChanged();
});
$('vec').addEventListener('click', vectorize);
$('usesvg').addEventListener('change', () => prepare(false));

/* Enregistrement */
async function saveFile(blob, filename) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = filename; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
const why = e => 'Échec : ' + (e && e.message || e);
$('dlsvg').addEventListener('click', async () => {
  if (!traced) return;
  try { await saveFile(new Blob([traced.text], {type: 'image/svg+xml'}), (fileName || 'design').slice(0, 60) + '.svg'); vsay('SVG enregistré.'); }
  catch (e) { vsay(why(e)); }
});
$('dlpng').addEventListener('click', async () => {
  if (!wk) return;
  try {
    const c = makeSource(), blob = await new Promise(r => c.toBlob(r, 'image/png'));
    await saveFile(withDpi(new Uint8Array(await blob.arrayBuffer()), DPI), (fileName || 'design').slice(0, 60) + '_detoure.png');
    vsay('PNG enregistré (' + c.width + ' × ' + c.height + ' px).');
  } catch (e) { vsay(why(e)); }
});

const spriteOf = c => { const p = toPlanes(c.getContext('2d').getImageData(0, 0, c.width, c.height).data, c.width, c.height); return p; };
async function buildPNG(s) {
  const c = canvas(PAGE_W, s.L.H), g = c.getContext('2d');
  for (const it of s.L.items) g.drawImage(it.rot ? s.turned : s.upright, it.x, it.y);
  const blob = await new Promise(r => c.toBlob(r, 'image/png'));
  return withDpi(new Uint8Array(await blob.arrayBuffer()), DPI);
}
for (const id of ['outpsd', 'outpng']) $(id).addEventListener('change', goLabel);
$('go').addEventListener('click', async () => {
  if (!state || !wanted().length) return;
  const s = state, base = 'gangsheet_' + (fileName || 'design').slice(0, 60) + '_8.5x' + s.sheet + '_' + s.L.items.length + 'x';
  $('go').disabled = true;
  const done = [];
  try {
    for (const kind of wanted()) {
      say(kind === 'psd' ? 'Création du PSD…' : 'Création du PNG…');
      await new Promise(r => setTimeout(r, 40));
      let blob;
      if (kind === 'psd') {
        const up = spriteOf(s.upright), tu = s.turned ? spriteOf(s.turned) : null;
        blob = buildPSD(PAGE_W, s.L.H, s.L.items.map(it => ({x: it.x, y: it.y, sprite: it.rot ? tu : up})));
      } else blob = await buildPNG(s);
      await saveFile(blob, base + '.' + kind);
      done.push(kind.toUpperCase() + ' (' + (blob.size / 1048576).toFixed(1).replace('.', ',') + ' Mo)');
    }
    say('Prêt : ' + done.join(' et ') + '.');
  } catch (e) { say((done.length ? done.join(' et ') + ' enregistré. ' : '') + why(e)); }
  $('go').disabled = !state;
});
goLabel();
update();
