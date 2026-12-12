import test from 'node:test';
import assert from 'node:assert/strict';
import {readdirSync, readFileSync} from 'node:fs';

const dir = new URL('../js/', import.meta.url);
const files = readdirSync(dir).filter(f => f.endsWith('.js'));
const source = Object.fromEntries(files.map(f => [f, readFileSync(new URL(f, dir), 'utf8')]));

/**
 * True when `name` is exported by the module source (declaration, export list, or later item of an export const list).
 */
function exports(text, name) {
  const declared = new RegExp('export\\s+(?:async\\s+)?(?:function\\*?|class|const|let)\\s+' + name + '\\b');
  const listed = new RegExp('export\\s*\\{[^}]*\\b' + name + '\\b');
  const inConstList = new RegExp('\\b' + name + '\\s*=').test(text) && /export\s+(?:const|let)\s/.test(text);
  return declared.test(text) || listed.test(text) || inConstList;
}

test('every named import of a local module is exported by that module', () => {
  const problems = [];
  for (const [file, text] of Object.entries(source)) {
    for (const m of text.matchAll(/import\s*\{([^}]*)\}\s*from\s*'\.\/([\w.-]+\.js)'/g)) {
      const target = source[m[2]];
      assert.ok(target, file + ' imports a missing module ' + m[2]);
      for (const part of m[1].split(',')) {
        const name = part.trim().split(/\s+as\s+/)[0];
        if (name && !exports(target, name)) problems.push(file + ': ' + name + ' is not exported by ' + m[2]);
      }
    }
  }
  assert.deepEqual(problems, []);
});
