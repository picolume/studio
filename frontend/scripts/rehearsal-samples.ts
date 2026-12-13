import { writeFileSync, readFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { rehearsal, rehearsalArchive, projectArchive } from '../src/core/rehearsal';
import { compileShow } from '../src/core/compile';
import { openingShow, lightCheck, staffShow, designerShow } from '../src/core/studio';

const dir = '../build/bin/rehearsal';
mkdirSync(dir, { recursive: true });
for (const show of process.argv.includes('--designer')
  ? [designerShow()]
  : process.argv.includes('--staff')
    ? [staffShow()]
    : [openingShow(), lightCheck()]) {
  const bundle = await rehearsal(show, compileShow(show));
  const files: Record<string, Uint8Array> = {};
  if (show.audio) files[show.audio.file] = readFileSync(join('public', show.audio.file.split('/').pop()!));
  const project = projectArchive(bundle.manifest, files);
  if (process.argv.includes('--staff') || process.argv.includes('--designer'))
    writeFileSync(join(dir, show.name + '.lum'), project);
  const bytes = await rehearsalArchive(bundle, project);
  writeFileSync(join(dir, bundle.name), bytes);
  writeFileSync(join(dir, show.name + ' - Run sheet.html'), bundle.sheet);
  console.log(bundle.name, bundle.hash, bytes.length);
}
