import test from 'node:test';
import assert from 'node:assert/strict';
import {convertSvgToPdf, pdfMatrix} from '../js/svg-pdf.js';

const svg = (body, attrs = 'viewBox="0 0 100 50"') =>
  '<svg xmlns="http://www.w3.org/2000/svg" ' + attrs + '>' + body + '</svg>';
const ok = (body, attrs) => {
  const r = convertSvgToPdf(svg(body, attrs));
  assert.ok(r.ok, r.reason);
  return r;
};
const nonOk = (body, motif) => {
  const r = convertSvgToPdf(svg(body));
  assert.equal(r.ok, false);
  assert.match(r.reason, motif);
};
const numbers = ops => (ops.match(/-?\d+(\.\d+)?/g) || []).map(Number);

test('rect rouge : couleur, contour fermé, remplissage', () => {
  const r = ok('<rect x="10" y="5" width="20" height="10" fill="#ff0000"/>');
  assert.match(r.ops, /1 0 0 rg/);
  assert.match(r.ops, /10 5 m/);
  assert.match(r.ops, /30 5 l/);
  assert.match(r.ops, /30 15 l/);
  assert.match(r.ops, /h\s*\nf\b|h f\b/);
});
test('couleurs : #rgb, rgb(), nom, none', () => {
  assert.match(ok('<rect width="5" height="5" fill="#0f0"/>').ops, /0 1 0 rg/);
  assert.match(ok('<rect width="5" height="5" fill="rgb(0,0,255)"/>').ops, /0 0 1 rg/);
  assert.match(ok('<rect width="5" height="5" fill="blue"/>').ops, /0 0 1 rg/);
  assert.equal(ok('<rect width="5" height="5" fill="none"/>').ops.trim(), '');
});
test("défaut : rempli en noir ; fill hérité du groupe ; style prime sur l'attribut", () => {
  assert.match(ok('<rect width="5" height="5"/>').ops, /0 0 0 rg/);
  assert.match(ok('<g fill="#0000ff"><rect width="5" height="5"/></g>').ops, /0 0 1 rg/);
  assert.match(
    ok('<rect width="5" height="5" fill="#ff0000" style="fill:#00ff00;stroke:none"/>').ops,
    /0 1 0 rg/
  );
});
test('transform : translate et scale appliqués aux points', () => {
  const r = ok('<g transform="translate(10 20) scale(2)"><rect width="5" height="5"/></g>');
  assert.match(r.ops, /10 20 m/);
  assert.match(r.ops, /20 20 l/);
  assert.match(r.ops, /20 30 l/);
});
test("transform : rotate(90) autour de l'origine", () => {
  const r = ok('<path d="M10 0 L10 5 Z" transform="rotate(90)"/>');
  assert.match(r.ops, /0 10 m/);
  assert.match(r.ops, /-5 10 l/);
});
test('chemin : commandes relatives, H/V, répétition implicite', () => {
  const r = ok('<path d="m10 10 20 0 v10 h-20 z"/>');
  assert.match(r.ops, /10 10 m/);
  assert.match(r.ops, /30 10 l/);
  assert.match(r.ops, /30 20 l/);
  assert.match(r.ops, /10 20 l/);
  assert.match(r.ops, /h/);
});
test('chemin : courbes cubiques, quadratiques converties, lisses', () => {
  const r = ok('<path d="M0 0 C10 0 20 10 30 10 S50 20 60 20 Q70 20 80 10 T100 0"/>');
  assert.equal((r.ops.match(/ c\b/g) || []).length, 4);
});
test('chemin : arcs aux drapeaux collés (a1 1 0 00 1 1) donnent des courbes', () => {
  const r = ok('<path d="M10 10a5 5 0 0 1 10 0a5 5 0 0 1-10 0z"/>'),
    n = numbers(
      r.ops
        .split('\n')
        .filter(l => / [mlc]$/.test(l))
        .join(' ')
    );
  assert.ok(/ c\b/.test(r.ops));
  assert.ok(Math.max(...n) <= 20.01 && Math.min(...n) >= 4.99, 'reste dans le cercle de rayon 5');
});
test('cercle et ellipse : 4 courbes, bornes exactes', () => {
  const r = ok('<circle cx="50" cy="25" r="10" fill="red"/>');
  assert.equal((r.ops.match(/ c\b/g) || []).length, 4);
  const n = numbers(r.ops.replace(/1 0 0 rg/, ''));
  assert.ok(Math.min(...n) >= 15 - 1e-6 && Math.max(...n) <= 60 + 1e-6);
  assert.match(r.ops, /60 25 m/);
  assert.equal((ok('<ellipse cx="50" cy="25" rx="20" ry="5"/>').ops.match(/ c\b/g) || []).length, 4);
});
test('rect arrondi : des courbes aux coins', () =>
  assert.ok((ok('<rect width="20" height="10" rx="3"/>').ops.match(/ c\b/g) || []).length >= 4));
test('polygon ferme, polyline non, line = trait', () => {
  assert.match(ok('<polygon points="0,0 10,0 10,10"/>').ops, /h/);
  assert.ok(!/ h\b/.test(ok('<polyline points="0,0 10,0 10,10" fill="none" stroke="#000"/>').ops));
  assert.match(ok('<line x1="0" y1="0" x2="10" y2="10" stroke="#000" stroke-width="2"/>').ops, /\bS\b/);
});
test("contour : largeur mise à l'échelle, couleur, jointures, pointillés ; remplissage + contour = B", () => {
  const r = ok(
    '<g transform="scale(2)"><rect width="5" height="5" fill="#ff0000" stroke="#0000ff" stroke-width="3" stroke-linecap="round" stroke-linejoin="bevel" stroke-dasharray="4 2"/></g>'
  );
  assert.match(r.ops, /0 0 1 RG/);
  assert.match(r.ops, /6 w/);
  assert.match(r.ops, /1 J/);
  assert.match(r.ops, /2 j/);
  assert.match(r.ops, /\[8 4\] 0 d/);
  assert.match(r.ops, /\bB\b/);
});
test('règle evenodd → f*', () =>
  assert.match(ok('<path d="M0 0H10V10H0Z M2 2H8V8H2Z" fill-rule="evenodd"/>').ops, /f\*/));
test('opacité : demandée dans les états graphiques', () => {
  const r = ok('<rect width="5" height="5" fill="#f00" fill-opacity="0.5" opacity="0.5"/>');
  assert.deepEqual(r.alphas, [[25, 100]]);
  assert.match(r.ops, /\/G25_100 gs/);
});
test('display:none ignoré ; titre, métadonnées et balises inkscape ignorés', () => {
  assert.equal(
    ok(
      '<title>x</title><metadata><rdf:RDF/></metadata><sodipodi:namedview id="a"/><rect width="5" height="5" display="none"/>'
    ).ops.trim(),
    ''
  );
});
test('non géré → repli en image avec la raison : dégradé, texte, image, filtre, <style>, <use>, clip, masque, opacité de groupe', () => {
  nonOk(
    '<defs><linearGradient id="a"/></defs><rect width="5" height="5" fill="url(#a)"/>',
    /dégradé|defs|url/i
  );
  nonOk('<text x="1" y="1">a</text>', /text/);
  nonOk('<image href="a.png"/>', /image/);
  nonOk('<rect width="5" height="5" filter="url(#f)"/>', /filtre|filter/i);
  nonOk('<style>.a{fill:red}</style><rect class="a" width="5" height="5"/>', /style/);
  nonOk('<use href="#a"/>', /use/);
  nonOk('<rect width="5" height="5" clip-path="url(#c)"/>', /clip/i);
  nonOk('<g mask="url(#m)"><rect width="5" height="5"/></g>', /mask|masque/i);
  nonOk(
    '<g opacity="0.5"><rect width="5" height="5"/><rect x="3" width="5" height="5"/></g>',
    /opacité|opacity/i
  );
});
test('couleur inconnue → repli', () => nonOk('<rect width="5" height="5" fill="papayawhip2"/>', /couleur/));
test('matricePdf : coin haut-gauche du dessin → coin haut-gauche posé (y du PDF inversé)', () => {
  const m = pdfMatrix({
    vb: [0, 0, 100, 50],
    w: 200,
    h: 100,
    x: 30,
    y: 40,
    rot: false,
    mirror: false,
    pageH: 1000,
    dpi: 72
  });
  const p = (u, v) => [m[0] * u + m[2] * v + m[4], m[1] * u + m[3] * v + m[5]];
  assert.deepEqual(p(0, 0), [30, 960]);
  assert.deepEqual(p(100, 50), [230, 860]);
});
test('matricePdf : miroir (le bord gauche du design se retrouve à droite)', () => {
  const m = pdfMatrix({
      vb: [0, 0, 100, 50],
      w: 200,
      h: 100,
      x: 0,
      y: 0,
      rot: false,
      mirror: true,
      pageH: 100,
      dpi: 72
    }),
    p = (u, v) => [m[0] * u + m[2] * v + m[4], m[1] * u + m[3] * v + m[5]];
  assert.deepEqual(p(0, 0), [200, 100]);
});
test('matricePdf : rotation 90° horaire comme les sprites (haut-gauche → haut-droite)', () => {
  const m = pdfMatrix({
      vb: [0, 0, 100, 50],
      w: 200,
      h: 100,
      x: 0,
      y: 0,
      rot: true,
      mirror: false,
      pageH: 300,
      dpi: 72
    }),
    p = (u, v) => [m[0] * u + m[2] * v + m[4], m[1] * u + m[3] * v + m[5]];
  assert.deepEqual(p(0, 0), [100, 300]); // coin haut-gauche du design → coin haut-droit de la boîte tournée (100 de large, 200 de haut)
  assert.deepEqual(p(100, 0), [100, 100]); // coin haut-droit → coin bas-droit
});
test('viewBox décalé : (minx, miny) tombe en haut à gauche', () => {
  const m = pdfMatrix({
      vb: [-10, -20, 100, 50],
      w: 100,
      h: 50,
      x: 0,
      y: 0,
      rot: false,
      mirror: false,
      pageH: 50,
      dpi: 72
    }),
    p = (u, v) => [m[0] * u + m[2] * v + m[4], m[1] * u + m[3] * v + m[5]];
  assert.deepEqual(p(-10, -20), [0, 50]);
});

import {buildPdfRows} from '../js/pdf.js';
test("PDF : le vectoriel est ajouté au contenu, avec ses états de transparence, sans toucher à l'image", async () => {
  const row = new Uint8Array(40 * 4).fill(255),
    t = async b => Buffer.from(await b.arrayBuffer()).toString('latin1');
  const withVector = await t(
    await buildPdfRows(40, 40, () => row, {
      vectors: {ops: 'q\n1 0 0 rg\n0 0 m\n9 0 l\nh\nf\nQ', alphas: [[25, 100]]}
    })
  );
  assert.match(withVector, /1 0 0 rg\n0 0 m/);
  assert.match(withVector, /\/ExtGState << \/G25_100 << \/Type \/ExtGState \/ca 0\.25 \/CA 1 >> >>/);
  assert.match(withVector, /\/Im0 Do/);
  const withoutVector = await t(await buildPdfRows(40, 40, () => row));
  assert.ok(!withoutVector.includes('ExtGState') && !withoutVector.includes('1 0 0 rg'));
});

test('filter, mask and clip-path set through style="" are refused like the attributes', () => {
  nonOk('<rect width="5" height="5" style="filter:url(#f)"/>', /filtre/);
  nonOk('<rect width="5" height="5" style="mask:url(#m)"/>', /masque/);
  nonOk('<rect width="5" height="5" style="clip-path:url(#c)"/>', /découpe/);
  assert.ok(ok('<rect width="5" height="5" style="filter:none"/>').ok);
});
test('a number right after a closepath is a refusal, not an endless loop', () => {
  nonOk('<path d="M0 0 L10 0 L10 10 Z 5"/>', /chemin/);
});
test('percentage lengths are refused with a catalog message', () => {
  nonOk('<rect width="50%" height="5"/>', /pourcentage/);
});
