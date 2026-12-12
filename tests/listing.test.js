import {test} from 'node:test';
import assert from 'node:assert/strict';
import {listing} from '../js/listing.js';
import {mockupFileName, listingFileName} from '../js/file-names.js';
import {zipContents} from '../js/preparation.js';

const base = {
  pack: 'Tarot Sarcastique FR',
  mode: 'sublimation',
  mirror: true,
  sheet: '13 × 19 po',
  pages: 2,
  designs: [
    {name: 'Le Fou', widthIn: 3, vector: false},
    {name: 'La Lune', widthIn: 4, vector: true},
    {name: 'Hécate', widthIn: 3, vector: false}
  ],
  options: {indiv: true, svg: true, png: true, psd: false, pdf: true}
};

test('title: pack name, number of designs, usage — 140 characters at most', () => {
  const l = listing(base);
  assert.ok(l.title.length <= 140);
  assert.match(l.title, /Tarot Sarcastique FR/);
  assert.match(l.title, /3 designs/);
  assert.match(l.title, /[Ss]ublimation/);
  const long = listing({...base, pack: 'Un nom de pack vraiment très très long '.repeat(8)});
  assert.ok(long.title.length <= 140);
});
test('DTF: the title talks about DTF and does not mention the mirror', () => {
  const l = listing({...base, mode: 'dtf', mirror: false});
  assert.match(l.title, /DTF/);
  assert.doesNotMatch(l.description, /miroir/i);
});
test('sublimation mirrored: the description explains it', () => {
  assert.match(listing(base).description, /miroir/i);
});
test('the description reflects exactly what the pack contains', () => {
  const d = listing(base).description;
  assert.match(d, /3 designs/);
  assert.match(d, /PNG transparents/);
  assert.match(d, /300 DPI/);
  assert.match(d, /13 × 19 po/);
  assert.match(d, /2 pages/);
  assert.match(d, /SVG/);
  assert.match(d, /PDF/);
  assert.doesNotMatch(d, /PSD/);
  const withoutSvg = listing({
    ...base,
    options: {indiv: false, svg: false, png: true, psd: true, pdf: false}
  }).description;
  assert.doesNotMatch(withoutSvg, /SVG/);
  assert.match(withoutSvg, /PSD/);
  assert.doesNotMatch(withoutSvg, /PNG individuels/);
});
test('the description lists the designs with their size', () => {
  const d = listing(base).description;
  assert.match(d, /Le Fou : 3 po/);
  assert.match(d, /La Lune : 4 po/);
});
test('long list of designs: summarised, never endless', () => {
  const designs = Array.from({length: 40}, (_, i) => ({
    name: 'Design ' + (i + 1),
    widthIn: 3,
    vector: false
  }));
  const d = listing({...base, designs}).description;
  assert.ok(d.split('\n').length < 60);
  assert.match(d, /et 25 autres/);
});
test('tags: 13 at most, 20 characters at most, unique, lowercase, none empty', () => {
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
test('final text: title, description and tags ready to copy, without "undefined"', () => {
  const t = listing(base).text;
  assert.match(t, /TITRE/);
  assert.match(t, /DESCRIPTION/);
  assert.match(t, /TAGS/);
  assert.doesNotMatch(t, /undefined|NaN/);
});
test('empty pack name or symbols: clean fallback', () => {
  const l = listing({...base, pack: '  '});
  assert.match(l.title, /Pack de designs/);
  assert.ok(listing({...base, pack: '★★★'}).tags.every(x => x.length > 0));
});
test('a single design: singular', () => {
  const l = listing({...base, designs: [base.designs[0]], pages: 1});
  assert.match(l.title, /1 design /);
  assert.match(l.description, /1 page\b/);
});
test('file names of the mockups and the listing', () => {
  assert.equal(mockupFileName('Été 2024!', 'couverture'), 'ete-2024_couverture.jpg');
  assert.equal(mockupFileName('Été 2024!', 'tshirt'), 'ete-2024_mockup-tshirt.jpg');
  assert.equal(mockupFileName('Été 2024!', 'mug'), 'ete-2024_mockup-mug.jpg');
  assert.equal(listingFileName('Été 2024!'), 'ete-2024_listing.txt');
});
test('zipContents: mockups and listing added only when requested', () => {
  const o = {indiv: false, svg: false, png: false, psd: false, pdf: false};
  const a = zipContents({
    pack: 'Pack',
    sheet: '8.5x11',
    pages: 1,
    mirror: false,
    designs: [],
    options: {...o, mock: true}
  });
  assert.deepEqual(
    a.map(f => f.name),
    ['pack_couverture.jpg', 'pack_mockup-tshirt.jpg', 'pack_mockup-mug.jpg', 'pack_listing.txt']
  );
  assert.deepEqual(
    a.map(f => f.type),
    ['jpg', 'jpg', 'jpg', 'txt']
  );
  assert.equal(
    zipContents({pack: 'Pack', sheet: '8.5x11', pages: 1, mirror: false, designs: [], options: o}).length,
    0
  );
});
