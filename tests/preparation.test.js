import {test} from 'node:test';
import assert from 'node:assert/strict';
import {checklist, contenuZip} from '../js/preparation.js';

const ok = {
  designs: 5,
  exemplaires: 20,
  pages: 2,
  aDetourer: 0,
  dpiBas: 0,
  tropGrands: 0,
  mode: 'sublimation',
  mirror: true,
  nomPack: 'ete-2027'
};
const row = (l, id) => l.find(r => r.id === id);

test("tout est prêt : toutes les lignes vertes, dans l'ordre", () => {
  const l = checklist(ok);
  assert.deepEqual(
    l.map(r => r.id),
    ['designs', 'detourage', 'dpi', 'preflight', 'taille', 'miroir', 'nom']
  );
  assert.ok(
    l.every(r => r.ok),
    JSON.stringify(l.filter(r => !r.ok))
  );
  assert.match(row(l, 'designs').texte, /5 designs.*20 exemplaires.*2 pages/);
});
test("chaque problème rend sa ligne rouge et renvoie vers l'écran qui corrige", () => {
  const l = checklist({
    ...ok,
    designs: 0,
    exemplaires: 0,
    pages: 0,
    aDetourer: 2,
    dpiBas: 1,
    tropGrands: 3,
    mirror: false,
    nomPack: '  '
  });
  assert.deepEqual(
    l.filter(r => !r.ok).map(r => [r.id, r.ecran]),
    [
      ['designs', 'designs'],
      ['detourage', 'designs'],
      ['dpi', 'designs'],
      ['taille', 'feuille'],
      ['miroir', 'feuille'],
      ['nom', 'export']
    ]
  );
  assert.match(row(l, 'detourage').texte, /2 images à détourer/);
  assert.match(row(l, 'dpi').texte, /1 design sous 200 DPI/);
  assert.match(row(l, 'taille').texte, /3 designs plus grands/);
});
test('le miroir dépend du mode : requis en sublimation, inutile en DTF', () => {
  assert.equal(row(checklist({...ok, mode: 'sublimation', mirror: false}), 'miroir').ok, false);
  assert.equal(row(checklist({...ok, mode: 'dtf', mirror: false}), 'miroir').ok, true);
  const dtf = row(checklist({...ok, mode: 'dtf', mirror: true}), 'miroir');
  assert.equal(dtf.ok, false);
  assert.match(dtf.texte, /DTF/);
});
test('singulier et pluriel', () => {
  assert.match(
    row(checklist({...ok, designs: 1, exemplaires: 1, pages: 1}), 'designs').texte,
    /1 design · 1 exemplaire · 1 page$/
  );
  assert.match(row(checklist({...ok, aDetourer: 1}), 'detourage').texte, /1 image à détourer/);
});

const base = {
  pack: 'Été 2027',
  feuille: '8.5x11',
  pages: 2,
  mirror: false,
  designs: [
    {nom: 'Loup', widthIn: 3, vectoriel: false},
    {nom: 'Logo', widthIn: 2.5, vectoriel: true}
  ],
  options: {indiv: true, svg: false, png: true, psd: true, pdf: true}
};
test("contenuZip liste exactement les fichiers, avec les noms constants de l'export", () => {
  assert.deepEqual(
    contenuZip(base).map(f => f.nom),
    [
      'ete-2027_01_3po_300dpi.png',
      'ete-2027_02_2.5po_300dpi.png',
      'ete-2027_gangsheet-8.5x11_page1.png',
      'ete-2027_gangsheet-8.5x11_page1.psd',
      'ete-2027_gangsheet-8.5x11_page1.pdf',
      'ete-2027_gangsheet-8.5x11_page2.png',
      'ete-2027_gangsheet-8.5x11_page2.psd',
      'ete-2027_gangsheet-8.5x11_page2.pdf'
    ]
  );
});
test('contenuZip : miroir, options désactivées et SVG gardés', () => {
  const l = contenuZip({
    ...base,
    mirror: true,
    options: {indiv: false, svg: true, png: false, psd: true, pdf: false},
    pages: 1
  });
  assert.deepEqual(
    l.map(f => f.nom),
    ['ete-2027_02_2.5po.svg', 'ete-2027_gangsheet-8.5x11_page1_miroir.psd']
  );
});
test('contenuZip : rien de coché = liste vide', () => {
  assert.deepEqual(
    contenuZip({...base, options: {indiv: false, svg: false, png: false, psd: false, pdf: false}}),
    []
  );
});

test("préflight : ligne rouge qui renvoie à l'écran Pack quand des designs sont à vérifier", () => {
  const l = checklist({...ok, preflight: 2}),
    r = row(l, 'preflight');
  assert.equal(r.ok, false);
  assert.equal(r.ecran, 'pack');
  assert.match(r.texte, /2 designs à vérifier/);
  assert.equal(
    row(checklist({...ok, preflight: 1}), 'preflight').texte.startsWith('1 design à vérifier'),
    true
  );
  assert.equal(row(checklist({...ok}), 'preflight').ok, true, 'pas de valeur : ne bloque pas');
});
