import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { showBinary } from '../../src/core/binary';
import { compileShow, exportReadiness, HEADER_BYTES, type WireShow } from '../../src/core/compile';
import { checksum } from '../../src/core/layered';
import { minuteShow } from '../../src/core/minute.fixture';
import type { Show } from '../../src/core/model';
import { productionShow } from '../../src/core/production.fixture';
import { buildFrameContext, propScene } from '../../src/core/render';
import { parseShow, serializeShow } from '../../src/core/schema';
import { tempoMapOf } from '../../src/core/tempo';
import type { buildPlayer } from './host';
import { dice, randomCustom, randomShow } from './randomShow';

type Player = ReturnType<typeof buildPlayer>;
const seeds = Number(process.env.PICOLUME_DESIGNS ?? 400);
const every = (from: number, to: number, step: number) =>
  Array.from({ length: Math.ceil((to - from) / step) }, (_, i) => from + i * step);

/** Formats 5 and 7 through the receiver's own loader and drawing code. */
export function checkLayered(released: Player, current: Player, v5: ReadonlyMap<string, Buffer>) {
  checkOlderShows(released, current, v5);
  checkBuiltIn(released, current);
  const files = checkPreview(current);
  checkDamage(released, current, files);
  checkWriters(files);
}

/** Every show file that exists today has to look exactly as it did on 0.3.0. */
function checkOlderShows(released: Player, current: Player, v5: ReadonlyMap<string, Buffer>) {
  const files = new Map(v5);
  files.set('full show', Buffer.from(showBinary(compileShow(productionShow({ playable: true })).wire)));
  let frames = 0;
  for (const [name, bytes] of files) {
    const times =
      name === 'full show' ? every(0, 1100000, 211) : [...every(270000, 340000, 97), ...every(0, 513000, 1009)];
    for (const cut of [bytes, bytes.subarray(0, -32)])
      for (const prop of [1, 5, 18]) {
        const [then] = released(cut, [{ prop, times }]),
          [now] = current(cut, [{ prop, times }]);
        assert(then && now, name + ' was refused');
        assert.deepEqual(now, then, name + ' differs from 0.3.0');
        frames += times.length;
      }
  }
  console.log(`older shows: ${files.size} v5 files play exactly as on 0.3.0 over ${frames} frames`);
}

/** Built-in effects keep their look when something else in the show needs format 7. */
function checkBuiltIn(released: Player, current: Player) {
  const base = randomShow(1);
  const effects = [
    ...['solid', 'flash', 'strobe', 'rainbow', 'rainbowHold', 'chase', 'wipe', 'scanner', 'meteor', 'fire'],
    ...['heartbeat', 'glitch', 'energy', 'sparkle', 'breathe', 'alternate'],
  ];
  const d = dice(7);
  const params = () => ({
    color: '#' + d.whole(0, 0xffffff).toString(16).padStart(6, '0'),
    color2: '#' + d.whole(0, 0xffffff).toString(16).padStart(6, '0'),
    speed: d.real(0.05, 5),
    width: d.real(0.05, 1),
    reverse: d.chance(0.5),
  });
  const keys = () =>
    [0, 40, 100].map((at) => ({
      at,
      brightness: d.whole(0, 100),
      color: params().color,
      speed: d.real(0.1, 5),
      width: d.real(0.05, 1),
      curve: d.pick(['Linear', 'Smooth', 'Ease in', 'Ease out', 'Hold'] as const),
    }));
  // One beat is one second, so both formats store the same whole milliseconds.
  const show: Show = {
    ...base,
    lengthBeats: 200,
    tempo: [{ startBeat: 0, bpm: 60, beatsPerMeasure: 4 }],
    profiles: base.profiles.map((p) => ({ ...p, ledCount: 100, dark: undefined, design: undefined })),
    tracks: [{ ...base.tracks[0]!, groupId: 'g0' }],
    clips: Array.from({ length: 4 }, (_, round) =>
      effects.map((effect, i) => {
        const at = { id: `c${round}-${i}`, trackId: 't0', start: 2 * (16 * round + i), length: 2 };
        const look = () => ({ effect, params: params(), ...(round > 1 && { keys: keys() }) });
        return round % 2
          ? {
              ...at,
              effect: 'segments',
              params: {},
              segments: [30, 70].map((leds) => ({ name: 'P' + leds, leds, ...look() })),
            }
          : { ...at, ...look() };
      }),
    ).flat(),
  };
  const more: Show = {
    ...show,
    clips: [
      ...show.clips,
      {
        id: 'own',
        trackId: 't0',
        start: 190,
        length: 2,
        effect: 'custom',
        params: {},
        custom: randomCustom(d, 100),
      },
    ],
  };
  const [a, b] = [compileShow(show), compileShow(more)];
  assert.deepEqual([exportReadiness(a).format, exportReadiness(b).format], [5, 7]);
  const times = every(0, 128000, 13);
  const [then] = released(showBinary(a.wire), [{ prop: 1, times }]),
    [now] = current(showBinary(b.wire), [{ prop: 1, times }]);
  assert(then && now);
  times.forEach((t, i) => assert.deepEqual(now[i], then[i], `a built-in effect differs in format 7 at ${t} ms`));
  console.log(
    `built-in effects: ${effects.length} match format 5 exactly inside format 7 over ${times.length} frames`,
  );
}

/** The largest difference in any channel of any light, for one prop. */
export function compareWithPreview(
  show: Show,
  frames: Uint32Array[],
  times: number[],
  index: number,
  use: (gap: number, ms: number, led: number) => void,
) {
  const context = buildFrameContext(show, tempoMapOf(show.tempo), 0);
  times.forEach((ms, i) => {
    context.tMs = ms;
    const scene = propScene(context, index)!;
    assert.equal(frames[i]!.length, scene.count);
    let most = 0,
      where = 0;
    for (let led = 0; led < scene.count; led++) {
      const rgb = scene.color(led),
        played = frames[i]![led]!;
      for (let c = 0; c < 3; c++) {
        const gap = Math.abs(rgb[c]! - ((played >> (16 - 8 * c)) & 255));
        if (gap > most) [most, where] = [gap, led];
      }
    }
    use(most, ms, where + 1);
  });
}

function checkPreview(current: Player) {
  const files: { bytes: Uint8Array; wire: WireShow }[] = [];
  let frames = 0,
    ties = 0;
  const check = (name: string, show: Show, times: number[]) => {
    const result = compileShow(show);
    const ready = exportReadiness(result);
    assert(ready.canExport, name + ': ' + ready.issues.find((d) => d.severity === 'error')?.message);
    assert.equal(ready.format, 7);
    const bytes = showBinary(result.wire);
    assert.equal(bytes.length, ready.bytes);
    files.push({ bytes, wire: result.wire });
    const people = show.performers.flatMap((p, index) => (p.propId ? [{ index, prop: p.propId }] : []));
    // Props with the same strip and tracks show the same picture, so a few stand for the band.
    const some = people.length > 4 ? [people[0]!, people.at(-1)!] : people;
    const played = current(
      bytes,
      some.map(({ prop }) => ({ prop, times })),
    );
    some.forEach(({ index, prop }, i) => {
      assert(played[i], `${name} was refused by prop ${prop}`);
      compareWithPreview(show, played[i], times, index, (gap, ms, led) => {
        frames++;
        if (gap <= 1.01) return;
        // A light exactly on a hard edge may round to either side for one frame.
        ties++;
        if (ties > 2 + frames / 5000) assert.fail(`${name}, prop ${prop}, LED ${led}, ${ms} ms differs by ${gap}`);
      });
    });
  };
  const open = (show: Show) => parseShow(serializeShow(show));
  check('minute', open(minuteShow()), every(275000, 338000, 60));
  check('full show', open(productionShow({ playable: false })), every(0, 1092000, 311));
  for (let seed = 0; seed < seeds; seed++) {
    const d = dice(seed + 1e6);
    const show = open(randomShow(seed));
    const end = tempoMapOf(show.tempo).beatToMs(show.lengthBeats);
    if (exportReadiness(compileShow(show)).format === 7)
      check(
        'design ' + seed,
        show,
        Array.from({ length: 100 }, () => d.whole(0, Math.floor(end))),
      );
  }
  console.log(
    `custom looks: ${files.length} shows within one level of 255 of the preview over ${frames} frames, ${ties} with a light on an edge`,
  );
  return files;
}

/** A damaged file is refused. One that carries a valid checksum may play, but never crash. */
function checkDamage(released: Player, current: Player, files: { bytes: Uint8Array }[]) {
  const d = dice(99);
  const frame = [{ prop: 1, times: [0, 1000, 20000] }];
  let refused = 0,
    tried = 0;
  for (const { bytes } of files.slice(0, 40)) {
    assert.deepEqual(released(bytes, frame), [null], '0.3.0 accepted format 7');
    for (const broken of [bytes.slice(0, -1), bytes.slice(0, bytes.length >> 1), Uint8Array.from([...bytes, 0])])
      assert.deepEqual(current(broken, frame), [null], 'accepted a file of the wrong size');
    const end = HEADER_BYTES + new DataView(bytes.buffer).getUint32(HEADER_BYTES, true);
    const flipped = bytes.slice();
    flipped[d.whole(HEADER_BYTES + 40, end - 1)]! ^= 1 << d.whole(0, 7);
    assert.deepEqual(current(flipped, frame), [null], 'accepted a damaged file');
    for (let i = 0; i < 12; i++) {
      const odd = bytes.slice();
      for (let k = d.whole(1, 4); k; k--)
        odd[d.whole(HEADER_BYTES + 8, end - 1)] = d.pick([0, 1, 127, 128, 255, d.whole(0, 255)]);
      const view = new DataView(odd.buffer);
      const parts = [odd.subarray(0, HEADER_BYTES + 4), odd.subarray(HEADER_BYTES + 8, end)];
      view.setUint32(HEADER_BYTES + 4, checksum(...parts), true);
      // The player stops with an error if it reads or writes outside its lists.
      if (!current(odd, [{ prop: 1, times: [0, 777, 5000, 12345, 30000, 400000] }])[0]) refused++;
      tried++;
    }
  }
  console.log(`damaged files: ${refused} of ${tried} altered files refused, none crashed the player`);
}

/** The browser and the desktop app write the same bytes. */
function checkWriters(files: { bytes: Uint8Array; wire: WireShow }[]) {
  const shows = Object.fromEntries(files.slice(0, 60).map((f, i) => [i, f.wire]));
  const desktop: Record<string, { data?: string; error?: string }> = JSON.parse(
    execFileSync('go', ['run', './scripts/receiver/desktop'], {
      input: JSON.stringify(shows),
      encoding: 'utf8',
      maxBuffer: 1 << 28,
    }),
  );
  for (const [i, { data, error }] of Object.entries(desktop))
    assert(
      data && Buffer.from(data, 'base64').equals(Buffer.from(files[+i]!.bytes)),
      error ?? 'the writers differ',
    );
  console.log(
    `writers: ${Object.keys(desktop).length} format 7 files are the same from the browser and the desktop`,
  );
}
