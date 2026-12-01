// Draws the Android app's launcher icon and launch screen from FairShare's logo (public/icon.svg) into
// frontend/assets/, ready for `npx capacitor-assets generate --android`. Run: node scripts/make-app-icons.mjs
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const out = join(dirname(fileURLToPath(import.meta.url)), '..', 'assets');
mkdirSync(out, { recursive: true });

const BRAND = '#059669';
// The logo's shapes (public/icon.svg without its green rounded square), centred at (256, 264).
const mark = (scale, cx = 256, cy = 256) => `
  <g transform="translate(${cx} ${cy}) scale(${scale}) translate(-256 -264)">
    <circle cx="200" cy="230" r="96" fill="#ffffff" opacity="0.95"/>
    <circle cx="312" cy="282" r="96" fill="#a7f3d0" opacity="0.9"/>
    <path d="M168 380h176" stroke="#ffffff" stroke-width="28" stroke-linecap="round"/>
  </g>`;
const svg = (size, body) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}">${body}</svg>`;

const images = {
  // Legacy square icon.
  'icon-only': [1024, svg(512, `<rect width="512" height="512" fill="${BRAND}"/>${mark(0.8)}`)],
  // Adaptive icon: the mark must fit Android's safe circle (72 of 108 dp), so it is drawn smaller.
  'icon-foreground': [1024, svg(512, mark(0.62))],
  'icon-background': [1024, svg(512, `<rect width="512" height="512" fill="${BRAND}"/>`)],
  splash: [2732, svg(2732, `<rect width="2732" height="2732" fill="${BRAND}"/>${mark(1.1, 1366, 1366)}`)],
  'splash-dark': [2732, svg(2732, `<rect width="2732" height="2732" fill="${BRAND}"/>${mark(1.1, 1366, 1366)}`)],
};

for (const [name, [size, source]] of Object.entries(images)) {
  writeFileSync(join(out, `${name}.svg`), source);
  await sharp(Buffer.from(source), { density: 300 })
    .resize(size, size)
    .png()
    .toFile(join(out, `${name}.png`));
  console.log(`assets/${name}.png`);
}
