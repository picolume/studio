import { writeFileSync, readFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { rehearsal, rehearsalArchive, projectArchive } from '../src/core/rehearsal';
import { compileShow } from '../src/core/compile';
import { openingShow, lightCheck } from '../src/core/studio';

const dir = '../build/bin/rehearsal';
mkdirSync(dir, { recursive: true });
for (const show of [openingShow(), lightCheck()]) {
  const bundle = await rehearsal(show, compileShow(show));
  const files: Record<string, Uint8Array> = {};
  if (show.audio) files[show.audio.file] = readFileSync(join('public', show.audio.file.split('/').pop()!));
  const bytes = await rehearsalArchive(bundle, projectArchive(bundle.manifest, files));
  writeFileSync(join(dir, bundle.name), bytes);
  writeFileSync(join(dir, show.name + ' - Run sheet.html'), bundle.sheet);
  console.log(bundle.name, bundle.hash, bytes.length);
}
