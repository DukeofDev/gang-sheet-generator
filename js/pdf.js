// PDF d'impression : une page à la taille exacte de la feuille, image RVB + transparence, en flux.
import {deflater} from './deflate.js';

const enc = new TextEncoder();
const pts = (px, dpi) => String(+((px * 72) / dpi).toFixed(2));

/**
 * @param getRow y -> RGBA de `width` pixels
 * @param cutPaths polygones (listes de [x, y] en pixels de la page) tracés en couleur d'accompagnement « CutContour » (lignes de découpe)
 * @param vecteurs {ops, alphas} : dessin vectoriel (déjà placé en points PDF) posé par-dessus l'image, avec les couples [remplissage %, contour %] d'opacité utilisés
 * @returns {Promise<Blob>} application/pdf ; la page mesure width/dpi × height/dpi pouces
 */
export async function buildPdfRows(
  width,
  height,
  getRow,
  {dpi = 300, yieldNow = async () => false, cutPaths = [], vectors = null} = {}
) {
  const rgb = deflater(),
    alpha = deflater(),
    BATCH = 32;
  let c = new Uint8Array(Math.min(BATCH, height) * width * 3),
    a = new Uint8Array(Math.min(BATCH, height) * width),
    n = 0;
  for (let y = 0; y < height; y++) {
    const row = getRow(y);
    for (let x = 0, o = n * width * 3, p = n * width; x < width; x++) {
      c[o++] = row[x * 4];
      c[o++] = row[x * 4 + 1];
      c[o++] = row[x * 4 + 2];
      a[p++] = row[x * 4 + 3];
    }
    if (++n === BATCH || y === height - 1) {
      await Promise.all([rgb.write(c.subarray(0, n * width * 3)), alpha.write(a.subarray(0, n * width))]);
      await yieldNow();
      n = 0;
      const left = Math.min(BATCH, height - y - 1);
      c = new Uint8Array(left * width * 3);
      a = new Uint8Array(left * width);
    }
  }
  const [cParts, aParts] = await Promise.all([rgb.finish(), alpha.finish()]);
  const size = parts => parts.reduce((t, p) => t + p.length, 0);
  const W = pts(width, dpi),
    H = pts(height, dpi);
  let content = 'q ' + W + ' 0 0 ' + H + ' 0 0 cm /Im0 Do Q';
  if (vectors && vectors.ops) content += '\n' + vectors.ops;
  const gs =
    vectors && vectors.alphas.length
      ? ' /ExtGState << ' +
        vectors.alphas
          .map(
            ([f, s]) => '/G' + f + '_' + s + ' << /Type /ExtGState /ca ' + f / 100 + ' /CA ' + s / 100 + ' >>'
          )
          .join(' ') +
        ' >>'
      : '';
  const cuts = cutPaths.filter(p => p.length >= 3);
  if (cuts.length) {
    // lignes de découpe : 0,5 pt, couleur d'accompagnement CutContour (magenta) attendue par les logiciels de découpe
    const Y = y => String(+((height * 72) / dpi - (y * 72) / dpi).toFixed(2));
    content +=
      '\nq /CS0 CS 1 SCN 0.5 w 1 j 1 J\n' +
      cuts
        .map(p => p.map(([x, y], i) => pts(x, dpi) + ' ' + Y(y) + (i ? ' l' : ' m')).join(' ') + ' h S')
        .join('\n') +
      '\nQ';
  }
  const img = (num, cs, extra, parts) => [
    enc.encode(
      num +
        ' 0 obj\n<< /Type /XObject /Subtype /Image /Width ' +
        width +
        ' /Height ' +
        height +
        ' /ColorSpace /' +
        cs +
        ' /BitsPerComponent 8 /Filter /FlateDecode' +
        extra +
        ' /Length ' +
        size(parts) +
        ' >>\nstream\n'
    ),
    ...parts,
    enc.encode('\nendstream\nendobj\n')
  ];
  const objs = [
    [enc.encode('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n')],
    [enc.encode('2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n')],
    [
      enc.encode(
        '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' +
          W +
          ' ' +
          H +
          '] /Contents 4 0 R /Resources << /XObject << /Im0 5 0 R >>' +
          (cuts.length ? ' /ColorSpace << /CS0 7 0 R >>' : '') +
          gs +
          ' >> >>\nendobj\n'
      )
    ],
    [
      enc.encode(
        '4 0 obj\n<< /Length ' + content.length + ' >>\nstream\n' + content + '\nendstream\nendobj\n'
      )
    ],
    img(5, 'DeviceRGB', ' /SMask 6 0 R', cParts),
    img(6, 'DeviceGray', '', aParts)
  ];
  if (cuts.length)
    objs.push([
      enc.encode(
        '7 0 obj\n[/Separation /CutContour /DeviceCMYK << /FunctionType 2 /Domain [0 1] /C0 [0 0 0 0] /C1 [0 1 0 0] /N 1 >>]\nendobj\n'
      )
    ]);
  const head = new Uint8Array([
    0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34, 0x0a, 0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a
  ]); // %PDF-1.4 + octets > 127
  const out = [head],
    offsets = [];
  let at = head.length;
  for (const o of objs) {
    offsets.push(at);
    at += size(o);
    out.push(...o);
  }
  let xref = 'xref\n0 ' + (objs.length + 1) + '\n0000000000 65535 f \n';
  for (const o of offsets) xref += String(o).padStart(10, '0') + ' 00000 n \n';
  xref += 'trailer\n<< /Size ' + (objs.length + 1) + ' /Root 1 0 R >>\nstartxref\n' + at + '\n%%EOF\n';
  out.push(enc.encode(xref));
  return new Blob(out, {type: 'application/pdf'});
}
