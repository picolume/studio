// Read-only comparison against an editable archive and its original Studio export.
import { readFileSync } from 'node:fs';
import { basename } from 'node:path';
import { readShowFile } from '../src/core/openFile';
import { compileShow } from '../src/core/compile';
import { serializeShow } from '../src/core/schema';
import { lightingDifferences } from '../src/core/binary';
import { projectArchive } from '../src/core/rehearsal';

const [project, binary] = process.argv.slice(-2);
if (!/\.lum$/i.test(project) || !/\.bin$/i.test(binary))
  throw Error('Pass the original .lum path followed by its show.bin path.');
const original = await readShowFile(new File([readFileSync(project)], basename(project)));
if (original.kind !== 'legacy') throw Error('Expected a project from the original Studio.');
const files: Record<string, Uint8Array> = {};
for (const [key, blob] of original.files) files[key] = new Uint8Array(await blob.arrayBuffer());
const converted = projectArchive(serializeShow(original.show), files);
const reopened = await readShowFile(new File([new Uint8Array(converted)], 'converted.lum'));
for (const [key, data] of Object.entries(files)) {
  const entry = reopened.files.get(key);
  if (!entry || !Buffer.from(await entry.arrayBuffer()).equals(data))
    throw Error('Audio changed during conversion.');
}
const result = compileShow(reopened.show);
const changes = lightingDifferences(result.wire, readFileSync(binary));
console.log(
  basename(project),
  reopened.show.performers.length,
  'performers,',
  result.eventCount,
  'events,',
  reopened.show.audio?.segments?.length ?? 0,
  'music clips,',
  reopened.show.drill.length,
  'formations',
);
if (changes.length) throw Error('Different ' + changes.join(', '));
if (result.diagnostics.some((d) => d.severity === 'error')) throw Error('Review the show checks in Studio.');
console.log('Receiver output matches the original byte for byte. Audio entries preserved.');
