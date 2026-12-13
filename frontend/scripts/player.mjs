import { build } from 'vite';
import { readFile, writeFile } from 'node:fs/promises';

// Inline the renderer, controls and starter score so a downloaded file works
// from file://, including when the field has no internet connection.
const { output } = await build({
  configFile: false,
  build: {
    write: false,
    target: 'es2022',
    rollupOptions: { input: 'src/player/player.ts', output: { format: 'iife', inlineDynamicImports: true } },
  },
});
const script = output[0].code;
if (output.length !== 1 || /<\/script/i.test(script)) throw Error('Unexpected standalone player output');
const score = (await readFile('public/FieldLights.wav'))
  .toString('base64')
  .match(/.{1,120}/g)
  .join('\n');
const template = (await readFile('src/player/player.html', 'utf8')).replaceAll('\r\n', '\n');
await writeFile('dist/player.html', template.replace('/*PLAYER*/', () => script).replace('DEMO_WAV', score));
