import assert from 'node:assert/strict';
import { minuteShow } from '../../src/core/minute.fixture';
import { buildFrameContext, propScene } from '../../src/core/render';
import { parseShow, serializeShow } from '../../src/core/schema';
import { tempoMapOf } from '../../src/core/tempo';
import type { buildHost } from './host';

const parts = { 'Leg up': [0, 33], 'Leg return': [33, 50], Shield: [77, 139], Eye: [144, 164] } as const;
/** Draws the minute somebody can author in Studio beside the historical program, light by light. */
export function checkMinute(run: ReturnType<typeof buildHost>, bytes: Buffer) {
  const show = parseShow(serializeShow(minuteShow()));
  const times = Array.from({ length: 3150 }, (_, i) => 275000 + 20 * i);
  // In parts, because one run's output has a size limit.
  const rows = Array.from({ length: Math.ceil(times.length / 150) }, (_, i) =>
    run(bytes, times.slice(150 * i, 150 * (i + 1))),
  ).flatMap((part) => {
    assert(part);
    return part;
  });
  const context = buildFrameContext(show, tempoMapOf(show.tempo), 0);
  let known = 0;
  const worst: Record<string, { most: number; at: number; led: number; frames: number }> = {};
  rows.forEach((row, i) => {
    const ms = (context.tMs = times[i]!);
    const scene = propScene(context, 0)!;
    for (const [part, [from, to]] of Object.entries(parts)) {
      const key =
        part +
        (ms < 285000
          ? ' build'
          : ms < 310000
            ? ' fast'
            : ms < 315000
              ? ' hit'
              : ms < 335000
                ? ' resume'
                : ' exit');
      const w = (worst[key] ??= { most: 0, at: 0, led: 0, frames: 0 });
      let off = false;
      for (let led = from; led < to; led++) {
        const rgb = scene.color(led);
        const gap = Math.max(...[16, 8, 0].map((s, c) => Math.abs(rgb[c]! - ((row.reference[led]! >> s) & 255))));
        if (gap > 3) {
          off = true;
          // Studio carries the trail over the top into the next climb. The program clears it.
          const lap = (ms - 285000) / 35;
          const height = led < 33 ? led : Math.floor(((49 - led) * 32) / 16);
          const wrapped = lap >= 33 && (lap % 33) - height < 0 && (lap % 33) - height + 33 < 7.001;
          if (part.startsWith('Leg') && ms >= 285000 && ms < 310000 && wrapped) continue;
          known++;
        }
        if (gap > w.most) Object.assign(w, { most: +gap.toFixed(2), at: ms, led: led + 1 });
      }
      if (off) w.frames++;
    }
    for (let led = 0; led < 164; led++)
      if ((led >= 50 && led < 77) || (led >= 139 && led < 144)) assert.deepEqual(scene.color(led), [0, 0, 0]);
  });
  for (const [key, { most, at, led }] of Object.entries(worst))
    if (!/^Leg .* fast$/.test(key))
      assert(most <= 3, key + ' differs by ' + most + ' at LED ' + led + ', ' + at + ' ms');
  assert.equal(known, 0, 'the repeated climb differs somewhere other than its wrapped trail');
  console.log(
    'authored minute: every light within 3 of 255 levels, except the trail wrapping in the repeated climb',
  );
}
