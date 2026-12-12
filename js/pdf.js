// Print PDF: one page at the exact sheet size, RGB image + transparency, streamed.
import {deflater} from './deflate.js';

const enc = new TextEncoder();
const pts = (px, dpi) => String(+((px * 72) / dpi).toFixed(2));

const sizeOf = parts => parts.reduce((total, part) => total + part.length, 0);

/** Compresses the page into two deflate streams (RGB colour, alpha soft mask), one batch of rows at a time. */
async function compressRows(width, height, getRow, yieldNow) {
  const rgb = deflater(),
    alpha = deflater(),
    BATCH = 32;
  let colors = new Uint8Array(Math.min(BATCH, height) * width * 3),
    alphas = new Uint8Array(Math.min(BATCH, height) * width),
    n = 0;
  for (let y = 0; y < height; y++) {
    const row = getRow(y);
    for (let x = 0, o = n * width * 3, p = n * width; x < width; x++) {
      colors[o++] = row[x * 4];
      colors[o++] = row[x * 4 + 1];
      colors[o++] = row[x * 4 + 2];
      alphas[p++] = row[x * 4 + 3];
    }
    if (++n < BATCH && y < height - 1) continue;
    await Promise.all([
      rgb.write(colors.subarray(0, n * width * 3)),
      alpha.write(alphas.subarray(0, n * width))
    ]);
    await yieldNow();
    n = 0;
    const left = Math.min(BATCH, height - y - 1);
    colors = new Uint8Array(left * width * 3);
    alphas = new Uint8Array(left * width);
  }
  const [colorParts, alphaParts] = await Promise.all([rgb.finish(), alpha.finish()]);
  return {colorParts, alphaParts};
}

/** PDF /ExtGState resources for the fill / stroke opacity pairs [fill %, stroke %] used by the vector drawing. */
function opacityResources(vectors) {
  if (!vectors || !vectors.alphas.length) return '';
  const states = vectors.alphas.map(
    ([f, s]) => '/G' + f + '_' + s + ' << /Type /ExtGState /ca ' + f / 100 + ' /CA ' + s / 100 + ' >>'
  );
  return ' /ExtGState << ' + states.join(' ') + ' >>';
}

/** Page content stream: the image, the optional vector drawing, then the cut lines (0.5 pt, CutContour spot colour). */
function contentStream({widthPt, heightPt, height, dpi, vectors, cuts}) {
  let content = 'q ' + widthPt + ' 0 0 ' + heightPt + ' 0 0 cm /Im0 Do Q';
  if (vectors && vectors.ops) content += '\n' + vectors.ops;
  if (!cuts.length) return content;
  const flipY = y => String(+((height * 72) / dpi - (y * 72) / dpi).toFixed(2)),
    paths = cuts.map(
      p => p.map(([x, y], i) => pts(x, dpi) + ' ' + flipY(y) + (i ? ' l' : ' m')).join(' ') + ' h S'
    );
  return content + '\nq /CS0 CS 1 SCN 0.5 w 1 j 1 J\n' + paths.join('\n') + '\nQ';
}

/** One image XObject (the RGB picture or its alpha soft mask) as a list of byte parts. */
function imageObject({number, width, height, colorSpace, extra, parts}) {
  const header =
    number +
    ' 0 obj\n<< /Type /XObject /Subtype /Image /Width ' +
    width +
    ' /Height ' +
    height +
    ' /ColorSpace /' +
    colorSpace +
    ' /BitsPerComponent 8 /Filter /FlateDecode' +
    extra +
    ' /Length ' +
    sizeOf(parts) +
    ' >>\nstream\n';
  return [enc.encode(header), ...parts, enc.encode('\nendstream\nendobj\n')];
}

/** Writes the objects with the cross-reference table and trailer. */
function assemblePdf(objects) {
  const head = new Uint8Array([
    0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34, 0x0a, 0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a
  ]); // %PDF-1.4 + bytes > 127
  const out = [head],
    offsets = [];
  let at = head.length;
  for (const object of objects) {
    offsets.push(at);
    at += sizeOf(object);
    out.push(...object);
  }
  let xref = 'xref\n0 ' + (objects.length + 1) + '\n0000000000 65535 f \n';
  for (const offset of offsets) xref += String(offset).padStart(10, '0') + ' 00000 n \n';
  xref += 'trailer\n<< /Size ' + (objects.length + 1) + ' /Root 1 0 R >>\nstartxref\n' + at + '\n%%EOF\n';
  out.push(enc.encode(xref));
  return new Blob(out, {type: 'application/pdf'});
}

/**
 * @param getRow y -> RGBA of `width` pixels
 * @param cutPaths polygons (lists of [x, y] in page pixels) stroked in the "CutContour" spot colour (cut lines)
 * @param vectors {ops, alphas}: vector drawing (already placed in PDF points) laid over the image, with the
 *   [fill %, stroke %] opacity pairs it uses
 * @returns {Promise<Blob>} application/pdf; the page is width/dpi x height/dpi inches
 */
export async function buildPdfRows(
  width,
  height,
  getRow,
  {dpi = 300, yieldNow = async () => false, cutPaths = [], vectors = null} = {}
) {
  const {colorParts, alphaParts} = await compressRows(width, height, getRow, yieldNow),
    widthPt = pts(width, dpi),
    heightPt = pts(height, dpi),
    cuts = cutPaths.filter(p => p.length >= 3),
    content = contentStream({widthPt, heightPt, height, dpi, vectors, cuts}),
    resources =
      '/XObject << /Im0 5 0 R >>' +
      (cuts.length ? ' /ColorSpace << /CS0 7 0 R >>' : '') +
      opacityResources(vectors),
    objects = [
      [enc.encode('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n')],
      [enc.encode('2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n')],
      [
        enc.encode(
          '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' +
            widthPt +
            ' ' +
            heightPt +
            '] /Contents 4 0 R /Resources << ' +
            resources +
            ' >> >>\nendobj\n'
        )
      ],
      [
        enc.encode(
          '4 0 obj\n<< /Length ' + content.length + ' >>\nstream\n' + content + '\nendstream\nendobj\n'
        )
      ],
      imageObject({
        number: 5,
        width,
        height,
        colorSpace: 'DeviceRGB',
        extra: ' /SMask 6 0 R',
        parts: colorParts
      }),
      imageObject({number: 6, width, height, colorSpace: 'DeviceGray', extra: '', parts: alphaParts})
    ];
  if (cuts.length)
    objects.push([
      enc.encode(
        '7 0 obj\n[/Separation /CutContour /DeviceCMYK << /FunctionType 2 /Domain [0 1] /C0 [0 0 0 0] /C1 [0 1 0 0] /N 1 >>]\nendobj\n'
      )
    ]);
  return assemblePdf(objects);
}
