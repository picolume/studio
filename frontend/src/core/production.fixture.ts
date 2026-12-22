import { startCustom } from './customEffect';
import { chase, climb, COLORS, GOLD, minuteShow, own, pulse, seconds, solid, type Look } from './minute.fixture';
import type { Clip, ColorStop, Hex, LightKey, PartChange, Phrase, Show, StripSegment } from './model';

/**
 * The whole 2026 show: 33 scenes, three sync points and the ten minutes after the
 * music. The first version uses Studio's own looks. The playable one uses receiver
 * effects and says what each scene gives up. One beat is one second.
 */
export const MUSIC_END = 490.773;
export const LIGHTS_OFF = 1090.773;
type Mode =
  | 'eye'
  | 'flow'
  | 'dim'
  | 'green'
  | 'build'
  | 'drive'
  | 'fast'
  | 'hit'
  | 'black'
  | 'glow'
  | 'chaos'
  | 'more'
  | 'red';
/** Start, name, look, eye cycle, chase step and entry blend. The last three are in milliseconds. */
export const SCENES: [number, string, Mode, number, number, number][] = [
  [0, 'Opening golden eye', 'eye', 3600, 0, 3000],
  [20, 'Unfold the palette', 'flow', 3200, 0, 4000],
  [45, 'Climb into motion', 'build', 2200, 110, 3000],
  [55, 'First driving passage', 'drive', 1600, 70, 3000],
  [70, 'Golden breathing space', 'eye', 4000, 0, 3000],
  [78, 'Dark breath', 'black', 0, 0, 2000],
  [84, 'Return and climb', 'build', 2400, 120, 3000],
  [100, 'Purple eye with moving outlines', 'drive', 1600, 80, 3000],
  [120, 'Flowing middle colors', 'flow', 2800, 0, 4000],
  [155, 'Green leg hold', 'green', 3000, 0, 4000],
  [170, 'Quiet golden passage', 'dim', 4000, 0, 4000],
  [195, 'Second upward build', 'build', 2000, 90, 3000],
  [203, 'Driving color chase', 'drive', 1400, 65, 3000],
  [220, 'Ease into color', 'flow', 3000, 0, 4000],
  [245, 'Long quiet passage', 'dim', 4400, 0, 4000],
  [265, 'Eye alone', 'eye', 4000, 0, 4000],
  [275, 'Third upward build', 'build', 2200, 110, 3000],
  [285, 'Fast eye, shield and green leg chase', 'fast', 800, 35, 500],
  [310, 'Large hit', 'hit', 0, 0, 0],
  [315, 'Extended motion resumes', 'drive', 1500, 70, 1000],
  [335, 'Let the outline rest', 'eye', 3800, 0, 3000],
  [340, 'Second dark breath', 'black', 0, 0, 2000],
  [345, 'Palette returns', 'flow', 3000, 0, 4000],
  [352, 'Bright purple glow including leg', 'glow', 0, 0, 1500],
  [370, 'Golden breathing room', 'eye', 4200, 0, 4000],
  [385, 'Reopen the colors', 'flow', 2800, 0, 4000],
  [410, 'Final driving passage', 'drive', 1500, 65, 4000],
  [440, 'Final golden breath', 'eye', 3400, 0, 3000],
  [450, 'Final upward climb', 'build', 2000, 85, 3000],
  [465, 'Finale moving outlines', 'drive', 1300, 60, 3000],
  [474, 'Absolute chaos', 'chaos', 400, 25, 200],
  [483, 'Even more chaos', 'more', 160, 20, 100],
  [484, 'Chaos chase with pulsing red eye', 'red', 400, 20, 200],
];

const [, , PURPLE] = COLORS;
const black = solid('#000000');
const RED = '#ff0000';
const LEG = '#00c800';

// ------------------------------------------------------------ Studio's own looks

/** One color over time through the whole show, eight seconds from each color to the next. */
const drift = (high: number) => {
  const base = startCustom('Color change');
  const stops = COLORS.map((color, i): ColorStop => ({ at: 25 * i, color, name: '' }));
  return own({
    ...base,
    follows: 'show',
    name: 'Palette drift',
    color: { ...base.color, stops, loop: true, clock: seconds(40) },
    brightness: { high, low: high, clock: null },
  });
};
/**
 * Hard-edged bands over a number of lights. An edge falls halfway between two color
 * stops, so each stop mirrors the one before it across the edge between them.
 */
function bands(size: number, colorAt: (place: number) => Hex, nudge = 0) {
  const edges: number[] = [],
    colors = [colorAt(0)];
  for (let p = 0.125; p < size; p += 0.125) {
    const edge = ((p - 0.0625 + nudge) / (size - 1)) * 100;
    if (colorAt(p) === colors.at(-1) || edge > 99.5) continue;
    edges.push(edge);
    colors.push(colorAt(p));
  }
  let best: ColorStop[] = [];
  let miss = Infinity;
  /** One band may hold two stops, which frees the rest of the chain to fit before the end. */
  for (let first = 0; first < Math.min(100, edges[0] ?? 1); first++)
    for (let twice = 0; twice < colors.length; twice++)
      for (let gap = 0; gap < 100 / colors.length; gap++) {
        const stops: ColorStop[] = [];
        let off = 0;
        colors.forEach((color, i) => {
          const last = stops.at(-1)?.at ?? -1;
          const at = i ? Math.round(2 * edges[i - 1]!) - last : first;
          stops.push({ at, color, name: '' });
          if (gap && i === twice) stops.push({ at: at + gap, color, name: '' });
          const end = edges[i] ?? 100;
          if (at <= last || at > 100 || stops.at(-1)!.at > end) off = Infinity;
        });
        off += stops.length;
        if (off < miss) [best, miss] = [stops, off];
      }
  if (!best.length) throw Error('These bands do not fit');
  return best;
}
const dimmed = (hex: Hex, level: number) =>
  '#' +
  [1, 3, 5]
    .map((i) =>
      Math.floor((parseInt(hex.slice(i, i + 2), 16) * level) / 255)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('');
const mod = (a: number, n: number) => ((a % n) + n) % n;
/** Where a light sits on the 33 heights of the leg, or along the shield. */
type Place = { from: number; per: number };
const UP: Place = { from: 0, per: 1 },
  BACK: Place = { from: 32, per: -2 };
/** Bands that keep their place on the show clock, as the dense finale does. */
function travel(colors: Hex[], width: number, step: number, place: Place, down: boolean, clip = 'Dense bands') {
  const heights = colors.length * width;
  const size = heights / Math.abs(place.per);
  // The program moves a whole light at a time. These put a smooth edge where its light changes.
  const nudge = down ? (place.per > 0 ? -0.2 : 0.2) : place.per > 0 ? -0.75 : 0.4;
  const at = (p: number) =>
    colors[Math.floor(mod(place.from + place.per * p + (place.per < 0 ? -1e-6 : 0), heights) / width)]!;
  const base = startCustom('Steady');
  return own({
    ...base,
    follows: 'show',
    name: clip,
    color: {
      ...base.color,
      softness: 0,
      size,
      stops: bands(size, at, nudge),
      clock: seconds((heights * step) / 1000),
      backward: down === place.per > 0,
    },
  });
}
const bright = COLORS.flatMap((c, i) => [i % 2 ? dimmed(c, 65) : c]).concat(
  COLORS.map((c, i) => (i % 2 ? c : dimmed(c, 65))),
);
const swapped = [...bright.slice(5), ...bright.slice(0, 5)];
/** Looks that trade places on a beat of the show clock, starting partway through one. */
function trading(
  from: number,
  to: number,
  every: number,
  look: (turn: number) => Look,
): Look & Pick<StripSegment, 'later'> {
  const first = Math.floor(from / every + 1e-9);
  const later: PartChange[] = [];
  for (let n = first + 1; n * every < to - 1e-9; n++) later.push({ at: seconds(n * every - from), ...look(n) });
  return { ...look(first), later };
}
const chaos = (place: Place, leg: boolean) =>
  trading(474, 483, 0.875, (n) => travel((n % 2 === 0) === leg ? bright : swapped, 7, 25, place, leg));
const dense = (from: number, to: number, place: Place) =>
  trading(from, to, 0.4, (n) => travel([...COLORS], 4, 20, place, n % 2 === 0));

/** The ordinary chase stopped at the end of the music, with its head at light 135. */
const BAND = (light: number) => COLORS[Math.floor((light - 78 + 429) / 7) % 5]!;
const frozen = (from: number, to: number): Look => {
  const color = (p: number) => {
    const light = from + Math.min(to - from, Math.floor(p));
    return dimmed(BAND(light), light >= 126 && light <= 135 ? 57 + 22 * (light - 126) : 12);
  };
  const size = to - from + 1;
  const base = startCustom('Steady');
  return own({
    ...base,
    name: 'Stopped chase',
    color: { ...base.color, softness: 0, size, stops: bands(size, color, -0.5) },
  });
};

type Part = Look & Pick<StripSegment, 'later'>;
interface Looks {
  up: Part;
  back: Part;
  shield: Part | { name: string; leds: number; look: Part }[];
  eye: Part;
}
const settle = { at: seconds(3.4), ...solid(LEG) };
const hitBands = [5, 7, 7, 7, 7, 7, 7, 7, 7, 1].map((leds, i) => ({
  name: 'S' + (i + 1),
  leds,
  look: solid(COLORS[(i + 1) % 5]!),
}));
const key = (at: number, color: Hex, brightness = 100, speed = 1): LightKey => ({
  at,
  color,
  brightness,
  speed,
  width: 0.25,
  curve: 'Linear',
});
const rise: Part = {
  ...solid(PURPLE),
  keys: [key(0, PURPLE, 13), key(100, PURPLE)],
  later: [{ at: seconds(6), ...solid(PURPLE) }],
};

function looks(mode: Mode, start: number, cycle: number, step: number): Looks {
  const gold = pulse(cycle / 1000, GOLD);
  const purple = pulse(cycle / 1000, PURPLE);
  const leg = (color: Hex) => ({ up: solid(color), back: solid(color) });
  switch (mode) {
    case 'black':
      return { ...leg('#000000'), shield: black, eye: black };
    case 'eye':
      return { ...leg('#000000'), shield: black, eye: gold };
    case 'flow':
      return { ...leg('#003700'), shield: drift(180), eye: gold };
    case 'dim':
      return { ...leg('#000000'), shield: drift(30), eye: gold };
    case 'green':
      return { ...leg(LEG), shield: drift(90), eye: gold };
    case 'build':
      return {
        up: { ...climb(3.4, false), later: [settle] },
        back: { ...climb(3.4, true), later: [settle] },
        shield: chase(step / 1000),
        eye: pulse(cycle / 1000, GOLD, true),
      };
    case 'drive':
      return { ...leg(LEG), shield: chase(step / 1000), eye: purple };
    case 'fast':
      return { up: climb(1.155, false), back: climb(1.155, true), shield: chase(step / 1000), eye: purple };
    case 'hit':
      return { ...leg('#00ff00'), shield: hitBands, eye: solid(PURPLE) };
    case 'glow':
      return { up: rise, back: rise, shield: rise, eye: rise };
    case 'chaos':
      return { up: chaos(UP, true), back: chaos(BACK, true), shield: chaos(UP, false), eye: purple };
    case 'more': {
      const eye = pulse(0.16, PURPLE);
      const { color } = chase(1).custom!;
      eye.custom!.color = { ...color, along: 'time', size: null, clock: seconds(0.8), backward: false };
      return { up: dense(start, 484, UP), back: dense(start, 484, BACK), shield: dense(start, 484, UP), eye };
    }
    case 'red': {
      // One clip carries the eye past the music, while every other part changes once more under it.
      const after = seconds(MUSIC_END - start);
      const ending = (place: Place, last: Look): Part => {
        const look = dense(start, MUSIC_END, place);
        return { ...look, later: [...look.later!, { at: after, ...last }] };
      };
      const shield = [
        [78, 125],
        [126, 135],
        [136, 139],
      ] as const;
      return {
        up: ending(UP, solid(LEG)),
        back: ending(BACK, solid(LEG)),
        shield: shield.map(([from, to], i) => ({
          name: ['Shield', 'Shield head', 'Shield end'][i]!,
          leds: to - from + 1,
          look: ending({ from: from - 78, per: 1 }, frozen(from, to)),
        })),
        eye: pulse(0.4, RED),
      };
    }
  }
}

// ------------------------------------------------------------ receiver effects

const breathe = (cycle: number, color: Hex): Look => ({
  effect: 'breathe',
  params: { color, speed: +Math.min(5, 2000 / cycle).toFixed(2) },
});
const runner = (lap: number, width: number, color: Hex, reverse = false): Look => ({
  effect: 'meteor',
  params: { color, speed: +(1000 / lap).toFixed(2), width, reverse },
});
/** The drifting color as keys every eight seconds of the show, from wherever the palette is now. */
function driftKeys(start: number, end: number, brightness: number): Look {
  const mix = (t: number) => {
    const i = Math.floor(t / 8),
      k = t / 8 - i;
    const [a, b] = [COLORS[i % 5]!, COLORS[(i + 1) % 5]!];
    return ('#' +
      [1, 3, 5]
        .map((n) =>
          Math.round(parseInt(a.slice(n, n + 2), 16) * (1 - k) + parseInt(b.slice(n, n + 2), 16) * k)
            .toString(16)
            .padStart(2, '0'),
        )
        .join('')) as Hex;
  };
  const at = new Map([[0, start]]);
  for (let t = Math.ceil(start / 8) * 8; t < end; t += 8)
    at.set(Math.round((100 * (t - start)) / (end - start)), t);
  at.set(100, end);
  const keys = [...at].map(([percent, t]) => key(percent, mix(t), brightness));
  return { ...solid(keys[0]!.color), keys };
}
function playableLooks(mode: Mode, start: number, end: number, cycle: number, step: number): Looks {
  const own = looks(mode, start, cycle, step);
  const eye = breathe(cycle || 400, mode === 'drive' || mode === 'fast' || mode === 'chaos' ? PURPLE : GOLD);
  const shield = runner(62 * step || 1000, 0.16, COLORS[3]);
  const climbing = (lap: number) => ({
    up: runner(lap, 0.22, '#00ff00'),
    back: runner(lap, 0.22, '#00ff00', true),
  });
  switch (mode) {
    case 'black':
    case 'hit':
    case 'glow':
      return own;
    case 'eye':
      return { ...own, eye };
    case 'flow':
      return { ...own, eye, shield: driftKeys(start, end, 71) };
    case 'dim':
      return { ...own, eye, shield: driftKeys(start, end, 12) };
    case 'green':
      return { ...own, eye, shield: driftKeys(start, end, 35) };
    case 'drive':
      return { ...own, eye, shield };
    case 'fast':
      return { ...climbing(1155), eye, shield };
    case 'build': {
      const legs = climbing(3400);
      return {
        up: { ...legs.up, later: [settle] },
        back: { ...legs.back, later: [settle] },
        shield,
        eye,
      };
    }
    case 'chaos':
    case 'more':
    case 'red': {
      const lap = mode === 'chaos' ? 875 : 400;
      const fast = {
        up: runner(lap, 0.5, COLORS[1], true),
        back: runner(lap, 0.5, COLORS[1]),
        shield: runner(lap, 0.5, COLORS[4]),
      };
      if (mode !== 'red') return { ...fast, eye: breathe(400, PURPLE) };
      const after = seconds(MUSIC_END - start);
      const ending = (look: Look, last: Look): Part => ({ ...look, later: [{ at: after, ...last }] });
      return {
        up: ending(fast.up, solid(LEG)),
        back: ending(fast.back, solid(LEG)),
        // The same bands as the hit, dimmed. Their levels no longer show where the chase stopped.
        shield: hitBands.map((b) => ({
          ...b,
          look: ending(runner(lap, 0.5, COLORS[4]), solid(dimmed(b.look.params.color as Hex, 57))),
        })),
        eye: breathe(400, RED),
      };
    }
  }
}

// ------------------------------------------------------------ the show

function clipOf(i: number, playable: boolean): Clip {
  const [start, , mode, cycle, step, blend] = SCENES[i]!;
  const end = SCENES[i + 1]?.[0] ?? LIGHTS_OFF;
  const own = playable ? playableLooks(mode, start, end, cycle, step) : looks(mode, start, cycle, step);
  const part = (name: string, leds: number, look: Part) => ({ name, leds, ...structuredClone(look) });
  return {
    id: 'scene' + (i + 1),
    trackId: 'main',
    start,
    length: +(end - start).toFixed(6),
    effect: 'segments',
    params: {},
    segments: [
      part('Leg up', 33, own.up),
      part('Leg return', 17, own.back),
      part('Back routing', 27, black),
      ...(Array.isArray(own.shield)
        ? own.shield.map((s) => part(s.name, s.leds, s.look))
        : [part('Shield', 62, own.shield)]),
      part('Eye routing', 5, black),
      part('Eye', 20, own.eye),
    ],
    ...(blend && !playable && { blend: { kind: 'cross' as const, length: seconds(blend / 1000), hold: false } }),
  };
}

const roles: Partial<Record<Mode, string>> = {
  eye: 'Quiet',
  dim: 'Quiet',
  build: 'Build',
  drive: 'Drive',
  fast: 'Drive',
  hit: 'Hold',
  green: 'Hold',
  black: 'Silence',
  glow: 'Build',
};
const briefs: Record<Mode, string> = {
  eye: 'Only the gold eye, breathing.',
  flow: 'Gold eye, one slowly changing color on the shield, dim green leg.',
  dim: 'Gold eye and a faint changing color on the shield. The leg is dark.',
  green: 'Gold eye, a half-bright changing shield and a steady green leg.',
  build: 'Both sides of the leg climb once and stay green. The eye turns from gold to purple.',
  drive: 'Purple eye, color bands chasing around the shield, steady green leg.',
  fast: 'Everything speeds up. The green climb repeats on both sides of the leg.',
  hit: 'Everything stops at once. Purple eye, ten still color bands, green leg.',
  black: 'Fades to black and stays dark.',
  glow: 'Every visible part rises to full purple over six seconds, then holds.',
  chaos: 'Bright and dim bands run opposite ways on the shield and leg.',
  more: 'Smaller, fully lit bands that keep reversing. The eye changes color on every pulse.',
  red: 'The bands keep reversing while the eye pulses red.',
};
const losses: Partial<Record<Mode, string>> = {
  eye: 'The eye dips to black in each breath and starts halfway up.',
  build:
    'The eye stays gold until the next passage instead of turning purple. The shield is one lavender light with a tail instead of color bands.',
  drive: 'The shield is one lavender light with a tail instead of color bands. The eye dips to black.',
  chaos: 'One light with a long tail replaces the bright and dim bands.',
  more: 'One light with a long tail replaces the reversing bands. The eye stays purple and pulses at 400 ms instead of 160 ms.',
  red: 'Short lights with tails replace the reversing bands. The shield has ten of them.',
};
losses.flow = losses.dim = losses.green = losses.eye;
losses.fast = losses.drive;
/** What Studio's own looks still do differently from the program. */
const quirks: Partial<Record<Mode, string>> = {
  fast: 'The end of each climb carries over the top into the next one.',
  chaos: 'The bands glide instead of moving a whole light at a time.',
  more: 'The bands glide instead of moving a whole light at a time. The last look does not reverse while it fades out.',
};
quirks.red = quirks.more;
const AFTER =
  'The eye keeps its red pulse. The shield stops and the leg is steady green until everything goes dark.';

function phrasesOf(playable: boolean): Phrase[] {
  const phrases: Phrase[] = SCENES.map(([start, label, mode, , , blend], i) => {
    const cut = blend && playable ? `It cuts in at once instead of blending over ${blend / 1000} s.` : '';
    const differs = playable ? [losses[mode], cut].filter(Boolean).join(' ') : (quirks[mode] ?? '');
    return {
      id: 'phrase' + (i + 1),
      label: String(i + 1).padStart(2, '0') + ' ' + label,
      ...(roles[mode] && { role: roles[mode] }),
      start,
      end: SCENES[i + 1]?.[0] ?? MUSIC_END,
      brief: briefs[mode],
      ...(differs && { differs }),
    };
  });
  phrases.push({
    id: 'after',
    label: 'After the music',
    role: 'Ending',
    start: MUSIC_END,
    end: LIGHTS_OFF,
    brief: AFTER,
    ...(playable && { differs: 'The stopped shield keeps its bands but not the bright head of the chase.' }),
  });
  return phrases;
}

export function productionShow({ playable = false } = {}): Show {
  const show = minuteShow();
  show.name = playable ? '2026 for receivers' : '2026 in Studio';
  show.lengthBeats = 1091;
  show.audio = null;
  const [track] = show.tracks;
  show.tracks = [{ ...track!, name: 'All props', groupId: show.groups.find((g) => g.name === 'All props')!.id }];
  show.clips = SCENES.map((_, i) => ({ ...clipOf(i, playable), trackId: track!.id }));
  show.marks = [
    { id: 'start', beat: 0, label: 'Start' },
    { id: 'sync1', beat: 198, label: '3:18 sync' },
    { id: 'sync2', beat: 310, label: '5:10 big hit' },
    { id: 'sync3', beat: 474, label: '7:54 chaos' },
  ];
  show.cues = { A: 'start', B: 'sync1', C: 'sync2', D: 'sync3' };
  show.music = {
    recording: { id: '0'.repeat(64), name: 'band_show_2026_audio.m4a', durationMs: 490773 },
    moments: [
      { id: 'big', label: 'Big hit', kind: 'hit', keeps: 'time', at: 310000 },
      { id: 'music-end', label: 'Music ends', kind: 'end', keeps: 'time', at: 490773 },
    ],
    phrases: phrasesOf(playable),
    rejected: [],
  };
  return show;
}
