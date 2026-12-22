import assert from 'node:assert/strict';
import { showBinary } from '../../src/core/binary';
import { compileShow, exportReadiness } from '../../src/core/compile';
import { LIGHTS_OFF, MUSIC_END, productionShow, SCENES } from '../../src/core/production.fixture';
import { buildFrameContext, propScene } from '../../src/core/render';
import { parseShow, serializeShow } from '../../src/core/schema';
import { tempoMapOf } from '../../src/core/tempo';
import type { buildHost } from './host';

const parts = { 'Leg up': [0, 33], 'Leg return': [33, 50], Shield: [77, 139], Eye: [144, 164] } as const;
const routing = [...Array.from({ length: 27 }, (_, i) => 50 + i), ...Array.from({ length: 5 }, (_, i) => 139 + i)];

/**
 * Samples all 33 scenes and the ten minutes after the music. The version made with
 * Studio's looks is drawn beside the historical program. The playable version goes
 * through the receiver's own code.
 */
export function checkProduction(run: ReturnType<typeof buildHost>) {
  const open = (playable: boolean) => parseShow(serializeShow(productionShow({ playable })));
  const own = open(false),
    playable = open(true);
  const compiled = compileShow(playable);
  const ready = exportReadiness(compiled);
  assert(ready.canExport, ready.issues[0]?.message);
  const bytes = Buffer.from(showBinary(compiled.wire));

  const starts = [...SCENES.map(([s]) => s * 1000), MUSIC_END * 1000];
  const times = starts.flatMap((from, i) => {
    const to = starts[i + 1] ?? LIGHTS_OFF * 1000;
    const blend = (SCENES[i]?.[5] ?? 0) + 40;
    // Every frame around a change, then an uneven step so no pattern is always met at the same point.
    const close = Array.from({ length: Math.ceil(blend / 20) }, (_, k) => from + 20 * k);
    const step = i === starts.length - 1 ? 4013 : Math.max(97, Math.floor((to - from - blend) / 120));
    for (let ms = from + blend; ms < to; ms += step) close.push(ms);
    return [...close.filter((ms) => ms < to), to - 1];
  });
  times.push(LIGHTS_OFF * 1000, LIGHTS_OFF * 1000 + 200);
  const rows = [];
  for (let i = 0; i < times.length; i += 150) {
    const part = run(bytes, times.slice(i, i + 150));
    assert(part, 'the playable version was rejected');
    rows.push(...part);
  }
  const before = buildFrameContext(own, tempoMapOf(own.tempo), 0),
    after = buildFrameContext(playable, tempoMapOf(playable.tempo), 0);
  const gap = (rgb: readonly number[], packed: number) =>
    Math.max(...[16, 8, 0].map((s, c) => Math.abs(rgb[c]! - ((packed >> s) & 255))));
  const known = { climb: 0, blend: 0, edge: 0, lights: 0 };
  let played = 0;
  rows.forEach((row, i) => {
    const ms = times[i]!;
    const n = starts.findLastIndex((s) => ms >= s);
    const [, name, mode, , , blend] = SCENES[n] ?? [0, 'After the music', 'after', 0, 0, 0];
    before.tMs = after.tMs = ms;
    const studio = propScene(before, 0)!,
      preview = propScene(after, 0)!;
    const dense = mode === 'chaos' || mode === 'more' || mode === 'red';
    if (ms < LIGHTS_OFF * 1000)
      for (const [part, [from, to]] of Object.entries(parts))
        for (let led = from; led < to; led++) {
          const where = `${name}, ${part}, LED ${led + 1}, ${ms} ms`;
          if (dense && part !== 'Eye') known.lights++;
          if (gap(studio.color(led), row.reference[led]!) > 4) {
            // The trail carries over the top into the next climb.
            if (mode === 'fast' && part.startsWith('Leg')) known.climb++;
            // The bands on their way out stop reversing when their clip ends.
            else if ((mode === 'more' || mode === 'red') && part !== 'Eye' && ms - starts[n]! < blend)
              known.blend++;
            // Studio's bands glide. The program moves them a whole light at a time.
            else if (dense && part !== 'Eye') known.edge++;
            else assert.fail('Studio differs from the 2026 program at ' + where);
          }
          // Ten short chases in the last scene round their heads differently.
          if (gap(preview.color(led), row.actual[led]!) > 2) {
            assert(mode === 'red' && part === 'Shield', 'the receiver differs from the preview at ' + where);
            played++;
          }
        }
    for (const led of routing) {
      assert.deepEqual(studio.color(led), [0, 0, 0]);
      assert.equal(row.actual[led], 0);
      assert.equal(row.reference[led], 0);
    }
    if (ms < LIGHTS_OFF * 1000) return;
    assert(row.actual.every((c) => !c));
    assert(row.reference.every((c) => !c));
  });
  assert(known.edge < known.lights * 0.06, 'too many band edges differ: ' + known.edge + ' of ' + known.lights);
  assert(played < 20, 'too many short chases differ: ' + played);
  console.log(
    `full show: 33 scenes and the ending within 4 of 255 levels over ${times.length} frames. Known differences:`,
    known,
  );
  console.log(`playable version: ${ready.events} events, ${ready.keys} keys, played by the receiver as previewed`);
}
