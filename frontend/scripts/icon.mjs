import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { Resvg } from '@resvg/resvg-js';
const src = readFileSync(new URL('../public/studio.svg', import.meta.url), 'utf8');
const svg = src
  .replace('0 0 40 40', '-4 -4 48 48')
  .replace('<defs>', '<rect x="-4" y="-4" width="48" height="48" rx="10" fill="#16141f"/><defs>');
const dir = new URL('../../build/', import.meta.url);
mkdirSync(new URL('windows/', dir), { recursive: true });
const png = (size) => new Resvg(svg, { fitTo: { mode: 'width', value: size } }).render().asPng();
writeFileSync(new URL('appicon.png', dir), png(1024));

// Wails reuses an existing Windows icon, so regenerate its PNG entries with the app artwork.
const sizes = [16, 24, 32, 48, 64, 128, 256];
const images = sizes.map(png);
const header = Buffer.alloc(6 + sizes.length * 16);
header.writeUInt16LE(1, 2);
header.writeUInt16LE(sizes.length, 4);
let offset = header.length;
images.forEach((image, i) => {
  const entry = 6 + 16 * i;
  header[entry] = header[entry + 1] = sizes[i] % 256;
  header.writeUInt16LE(1, entry + 4);
  header.writeUInt16LE(32, entry + 6);
  header.writeUInt32LE(image.length, entry + 8);
  header.writeUInt32LE(offset, entry + 12);
  offset += image.length;
});
writeFileSync(new URL('windows/icon.ico', dir), Buffer.concat([header, ...images]));
