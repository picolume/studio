import { startCustom } from './customEffect';
import type { Clip, CustomEffect, PartChange, Show, StripSegment } from './model';
import { designerShow } from './studio';

/** 4:25 to 5:40 of the 2026 show, authored with Studio's own looks. One beat is one second. */
export const COLORS = ['#00ff28', '#5aff00', '#7800dc', '#be37ff', '#ffffff'] as const;
const [GREEN, LIME, PURPLE, LAVENDER, WHITE] = COLORS;
export const GOLD = '#ff8200';
export const ROUTING = [
  { from: 51, to: 77 },
  { from: 140, to: 144 },
];
export type Look = Omit<StripSegment, 'name' | 'leds'>;
export const solid = (color: string): Look => ({ effect: 'solid', params: { color } });
export const own = (custom: CustomEffect): Look => ({ effect: 'custom', params: {}, custom });
export const seconds = (value: number) => ({ value: +value.toFixed(6), unit: 'seconds' as const });

export const pulse = (every: number, color: string, toPurple = false) =>
  own({
    ...startCustom('Slow pulse', color),
    ...(toPurple && {
      color: {
        ...startCustom('Color change', GOLD).color,
        stops: [
          { at: 0, color: GOLD, name: 'Gold' },
          { at: 100, color: PURPLE, name: 'Purple' },
        ],
        clock: seconds(6),
      },
    }),
    brightness: { low: 45, high: 240, clock: seconds(every) },
  });
/** Seven-light bands moving one way under a bright head moving the other. */
export const chase = (step: number) =>
  own({
    ...startCustom('Soft ribbon'),
    name: 'Chase',
    color: {
      along: 'path',
      softness: 0,
      size: 35,
      loop: true,
      clock: seconds(35 * step),
      backward: true,
      // Six looping stops make a turn of 120, so these hard edges at 24, 48, 72, 96 and 120 are 7 lights apart.
      stops: [
        { at: 20, color: GREEN, name: 'Green' },
        { at: 28, color: LIME, name: 'Lime' },
        { at: 68, color: PURPLE, name: 'Purple' },
        { at: 76, color: LAVENDER, name: 'Lavender' },
        { at: 92, color: LAVENDER, name: 'Lavender' },
        { at: 100, color: WHITE, name: 'White' },
      ],
    },
    motion: { ...startCustom('Soft ribbon').motion!, clock: seconds(62 * step), closed: true },
  });
/** Both sides of the leg cover the same 33 heights. The return side is wired downward with 17 lights. */
export const climb = (lap: number, back: boolean) =>
  own({
    ...startCustom('Traveling light', '#00ff00'),
    name: 'Climb',
    motion: {
      ...startCustom('Traveling light').motion!,
      clock: seconds(lap),
      trail: 6,
      tail: 45,
      rest: 0,
      ...(back && { reverse: true, over: 33 }),
    },
  });

function scene(
  id: string,
  start: number,
  end: number,
  looks: { up: Look; back?: Look; shield: Look; eye: Look; settle?: PartChange },
  blend: number,
): Clip {
  const later = looks.settle && { later: [looks.settle] };
  const part = (name: string, leds: number, look: Look) => ({ name, leds, ...structuredClone(look) });
  return {
    id,
    trackId: 'main',
    start,
    length: end - start,
    effect: 'segments',
    params: {},
    segments: [
      { ...part('Leg up', 33, looks.up), ...structuredClone(later) },
      { ...part('Leg return', 17, looks.back ?? looks.up), ...structuredClone(later) },
      part('Back routing', 27, solid('#000000')),
      ...(id === 'hit'
        ? [5, 7, 7, 7, 7, 7, 7, 7, 7, 1].map((n, i) =>
            part('S' + (i + 1), n, solid([LIME, PURPLE, LAVENDER, WHITE, GREEN][i % 5]!)),
          )
        : [part('Shield', 62, looks.shield)]),
      part('Eye routing', 5, solid('#000000')),
      part('Eye', 20, looks.eye),
    ],
    ...(blend && { blend: { kind: 'cross' as const, length: seconds(blend), hold: false } }),
  };
}
const dark = solid('#000000');
export const minuteClips = (): Clip[] => [
  scene('gold', 265, 275, { up: dark, shield: dark, eye: pulse(4, GOLD) }, 0),
  scene(
    'build',
    275,
    285,
    {
      up: climb(3.4, false),
      back: climb(3.4, true),
      settle: { at: seconds(3.4), ...solid('#00c800') },
      shield: chase(0.11),
      eye: pulse(2.2, GOLD, true),
    },
    3,
  ),
  scene(
    'fast',
    285,
    310,
    { up: climb(1.155, false), back: climb(1.155, true), shield: chase(0.035), eye: pulse(0.8, PURPLE) },
    0.5,
  ),
  scene('hit', 310, 315, { up: solid('#00ff00'), shield: dark, eye: solid(PURPLE) }, 0),
  scene('resume', 315, 335, { up: solid('#00c800'), shield: chase(0.07), eye: pulse(1.5, PURPLE) }, 1),
  scene('after', 335, 340, { up: dark, shield: dark, eye: pulse(3.8, GOLD) }, 3),
];
export function minuteShow(): Show {
  const show = structuredClone(designerShow());
  show.name = 'One minute of 2026';
  show.tempo = [{ startBeat: 0, bpm: 60, beatsPerMeasure: 4 }];
  show.lengthBeats = 491;
  show.sequences = [];
  show.marks = [];
  show.cues = { A: null, B: null, C: null, D: null };
  show.drill = show.drill.slice(0, 1);
  show.profiles[0]!.dark = ROUTING;
  show.profiles[0]!.brightnessCap = 200;
  show.clips = minuteClips().map((c) => ({ ...c, trackId: show.tracks[0]!.id }));
  show.music = {
    moments: [{ id: 'big', label: 'Big hit', kind: 'hit', keeps: 'time', at: 310000 }],
    phrases: [],
    rejected: [],
  };
  return show;
}
