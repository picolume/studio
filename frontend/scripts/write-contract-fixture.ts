/**
 * Writes internal/showbin/testdata/sample_wire.json: the sample show compiled by
 * the TypeScript compiler. The Go test in internal/showbin reads it, writes
 * show.bin, and checks the result against the sizes TypeScript predicted.
 *
 * Run after changing the compiler or the wire format:
 *   npm run fixture
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { compileShow } from '../src/core/compile';
import { afterglow, openingShow, lightCheck, staffShow, designerShow } from '../src/core/studio';
import { productionShow } from '../src/core/production.fixture';
import { showBinary } from '../src/core/binary';
import { createHash } from 'node:crypto';

const here = dirname(fileURLToPath(import.meta.url));
for (const [key, make] of Object.entries({
  sample: afterglow,
  field: openingShow,
  check: lightCheck,
  staff: staffShow,
  designer: designerShow,
  looks: () => productionShow({ playable: false }),
})) {
  const out = resolve(here, '../../internal/showbin/testdata/' + key + '_wire.json');
  const r = compileShow(make());
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(
    out,
    JSON.stringify(
      {
        browserSHA256: createHash('sha256').update(showBinary(r.wire)).digest('hex'),
        expectedEventCount: r.eventCount,
        expectedByteSize: r.byteSize,
        show: r.wire,
      },
      null,
      1,
    ) + '\n',
  );
  console.log(`Wrote ${r.eventCount} events (${r.byteSize} bytes) to ${out}`);
}
