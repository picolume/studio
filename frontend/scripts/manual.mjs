import { readFile, rm, writeFile } from 'node:fs/promises';

// The guide also ships beside the app as a single file, so put its pictures inside it.
// The originals stay in public/manual. `npm run manual:shots` takes them again.
const page = await readFile('public/manual.html', 'utf8');

/** Width and height of a lossy WebP picture. Knowing them keeps links from landing in the wrong place. */
function size(file, bytes) {
  const extended = bytes.toString('latin1', 12, 16) === 'VP8X';
  if (!extended && bytes.toString('latin1', 12, 16) !== 'VP8 ') throw Error('Unexpected picture format: ' + file);
  return extended
    ? [bytes.readUIntLE(24, 3) + 1, bytes.readUIntLE(27, 3) + 1]
    : [bytes.readUInt16LE(26) & 0x3fff, bytes.readUInt16LE(28) & 0x3fff];
}

const files = [...new Set(page.match(/(?<=src=")manual\/[^"]+/g))];
let out = page;
for (const file of files) {
  const bytes = await readFile('public/' + file);
  const [width, height] = size(file, bytes);
  out = out.replaceAll(
    `src="${file}"`,
    () => `width="${width}" height="${height}" src="data:image/webp;base64,${bytes.toString('base64')}"`,
  );
}
if (/src="manual\//.test(out)) throw Error('A picture is missing from the guide');
// The same typeface as Studio and the website. Without it the guide falls back to Segoe UI.
const font = await readFile('node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2');
out = out.replace(
  '<style>',
  () =>
    `<style>\n@font-face{font-family:"Inter Variable";font-weight:100 900;src:url(data:font/woff2;base64,${font.toString('base64')}) format("woff2")}`,
);
await writeFile('dist/manual.html', out);
await rm('dist/manual', { recursive: true, force: true });
console.log(`dist/manual.html  ${files.length} pictures  ${(out.length / 1024 / 1024).toFixed(1)} MB`);
