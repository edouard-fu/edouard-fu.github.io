// Generates a thumbnail for every PDF in docs/files/papers/ from its first page,
// with a soft drop shadow, so all research-highlight thumbnails look the same.
//
//   docs/files/papers/JAMA2026Fu.pdf  ->  docs/images/papers/JAMA2026Fu.jpg
//
// Usage: node scripts/generate-thumbnails.mjs [pdfDir] [outDir]

import { pdf } from 'pdf-to-img';
import sharp from 'sharp';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pdfDir = path.resolve(process.argv[2] ?? path.join(root, 'docs/files/papers'));
const outDir = path.resolve(process.argv[3] ?? path.join(root, 'docs/images/papers'));

// Every page is scaled to the same height (PAGE_H), so all papers look equally
// tall; widths differ slightly between journals (A4 vs US Letter etc.), so the
// page is centred horizontally. The canvas is wide enough for pages up to
// MAX_ASPECT (width/height); anything wider is shrunk to fit instead.
const PAGE_H = 1000;
const MAX_ASPECT = 0.8;
const MARGIN = 28;          // white space around page + shadow
const SHADOW_OFFSET = 10;   // shadow falls to the bottom-right
const CANVAS_W = Math.round(PAGE_H * MAX_ASPECT) + 2 * MARGIN + SHADOW_OFFSET;
const CANVAS_H = PAGE_H + 2 * MARGIN + SHADOW_OFFSET;
const SHADOW_BLUR = 9;
const SHADOW_OPACITY = 0.45;
const RENDER_SCALE = 2.5;   // render large, then downscale for crisp text

// Fonts that PDFs reference without embedding them (e.g. Arial) ship with pdfjs.
// Pass the folders explicitly with forward slashes so this also works on Windows.
const pdfjsDir = path
  .dirname(createRequire(import.meta.url).resolve('pdfjs-dist/package.json'))
  .replaceAll('\\', '/');
const docInitParams = {
  standardFontDataUrl: `${pdfjsDir}/standard_fonts/`,
  cMapUrl: `${pdfjsDir}/cmaps/`,
};

const makeThumbnail = async (pdfPath, outPath) => {
  const document = await pdf(pdfPath, { scale: RENDER_SCALE, docInitParams });
  const firstPage = await document.getPage(1);

  const boxW = CANVAS_W - 2 * MARGIN - SHADOW_OFFSET;
  const boxH = CANVAS_H - 2 * MARGIN - SHADOW_OFFSET;
  const page = await sharp(firstPage)
    .flatten({ background: '#ffffff' })
    .resize(boxW, boxH, { fit: 'inside' }) // boxH = PAGE_H; width only limits unusually wide pages
    .toBuffer({ resolveWithObject: true });
  const { width: w, height: h } = page.info;

  const x = MARGIN + Math.round((boxW - w) / 2);
  const y = MARGIN + Math.round((boxH - h) / 2);

  const shadow = Buffer.from(`
    <svg xmlns="http://www.w3.org/2000/svg" width="${CANVAS_W}" height="${CANVAS_H}">
      <filter id="blur"><feGaussianBlur stdDeviation="${SHADOW_BLUR}"/></filter>
      <rect x="${x + SHADOW_OFFSET}" y="${y + SHADOW_OFFSET}" width="${w}" height="${h}"
            fill="#000" fill-opacity="${SHADOW_OPACITY}" filter="url(#blur)"/>
    </svg>`);
  const border = Buffer.from(`
    <svg xmlns="http://www.w3.org/2000/svg" width="${CANVAS_W}" height="${CANVAS_H}">
      <rect x="${x + 0.5}" y="${y + 0.5}" width="${w - 1}" height="${h - 1}"
            fill="none" stroke="#d4d4d4" stroke-width="1"/>
    </svg>`);

  await sharp({
    create: { width: CANVAS_W, height: CANVAS_H, channels: 3, background: '#ffffff' },
  })
    .composite([
      { input: shadow, left: 0, top: 0 },
      { input: page.data, left: x, top: y },
      { input: border, left: 0, top: 0 },
    ])
    .jpeg({ quality: 82, mozjpeg: true })
    .toFile(outPath);
};

const main = async () => {
  fs.mkdirSync(outDir, { recursive: true });
  const pdfs = fs.readdirSync(pdfDir).filter((f) => f.toLowerCase().endsWith('.pdf'));

  let failed = 0;
  for (const file of pdfs) {
    const outPath = path.join(outDir, file.replace(/\.pdf$/i, '.jpg'));
    try {
      await makeThumbnail(path.join(pdfDir, file), outPath);
      console.log(`Thumbnail: ${path.relative(root, outPath)}`);
    } catch (error) {
      failed++;
      console.error(`Failed to create thumbnail for ${file}:`, error);
    }
  }
  if (failed) process.exitCode = 1;
};

main();
