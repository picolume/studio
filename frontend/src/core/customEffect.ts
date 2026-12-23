import { profileLights } from './drawing';
import { EFFECTS } from './effects';
import type { ColorStop, CustomEffect, EffectClock, Hex, LightRange, PropDesign, SequenceStep } from './model';
import type { TempoMap } from './tempo';

/**
 * Custom effects, sampled one light at a time. Every value comes from the time
 * since the clip started, so a direct seek and continuous playback always agree.
 */
export const CUSTOM = 'custom';
export const MAX_STOPS = 16;

type RGB = [number, number, number];
type Moving = NonNullable<CustomEffect['motion']>;
const mod = (a: number, n: number) => ((a % n) + n) % n;
const channels = (hex: Hex): RGB => {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
export const toHex = (rgb: readonly number[]): Hex =>
  '#' + rgb.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');

// ------------------------------------------------------------ color

/** One turn of a looping pattern. The step back to the first color is as long as an average step. */
const turn = (stops: ColorStop[]) => 100 + (stops.length > 1 ? 100 / (stops.length - 1) : 0);

/** The color at a percentage of the pattern. A looping pattern runs past 100 to return to its start. */
export function paletteAt(
  { stops, softness, loop }: Pick<CustomEffect['color'], 'stops' | 'softness' | 'loop'>,
  at: number,
): RGB {
  const first = stops[0]!,
    last = stops.at(-1)!;
  if (stops.length === 1) return channels(first.color);
  let next = stops.findIndex((s) => s.at > at);
  let a: ColorStop, b: ColorStop, from: number, to: number;
  if (next > 0) {
    a = stops[next - 1]!;
    b = stops[next]!;
    from = a.at;
    to = b.at;
  } else {
    if (!loop) return channels((next ? last : first).color);
    if (!next) at += turn(stops);
    a = last;
    b = first;
    from = last.at;
    to = first.at + turn(stops);
  }
  const middle = (from + to) / 2,
    width = ((to - from) * softness) / 100;
  const mix = width ? Math.max(0, Math.min(1, (at - middle) / width + 0.5)) : at < middle ? 0 : 1;
  const x = channels(a.color),
    y = channels(b.color);
  return [0, 1, 2].map((i) => x[i]! + (y[i]! - x[i]!) * mix) as RGB;
}

/** How soft the edges are at this moment. */
export function edgeSoftness({ softness, soften }: CustomEffect['color'], { ms, beats }: EffectMoment) {
  if (!soften) return softness;
  const since = (soften.unit === 'counts' ? beats : ms / 1000) - soften.at;
  const k = since <= 0 ? 0 : soften.for ? Math.min(1, since / soften.for) : 1;
  return softness + (soften.to - softness) * k;
}

const heightCache = new WeakMap<PropDesign, Map<string, (number | null)[] | null>>();
/**
 * How high each light in a part sits, from 0 at the part's lowest light to 1 at
 * its highest. Null when nobody has drawn the prop or the part is level.
 */
export const partHeights = (design: PropDesign | undefined, total: number, offset: number, count: number) =>
  lightHeights(design, total, [{ from: offset + 1, to: offset + count }]);
/** The same for any chosen lights, in travel order. */
export function lightHeights(design: PropDesign | undefined, total: number, chosen: LightRange[]) {
  if (!design) return null;
  const key = total + ':' + chosen.map((r) => r.from + '-' + r.to).join();
  let cache = heightCache.get(design);
  if (!cache) heightCache.set(design, (cache = new Map()));
  let result = cache.get(key);
  if (result === undefined) {
    const drawn = profileLights(design, total);
    const lights = chosen.flatMap(({ from, to }) =>
      Array.from({ length: Math.abs(to - from) + 1 }, (_, i) => drawn[from - 1 + (to < from ? -i : i)] ?? null),
    );
    const ys = lights.flatMap((p) => (p ? [p.y] : []));
    const top = Math.min(...ys),
      bottom = Math.max(...ys);
    // Profile drawings measure down from the top.
    result = bottom - top > 0.01 ? lights.map((p) => p && (bottom - p.y) / (bottom - top)) : null;
    cache.set(key, result);
  }
  return result;
}

// ------------------------------------------------------------ motion

const fades: Record<Moving['fade'], (k: number) => number> = {
  even: (k) => k,
  fast: (k) => k * (2 - k),
  slow: (k) => k * k,
};
/** Level at a number of lights behind the leading light. Null is ahead of the first pass. */
export function trailLevel(m: Moving, behind: number | null) {
  if (behind === null || behind >= m.head + m.trail) return m.rest;
  if (behind < m.head) return m.peak;
  return m.peak + (m.tail - m.peak) * fades[m.fade]((behind - m.head + 1) / m.trail);
}

export interface EffectMoment {
  /** Since the clip started. */
  ms: number;
  beats: number;
}
export const momentAt = (tm: TempoMap, startMs: number, ms: number): EffectMoment => ({
  ms: ms - startMs,
  beats: tm.msToBeat(ms) - tm.msToBeat(startMs),
});
/** The time a custom effect runs on, for a clip or layer that started at startMs. */
export const effectMoment = (effect: CustomEffect, tm: TempoMap, startMs: number, ms: number) =>
  momentAt(tm, effect.follows === 'show' ? 0 : startMs, ms);
const turns = (clock: EffectClock, { ms, beats }: EffectMoment) =>
  Math.max(0, clock.unit === 'counts' ? beats : ms / 1000) / clock.value;

export interface EffectSample {
  /** From the color stops alone. */
  color: RGB;
  /** Lights behind the leading light, or null when no head has reached this one. */
  behind: number | null;
  /** 0-255 from the head and trail. */
  motion: number;
  /** 0-255 for the whole part. */
  brightness: number;
  /** Before the hardware limit. */
  rgb: RGB;
}
export function sampleCustom(
  effect: CustomEffect,
  moment: EffectMoment,
  led: number,
  count: number,
  heights: (number | null)[] | null,
): EffectSample {
  const { color: c, motion: m, brightness: b } = effect;
  let behind: number | null = null;
  if (m) {
    // Whole lights only. The small allowance keeps an exact step time from landing one light late.
    const size = m.over ?? count;
    const step = Math.floor(turns(m.clock, moment) * size + 1e-6);
    let place = m.reverse ? count - 1 - led : led;
    if (m.over && count > 1) place = Math.floor((place * (size - 1)) / (count - 1));
    behind = (step % size) - place;
    if (behind < 0) behind = m.closed || step >= size ? behind + size : null;
  }
  const passed = c.clock ? turns(c.clock, moment) * (c.backward ? -1 : 1) : 0;
  const whole = c.loop ? turn(c.stops) : 100;
  let at: number;
  const height = c.along === 'height' ? heights?.[led] : undefined;
  if (c.along === 'time') at = c.loop ? mod(passed, 1) * whole : Math.min(1, passed) * 100;
  else if (c.along === 'head')
    at = behind === null || !m ? 100 : (100 * behind) / Math.max(1, m.head + m.trail - 1);
  else if (typeof height === 'number') at = (c.clock || c.loop ? mod(height - passed, 1) : height) * whole;
  else {
    // A height nobody has drawn follows the path.
    const size = c.along === 'path' ? (c.size ?? count) : count;
    // Rounded so an exact step time never lands a hard edge one light late.
    const place = Math.round((led - passed * size) * 1e6) / 1e6;
    at = (mod(place, size) / Math.max(1, c.loop ? size : size - 1)) * whole;
  }
  const color = paletteAt(
    { stops: c.stops, softness: edgeSoftness(c, moment), loop: c.loop && c.along !== 'head' },
    at,
  );
  const motion = m ? trailLevel(m, behind) : 255;
  const wave = b.clock ? (1 - Math.cos(turns(b.clock, moment) * 2 * Math.PI)) / 2 : 1;
  const brightness = b.low + (b.high - b.low) * wave;
  const k = (motion * brightness) / 65025;
  return { color, behind, motion, brightness, rgb: [color[0] * k, color[1] * k, color[2] * k] };
}

// ------------------------------------------------------------ starting points

const stop = (at: number, color: Hex, name = ''): ColorStop => ({ at, color, name });
const still = {
  softness: 100,
  size: null,
  loop: false,
  clock: null,
  backward: false,
} satisfies Partial<CustomEffect['color']>;
const full: CustomEffect['brightness'] = { high: 255, low: 255, clock: null };
const travel: Moving = {
  clock: { value: 4, unit: 'counts' },
  reverse: false,
  head: 1,
  trail: 9,
  fade: 'even',
  peak: 255,
  tail: 57,
  rest: 12,
  closed: false,
};

/** Looks to start from. The color is one the volunteer was already using. */
export const customStarts = {
  'Traveling light': (color) => ({
    color: { ...still, stops: [stop(0, color)], along: 'path' },
    motion: { ...travel },
    brightness: full,
  }),
  'Soft ribbon': () => ({
    color: {
      ...still,
      along: 'path',
      stops: [
        stop(0, '#00ff28', 'Green'),
        stop(25, '#5aff00', 'Lime'),
        stop(50, '#7800dc', 'Purple'),
        stop(75, '#be37ff', 'Lavender'),
        stop(100, '#ffffff', 'White'),
      ],
    },
    motion: { ...travel, clock: { value: 4.34, unit: 'seconds' }, closed: true },
    brightness: full,
  }),
  'Color change': (color) => ({
    color: {
      ...still,
      stops: [stop(0, color), stop(100, color === '#7800dc' ? '#ff8200' : '#7800dc')],
      along: 'time',
      clock: { value: 8, unit: 'counts' },
    },
    motion: null,
    brightness: full,
  }),
  'Rising light': (color) => {
    const base = toHex(channels(color).map((v) => v * 0.2));
    return {
      // The first and last colors meet at the crest, which starts at the bottom.
      color: {
        ...still,
        along: 'height',
        stops: [stop(0, '#ffffff', 'Crest'), stop(15, base), stop(80, base), stop(100, '#ffffff', 'Crest')],
        clock: { value: 4, unit: 'counts' },
      },
      motion: null,
      brightness: full,
    };
  },
  'Slow pulse': (color) => ({
    color: { ...still, stops: [stop(0, color)], along: 'path' },
    motion: null,
    brightness: { low: 45, high: 240, clock: { value: 4, unit: 'counts' } },
  }),
  Steady: (color) => ({
    color: { ...still, stops: [stop(0, color)], along: 'path' },
    motion: null,
    brightness: full,
  }),
} satisfies Record<string, (color: Hex) => Omit<CustomEffect, 'name'>>;
export type CustomStart = keyof typeof customStarts;
export const startCustom = (start: CustomStart = 'Traveling light', color: Hex = '#38ceff'): CustomEffect =>
  structuredClone({ name: start, ...customStarts[start](color) });

// ------------------------------------------------------------ describing

type Light = Pick<SequenceStep, 'effect' | 'params' | 'custom'>;
export const effectName = ({ effect, custom }: Light) => custom?.name ?? EFFECTS[effect]?.name ?? effect;
/** One color to stand for a step on a timeline. */
export const lightColor = ({ params, custom }: Light, otherwise = '#af80ff') =>
  custom?.color.stops[0]!.color ?? String(params.color ?? otherwise);

export const levelPercent = (level: number) => Math.round((level * 1000) / 255) / 10;
export const percentLevel = (percent: number) => Math.round((percent * 255) / 100);
const plural = (n: number, what: string) => n + ' ' + what + (n === 1 ? '' : 's');
export const describeClock = ({ value, unit }: EffectClock) =>
  +value.toFixed(3) + ' ' + (value === 1 ? unit.slice(0, -1) : unit);
/** The time between lights for a head on this many of them. */
export function describeStep({ value, unit }: EffectClock, count: number) {
  return unit === 'seconds'
    ? +((value * 1000) / count).toFixed(1) + ' ms per light'
    : +(value / count).toFixed(3) + ' counts per light';
}

export const alongNames: Record<CustomEffect['color']['along'], string> = {
  path: 'along the path',
  height: 'by height',
  time: 'over time',
  head: 'on the moving head',
};
/** Each control in words, so two versions can be compared without reading every field. */
function facts({ color: c, motion: m, brightness: b, follows }: CustomEffect): Record<string, string> {
  const moves = c.along === 'path' || c.along === 'height';
  return {
    Colors: c.stops.map((s) => (s.name || s.color.toUpperCase()) + ' ' + s.color + ' at ' + s.at + '%').join(', '),
    'Color placement': alongNames[c.along],
    'Color edges':
      c.softness +
      '% soft' +
      (c.soften
        ? ', then ' +
          c.soften.to +
          '% after ' +
          describeClock({ value: c.soften.at, unit: c.soften.unit }) +
          ', over ' +
          describeClock({ value: c.soften.for, unit: c.soften.unit })
        : ''),
    'Pattern length': c.along !== 'path' || c.size === null ? 'whole part' : plural(c.size, 'light'),
    'Last color': c.along === 'head' || !c.loop ? 'stops' : 'returns to the first',
    'Color timing':
      !c.clock || c.along === 'head'
        ? 'still'
        : describeClock(c.clock) + (moves ? (c.backward ? ' toward the start' : ' toward the end') : ''),
    Motion: m ? 'moving head' : 'whole part',
    ...(m && {
      Lap: describeClock(m.clock),
      Direction: m.reverse ? 'end to start' : 'start to end',
      'Head width': plural(m.head, 'light'),
      Trail: plural(m.trail, 'light') + ' behind the head',
      'Trail fade': m.fade,
      'Head level': levelPercent(m.peak) + '%',
      'End of trail': levelPercent(m.tail) + '%',
      'Other lights': levelPercent(m.rest) + '%',
      Path: m.closed ? 'closed loop' : 'open',
      'Keeps level with': m.over ? 'a run of ' + plural(m.over, 'light') : 'nothing else',
    }),
    Brightness: b.clock
      ? levelPercent(b.low) + '–' + levelPercent(b.high) + '%, every ' + describeClock(b.clock)
      : levelPercent(b.high) + '%',
    Clock: follows === 'show' ? 'runs through the show' : 'starts with the clip',
  };
}
/** One light in words, in the order its values apply. */
export function describeSample({ motion: m }: CustomEffect, s: EffectSample): string[] {
  const out = ['color ' + toHex(s.color).toUpperCase()];
  if (m) {
    const place =
      s.behind === null || s.behind >= m.head + m.trail
        ? 'away from the head'
        : s.behind < m.head
          ? 'on the head'
          : s.behind - m.head + 1 + ' behind the head';
    out.push(place + ' ' + levelPercent(s.motion) + '%');
  }
  return [...out, 'brightness ' + levelPercent(s.brightness) + '%'];
}
export function customChanges(before: CustomEffect, after: CustomEffect): string[] {
  const a = facts(before),
    b = facts(after);
  return Object.keys({ ...a, ...b }).flatMap((key) => {
    if (a[key] === b[key] || a[key] === undefined || b[key] === undefined) return [];
    return [key === 'Colors' ? 'Colors edited' : key + ': ' + a[key] + ' → ' + b[key]];
  });
}
/** A drawing or wiring change that swaps the ends of the strip changes this look. */
export const customDirectional = ({ color, motion }: CustomEffect) =>
  !!motion || (color.stops.length > 1 && color.along === 'path');
