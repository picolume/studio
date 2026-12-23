import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { availableParallelism, tmpdir } from 'node:os';
import { join } from 'node:path';
import { showBinary } from '../../src/core/binary';
import { compileShow, exportReadiness, HEADER_BYTES } from '../../src/core/compile';
import { checksum } from '../../src/core/layered';
import type { Show } from '../../src/core/model';
import { productionShow } from '../../src/core/production.fixture';
import { parseShow, serializeShow } from '../../src/core/schema';
import { tempoMapOf } from '../../src/core/tempo';
import { buildChip } from './chip';
import { buildPlayer } from './host';
import { dice, randomShow } from './randomShow';
import { testShow } from './testShow';

// Runs the receiver's playback code on a simulated Pico, for its speed, colors and memory use.
const dir = mkdtempSync(join(tmpdir(), 'picolume-chip-'));

/** A few at a time, so the computer stays usable. */
async function each<T>(list: T[], work: (item: T, i: number) => Promise<void>) {
  let next = 0;
  const lane = async () => {
    while (next < list.length) {
      const i = next++;
      await work(list[i]!, i);
    }
  };
  const lanes = Array.from({ length: Math.max(1, Math.min(8, availableParallelism() >> 1)) }, lane);
  await Promise.allSettled(lanes);
  await Promise.all(lanes);
}

const limited = (c: number, cap: number) =>
  [16, 8, 0].reduce((v, s) => v | (((((c >> s) & 255) * (cap + 1)) >> 8) << s), 0);

try {
  const chip = buildChip(dir),
    desktop = buildPlayer(dir, 'current');
  const open = (show: Show) => parseShow(serializeShow(show));
  const shows: [string, Show, number][] = [
    ['2026 without custom looks', productionShow({ playable: true }), 491000],
    ['2026 with custom looks', productionShow({ playable: false }), 491000],
    ['test show', testShow(), 104000],
    ...Array.from({ length: 40 }, (_, i): [string, Show, number] => {
      const show = randomShow(i);
      return ['design ' + i, show, tempoMapOf(show.tempo).beatToMs(show.lengthBeats)];
    }),
  ];
  const rows: Record<string, object> = {};
  const files: Uint8Array[] = [];
  let frames = 0;
  await each(shows, async ([name, raw, end], i) => {
    const show = open(raw);
    const result = compileShow(show);
    assert(exportReadiness(result).canExport, name);
    const bytes = showBinary(result.wire);
    if (i) files.push(bytes);
    const count = i < 3 ? 400 : 60;
    const times = Array.from({ length: count }, (_, k) => Math.floor(((k + 0.5) * end) / count));
    const prop = show.performers[0]!.propId!;
    const played = await chip(bytes, prop, times);
    const [expected] = desktop(bytes, [{ prop, times }]);
    assert(expected && played.leds, name + ' was refused');
    // The strip library in the simulation always limits to 200 of 255.
    played.frames.forEach((frame, k) =>
      assert.deepEqual(
        frame,
        expected[k]!.map((c) => limited(c, 200)),
        `${name} at ${times[k]} ms`,
      ),
    );
    frames += count;
    const most = Math.max(...played.draw);
    assert(most < 25, `${name} takes ${most.toFixed(1)} ms to draw`);
    if (i > 4) return;
    rows[name] = {
      'load ms': +played.load.toFixed(1),
      'usual ms': +(played.draw.reduce((a, b) => a + b, 0) / count).toFixed(2),
      'slowest ms': +most.toFixed(2),
      at: times[played.draw.indexOf(most)],
      // Sending 164 lights takes about 5 ms more.
      'frames per second': Math.floor(1000 / (most + 0.03 * played.leds + 0.3)),
    };
  });
  console.table(rows);
  console.log(
    `the Pico build draws the same colors as the desktop build in ${frames} frames of ${shows.length} shows`,
  );

  // The simulated board has only its own memory, so a stray read or write ends the run.
  const d = dice(99);
  const damaged = Array.from({ length: 400 }, (_, i) => {
    const bytes = files[i % files.length]!.slice();
    const view = new DataView(bytes.buffer);
    const end = HEADER_BYTES + view.getUint32(HEADER_BYTES, true);
    for (let k = d.whole(1, 4); k; k--)
      bytes[d.whole(HEADER_BYTES + 8, end - 1)] = d.pick([0, 1, 127, 128, 255, d.whole(0, 255)]);
    const parts = [bytes.subarray(0, HEADER_BYTES + 4), bytes.subarray(HEADER_BYTES + 8, end)];
    view.setUint32(HEADER_BYTES + 4, checksum(...parts), true);
    return bytes;
  });
  let refused = 0;
  await each(damaged, async (bytes) => {
    if (!(await chip(bytes, 1, [0, 777, 5000, 12345, 30000, 400000])).leds) refused++;
  });
  console.log(
    `${damaged.length} altered files with a valid checksum: ${refused} refused, the rest play inside their memory`,
  );
} finally {
  rmSync(dir, { recursive: true, force: true });
}
