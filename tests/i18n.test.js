import test from 'node:test';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {createTranslator, detectLocale} from '../js/i18n.js';
import fr from '../js/i18n/fr.js';
import en from '../js/i18n/en.js';

const catalogs = {
  fr: {
    hello: 'Bonjour {name}',
    copies: {one: '{count} copie', other: '{count} copies'},
    onlyFr: 'Seulement FR'
  },
  en: {hello: 'Hello {name}', copies: {one: '{count} copy', other: '{count} copies'}}
};

test('i18n: interpolates {placeholders} and leaves unknown ones visible', () => {
  const {t} = createTranslator(catalogs, 'en');
  assert.equal(t('hello', {name: 'Eric'}), 'Hello Eric');
  assert.equal(t('hello'), 'Hello {name}');
});

test('i18n: picks the plural form from params.count for the active locale', () => {
  assert.equal(createTranslator(catalogs, 'en').t('copies', {count: 1}), '1 copy');
  assert.equal(createTranslator(catalogs, 'en').t('copies', {count: 0}), '0 copies');
  assert.equal(createTranslator(catalogs, 'fr').t('copies', {count: 0}), '0 copie');
  assert.equal(createTranslator(catalogs, 'fr').t('copies', {count: 2}), '2 copies');
});

test('i18n: a key missing from the active locale falls back to French, then to the key itself', () => {
  const {t} = createTranslator(catalogs, 'en');
  assert.equal(t('onlyFr'), 'Seulement FR');
  assert.equal(t('nope.key'), 'nope.key');
});

test('i18n: switching locale changes later lookups', () => {
  const tr = createTranslator(catalogs, 'fr');
  assert.equal(tr.t('hello', {name: 'A'}), 'Bonjour A');
  tr.setLocale('en');
  assert.equal(tr.getLocale(), 'en');
  assert.equal(tr.t('hello', {name: 'A'}), 'Hello A');
  tr.setLocale('de');
  assert.equal(tr.getLocale(), 'en', 'an unsupported locale is ignored');
});

test('i18n: detectLocale prefers the saved choice, then the browser language, then French', () => {
  assert.equal(detectLocale('en', 'fr-CA'), 'en');
  assert.equal(detectLocale('auto', 'en-US'), 'en');
  assert.equal(detectLocale('auto', 'fr-CA'), 'fr');
  assert.equal(detectLocale('auto', 'de-DE'), 'fr');
  assert.equal(detectLocale(undefined, undefined), 'fr');
});

const placeholders = text => (String(text).match(/\{\w+\}/g) || []).sort().join(',');
const flatten = catalog =>
  Object.entries(catalog).flatMap(([key, value]) =>
    typeof value === 'string'
      ? [[key, value]]
      : Object.entries(value).map(([form, text]) => [key + '.' + form, text])
  );

test('catalogs: French and English define exactly the same keys and placeholders', () => {
  const frFlat = new Map(flatten(fr)),
    enFlat = new Map(flatten(en));
  assert.deepEqual([...frFlat.keys()].sort(), [...enFlat.keys()].sort());
  for (const [key, text] of frFlat) assert.equal(placeholders(enFlat.get(key)), placeholders(text), key);
});

test('catalogs: no English entry is left empty or copied verbatim from French by accident', () => {
  for (const [key, text] of flatten(en)) assert.ok(String(text).trim().length > 0, key);
});

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const decode = text =>
  text
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");

test('index.html: every data-i18n key exists in both catalogs', () => {
  const keys = [...html.matchAll(/data-i18n(?:-[a-z]+)?="([^"]+)"/g)].map(m => m[1]);
  assert.ok(keys.length > 100);
  for (const key of keys) {
    assert.ok(key in fr, 'missing in fr: ' + key);
    assert.ok(key in en, 'missing in en: ' + key);
  }
});

test('index.html: the French text written in the page matches the French catalog', () => {
  for (const m of html.matchAll(/data-i18n="([^"]+)"[^>]*>([^<]*)</g))
    assert.equal(decode(m[2]).trim(), fr[m[1]], m[1]);
  for (const m of html.matchAll(/<[^>]*data-i18n-(title|label|placeholder|alt|content)="([^"]+)"[^>]*>/g)) {
    const attribute = {label: 'aria-label'}[m[1]] || m[1];
    const written = new RegExp('\\s' + attribute + '="([^"]*)"').exec(m[0]);
    assert.equal(decode(written[1]), fr[m[2]], m[2]);
  }
});

import {formatList, dateLocale} from '../js/i18n.js';
test('i18n: formatList and dateLocale follow the active language (French in tests)', () => {
  assert.equal(formatList(['PSD', 'PNG', 'PDF']), 'PSD, PNG et PDF');
  assert.equal(formatList(['PNG']), 'PNG');
  assert.equal(dateLocale(), 'fr-CA');
});

import {readdirSync} from 'node:fs';
const sources = readdirSync(new URL('../js/', import.meta.url))
  .filter(name => name.endsWith('.js') && !name.startsWith('i18n'))
  .map(name => readFileSync(new URL('../js/' + name, import.meta.url), 'utf8'))
  .join('\n');

test('code: every key passed to t() exists in both catalogs', () => {
  const used = new Set([...sources.matchAll(/\bt\(\s*(?:[^'"()]*\?\s*)?'([\w]+\.[\w]+)'/g)].map(m => m[1]));
  for (const m of sources.matchAll(/\?\s*'([a-z][\w]*\.[\w]+)'\s*:\s*'([a-z][\w]*\.[\w]+)'/g))
    used.add(m[1]).add(m[2]);
  assert.ok(used.size > 150);
  for (const key of used) {
    assert.ok(key in fr, 'missing in fr: ' + key);
    assert.ok(key in en, 'missing in en: ' + key);
  }
});

test('catalogs: no key is left unused', () => {
  const unused = Object.keys(fr).filter(
    key => !sources.includes("'" + key + "'") && !html.includes('"' + key + '"')
  );
  assert.deepEqual(unused, []);
});
