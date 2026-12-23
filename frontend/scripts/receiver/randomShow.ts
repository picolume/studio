import { minuteShow } from '../../src/core/minute.fixture';
import type {
  Clip,
  CustomEffect,
  EffectClock,
  LightLayer,
  LightRange,
  PropDesign,
  Show,
  StripSegment,
} from '../../src/core/model';

/** A small repeatable generator, so a failure can be drawn again from its number. */
export function dice(seed: number) {
  let s = seed >>> 0;
  const next = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), s | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const whole = (from: number, to: number) => from + Math.floor(next() * (to - from + 1));
  return {
    next,
    whole,
    real: (from: number, to: number) => +(from + next() * (to - from)).toFixed(3),
    chance: (p: number) => next() < p,
    pick: <T>(list: readonly T[]) => list[whole(0, list.length - 1)]!,
  };
}
type Dice = ReturnType<typeof dice>;
type Look = Omit<StripSegment, 'name' | 'leds'>;
const color = (d: Dice) => '#' + d.whole(0, 0xffffff).toString(16).padStart(6, '0');
const clock = (d: Dice, most = 12): EffectClock => ({
  value: d.chance(0.5) ? d.pick([0.25, 0.5, 1, 2, 4, 8]) : d.real(0.05, most),
  unit: d.pick(['seconds', 'counts']),
});

export function randomCustom(d: Dice, leds: number): CustomEffect {
  const motion = d.chance(0.6);
  const along = d.pick(
    motion ? (['path', 'height', 'time', 'head'] as const) : (['path', 'height', 'time'] as const),
  );
  const count = d.pick([1, 2, 2, 3, 3, 4, 5, 8, 16]);
  const places = new Set<number>(d.chance(0.6) ? [0, 100] : []);
  while (places.size < count) places.add(d.whole(0, 100));
  const [low, high] = [d.whole(0, 255), d.whole(0, 255)].sort((a, b) => a - b) as [number, number];
  return {
    name: 'Random',
    ...(d.chance(0.25) && { follows: 'show' as const }),
    color: {
      stops: [...places]
        .slice(0, count)
        .sort((a, b) => a - b)
        .map((at) => ({ at, color: color(d), name: '' })),
      along,
      softness: d.pick([0, 0, 25, 50, 75, 100, 100, d.whole(0, 100)]),
      ...(d.chance(0.25) && {
        soften: {
          to: d.whole(0, 100),
          at: d.real(0, 4),
          for: d.pick([0, 1, 3.5]),
          unit: d.pick(['seconds', 'counts']),
        },
      }),
      size: d.chance(0.5) ? null : d.pick([2, 7, d.whole(2, leds + 20)]),
      loop: d.chance(0.6),
      clock: along === 'time' || d.chance(0.6) ? clock(d) : null,
      backward: d.chance(0.4),
    },
    motion: motion
      ? {
          clock: clock(d, 6),
          reverse: d.chance(0.4),
          head: d.pick([1, 1, 2, 5, d.whole(1, leds)]),
          trail: d.pick([0, 3, 7, 20, d.whole(0, leds)]),
          fade: d.pick(['even', 'fast', 'slow']),
          peak: d.pick([255, d.whole(0, 255)]),
          tail: d.pick([0, d.whole(0, 255)]),
          rest: d.pick([0, 0, d.whole(0, 255)]),
          closed: d.chance(0.5),
          ...(d.chance(0.25) && { over: d.pick([2, 33, d.whole(2, 200)]) }),
        }
      : null,
    brightness: { high: d.chance(0.5) ? 255 : high, low, clock: d.chance(0.5) ? clock(d) : null },
  };
}

const design = (d: Dice, leds: number): PropDesign => {
  const points = Array.from({ length: d.whole(2, 9) }, () => ({ x: d.real(0, 1), y: d.real(0, 1) }));
  if (points.every((p) => p.x === points[0]!.x && p.y === points[0]!.y)) points[0]!.x = points[0]!.x > 0.5 ? 0 : 1;
  return { points, parts: [{ name: 'All', leds }] };
};
function lightList(d: Dice, leds: number, most: number): LightRange[] {
  // Neighbors never overlap. Some travel toward the input.
  const cuts = [...new Set(Array.from({ length: 2 * d.whole(1, most) }, () => d.whole(1, leds)))].sort(
    (a, b) => a - b,
  );
  const list: LightRange[] = [];
  for (let i = 0; i + 1 < cuts.length; i += 2) {
    const [from, to] = [cuts[i]!, cuts[i + 1]!];
    list.push(d.chance(0.5) ? { from, to } : { from: to, to: from });
  }
  return list.length ? list : [{ from: 1, to: 1 }];
}
/** Effects the preview and the receivers draw alike. The others are compared between receiver versions. */
const plain = (d: Dice): Look => ({ effect: 'solid', params: { color: color(d) } });
const look = (d: Dice, leds: number): Look =>
  d.chance(0.8) ? { effect: 'custom', params: {}, custom: randomCustom(d, leds) } : plain(d);

export function randomShow(seed: number): Show {
  const d = dice(seed);
  const base = minuteShow();
  const counts = [d.pick([164, 1, 2, 50, d.whole(3, 300)]), d.pick([33, d.whole(2, 164)])];
  const profile = base.profiles[0]!;
  const profiles = counts.map((ledCount, i) => ({
    ...profile,
    id: 'kind' + i,
    name: 'Kind ' + i,
    ledCount,
    design: d.chance(0.7) ? design(d, ledCount) : undefined,
    dark: ledCount > 3 && d.chance(0.4) ? lightList(d, ledCount, 3) : undefined,
  }));
  const performers = [0, 0, 1, 1].map((kind, i) => ({
    ...base.performers[0]!,
    id: 'p' + i,
    label: 'P' + i,
    propId: [1, 33, 64, 224][i]!,
    profileId: 'kind' + kind,
  }));
  const ids = performers.map((p) => p.id);
  const groups = [ids, ids.slice(0, 2), ids.slice(2), [ids[0]!, ids[3]!]].map((performerIds, i) => ({
    id: 'g' + i,
    name: 'G' + i,
    color: '#ffffff',
    performerIds,
  }));
  const tracks = Array.from({ length: d.whole(1, 3) }, (_, i) => ({
    id: 't' + i,
    name: 'T' + i,
    groupId: 'g' + d.whole(0, 3),
    mute: false,
    solo: false,
    lock: false,
  }));
  const lengthBeats = 60;
  const clips: Clip[] = [];
  for (const track of tracks) {
    const kinds = new Set(
      performers
        .filter((p) => groups.find((g) => g.id === track.groupId)!.performerIds.includes(p.id))
        .map((p) => p.profileId),
    );
    const leds = profiles.find((p) => kinds.has(p.id))!.ledCount;
    let start = d.pick([0, d.real(0, 4)]);
    for (let i = 0; start < lengthBeats - 1 && i < 12; i++) {
      const length = d.pick([0.5, 1, 4, d.real(0.25, 12)]);
      const clip: Clip = { id: track.id + 'c' + i, trackId: track.id, start, length, ...look(d, leds) };
      const special = d.next();
      if (special < 0.1)
        Object.assign(clip, { effect: 'beatPulse', params: { color: color(d) }, custom: undefined });
      else if (special < 0.18)
        Object.assign(clip, {
          effect: d.pick(['fieldWipe', 'prism']),
          params: { color: color(d), color2: color(d), direction: d.pick(['lr', 'rl', 'fb', 'co']) },
          custom: undefined,
        });
      else if (special < 0.5 && kinds.size === 1 && leds > 3) {
        const first = d.whole(1, leds - 2),
          second = d.whole(1, leds - first - 1);
        Object.assign(clip, {
          effect: 'segments',
          params: {},
          custom: undefined,
          segments: [first, second, leds - first - second].map((n, k) => ({
            name: 'Part ' + k,
            leds: n,
            ...look(d, n),
            ...(d.chance(0.4) && {
              later: [1, 2].map((v) => ({
                at: { value: +(v * length * d.real(0.1, 0.4)).toFixed(3) + 0.001 * v, unit: 'counts' as const },
                ...look(d, n),
              })),
            }),
          })),
        });
      }
      if (d.chance(0.4))
        clip.layers = Array.from({ length: d.whole(1, 3) }, (_, k): LightLayer => {
          const lights = d.chance(0.3) ? [] : lightList(d, leds, 3);
          const size = lights.reduce((n, r) => n + Math.abs(r.from - r.to) + 1, 0) || leds;
          return {
            id: clip.id + 'l' + k,
            name: 'L' + k,
            lights,
            mode: d.pick(['replace', 'mix', 'scale', 'add']),
            amount: d.pick([100, 50, d.whole(0, 100)]),
            at: d.pick([0, d.real(0, 3)]),
            for: d.chance(0.4) ? null : d.real(0.1, 5),
            unit: d.pick(['seconds', 'counts']),
            ...(d.chance(0.1) && { off: true as const }),
            ...look(d, size),
          };
        });
      if (d.chance(0.5))
        clip.blend = { kind: d.pick(['cross', 'black']), length: clock(d, 5), hold: d.chance(0.4) };
      clips.push(clip);
      // Mostly back to back. Now and then a gap or an overlap.
      start = +(start + length + (d.chance(0.2) ? d.real(-0.2, 1.5) : 0)).toFixed(3);
      if (start < 0) start = 0;
    }
  }
  const bpm = d.whole(60, 180);
  return {
    ...base,
    lengthBeats,
    profiles,
    performers,
    groups,
    tracks,
    clips,
    tempo: [
      { startBeat: 0, bpm, beatsPerMeasure: 4 },
      ...(d.chance(0.6)
        ? [{ startBeat: d.whole(4, 30), bpm: d.whole(60, 180), beatsPerMeasure: d.pick([3, 4, 5]) }]
        : []),
    ],
    drill: [
      {
        ...(base.drill[0] ?? { id: 'set', label: '1', beat: 0, moveCounts: 0 }),
        positions: Object.fromEntries(ids.map((id) => [id, { x: d.real(10, 90), y: d.real(2, 50) }])),
      },
    ],
    marks: [],
    cues: { A: null, B: null, C: null, D: null },
  };
}
