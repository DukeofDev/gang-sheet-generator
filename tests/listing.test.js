import {test} from 'node:test';
import assert from 'node:assert/strict';
import {listing} from '../js/listing.js';
import {nomMockup, nomListing} from '../js/noms-fichiers.js';
import {contenuZip} from '../js/preparation.js';

const base = {
  pack: 'Tarot Sarcastique FR',
  mode: 'sublimation',
  mirror: true,
  feuille: '13 × 19 po',
  pages: 2,
  designs: [
    {nom: 'Le Fou', widthIn: 3, vectoriel: false},
    {nom: 'La Lune', widthIn: 4, vectoriel: true},
    {nom: 'Hécate', widthIn: 3, vectoriel: false}
  ],
  options: {indiv: true, svg: true, png: true, psd: false, pdf: true}
};

test('titre : nom du pack, nombre de designs, usage — 140 caractères au plus', () => {
  const l = listing(base);
  assert.ok(l.titre.length <= 140);
  assert.match(l.titre, /Tarot Sarcastique FR/);
  assert.match(l.titre, /3 designs/);
  assert.match(l.titre, /[Ss]ublimation/);
  const long = listing({...base, pack: 'Un nom de pack vraiment très très long '.repeat(8)});
  assert.ok(long.titre.length <= 140);
});
test('DTF : le titre parle de DTF et ne mentionne pas le miroir', () => {
  const l = listing({...base, mode: 'dtf', mirror: false});
  assert.match(l.titre, /DTF/);
  assert.doesNotMatch(l.description, /miroir/i);
});
test("sublimation en miroir : la description l'explique", () => {
  assert.match(listing(base).description, /miroir/i);
});
test('la description reflète exactement ce que contient le pack', () => {
  const d = listing(base).description;
  assert.match(d, /3 designs/);
  assert.match(d, /PNG transparents/);
  assert.match(d, /300 DPI/);
  assert.match(d, /13 × 19 po/);
  assert.match(d, /2 pages/);
  assert.match(d, /SVG/);
  assert.match(d, /PDF/);
  assert.doesNotMatch(d, /PSD/);
  const sans = listing({
    ...base,
    options: {indiv: false, svg: false, png: true, psd: true, pdf: false}
  }).description;
  assert.doesNotMatch(sans, /SVG/);
  assert.match(sans, /PSD/);
  assert.doesNotMatch(sans, /PNG individuels/);
});
test('la description liste les designs avec leur taille', () => {
  const d = listing(base).description;
  assert.match(d, /Le Fou : 3 po/);
  assert.match(d, /La Lune : 4 po/);
});
test('longue liste de designs : résumée, jamais interminable', () => {
  const designs = Array.from({length: 40}, (_, i) => ({
    nom: 'Design ' + (i + 1),
    widthIn: 3,
    vectoriel: false
  }));
  const d = listing({...base, designs}).description;
  assert.ok(d.split('\n').length < 60);
  assert.match(d, /et 25 autres/);
});
test('tags : 13 au plus, 20 caractères au plus, uniques, en minuscules, sans vide', () => {
  const t = listing(base).tags;
  assert.ok(t.length > 0 && t.length <= 13);
  assert.ok(t.every(x => x.length > 0 && x.length <= 20));
  assert.equal(new Set(t).size, t.length);
  assert.ok(t.every(x => x === x.toLowerCase()));
  assert.ok(t.includes('sublimation'));
  assert.ok(t.includes('tarot'));
  assert.ok(t.includes('png transparent'));
});
test('tags DTF', () => {
  const t = listing({...base, mode: 'dtf', mirror: false}).tags;
  assert.ok(t.includes('dtf'));
  assert.ok(!t.includes('sublimation'));
});
test('texte final : titre, description et tags prêts à copier, sans « undefined »', () => {
  const t = listing(base).texte;
  assert.match(t, /TITRE/);
  assert.match(t, /DESCRIPTION/);
  assert.match(t, /TAGS/);
  assert.doesNotMatch(t, /undefined|NaN/);
});
test('nom de pack vide ou symboles : repli propre', () => {
  const l = listing({...base, pack: '  '});
  assert.match(l.titre, /Pack de designs/);
  assert.ok(listing({...base, pack: '★★★'}).tags.every(x => x.length > 0));
});
test('un seul design : singulier', () => {
  const l = listing({...base, designs: [base.designs[0]], pages: 1});
  assert.match(l.titre, /1 design /);
  assert.match(l.description, /1 page\b/);
});
test('noms des fichiers de mockups et du listing', () => {
  assert.equal(nomMockup('Été 2024!', 'couverture'), 'ete-2024_couverture.jpg');
  assert.equal(nomMockup('Été 2024!', 'tshirt'), 'ete-2024_mockup-tshirt.jpg');
  assert.equal(nomMockup('Été 2024!', 'mug'), 'ete-2024_mockup-mug.jpg');
  assert.equal(nomListing('Été 2024!'), 'ete-2024_listing.txt');
});
test('contenuZip : mockups et listing ajoutés seulement si demandés', () => {
  const o = {indiv: false, svg: false, png: false, psd: false, pdf: false};
  const a = contenuZip({
    pack: 'Pack',
    feuille: '8.5x11',
    pages: 1,
    mirror: false,
    designs: [],
    options: {...o, mock: true}
  });
  assert.deepEqual(
    a.map(f => f.nom),
    ['pack_couverture.jpg', 'pack_mockup-tshirt.jpg', 'pack_mockup-mug.jpg', 'pack_listing.txt']
  );
  assert.deepEqual(
    a.map(f => f.type),
    ['jpg', 'jpg', 'jpg', 'txt']
  );
  assert.equal(
    contenuZip({pack: 'Pack', feuille: '8.5x11', pages: 1, mirror: false, designs: [], options: o}).length,
    0
  );
});
