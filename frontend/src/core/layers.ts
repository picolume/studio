import { effectName, startCustom } from './customEffect';
import { newId } from './ids';
import type {
  Beat,
  Clip,
  EffectClock,
  LayerMode,
  LightLayer,
  LightRange,
  SequenceStep,
  StripSegment,
} from './model';
import type { TempoMap } from './tempo';

/** Layers over chosen lights, and the lights a prop keeps dark. */
export const MAX_LAYERS = 16;
type RGB = [number, number, number];

// ------------------------------------------------------------ choosing lights

/**
 * Reads "83–89, 100". A stretch written high to low travels toward lower numbers.
 * Null when the text is not a list of separate lights within the strip.
 */
export function parseLights(text: string, max: number): LightRange[] | null {
  const out: LightRange[] = [];
  for (const raw of text.split(',')) {
    if (!raw.trim()) continue;
    const m = /^\s*(\d+)\s*(?:[-–—]\s*(\d+)\s*)?$/.exec(raw);
    if (!m) return null;
    out.push({ from: +m[1]!, to: +(m[2] ?? m[1]!) });
  }
  return separate(out) && out.every((r) => Math.min(r.from, r.to) >= 1 && Math.max(r.from, r.to) <= max)
    ? out
    : null;
}
export const formatLights = (lights: LightRange[]) =>
  lights.map((r) => (r.from === r.to ? '' + r.from : r.from + '–' + r.to)).join(', ');
export const countLights = (lights: LightRange[]) => lights.reduce((n, r) => n + Math.abs(r.to - r.from) + 1, 0);
export function separate(lights: LightRange[]) {
  const spans = lights.map((r) => [Math.min(r.from, r.to), Math.max(r.from, r.to)] as const);
  spans.sort((a, b) => a[0] - b[0]);
  return spans.every((s, i) => !i || s[0] > spans[i - 1]![1]);
}
/** Joins sorted addresses into stretches. */
export function toRanges(addresses: readonly number[]): LightRange[] {
  const out: LightRange[] = [];
  for (const n of addresses) {
    const last = out.at(-1);
    if (last && last.to === n - 1) last.to = n;
    else out.push({ from: n, to: n });
  }
  return out;
}

/** Drops lights past the end of a shorter strip. */
export const withinStrip = (lights: LightRange[], leds: number) =>
  lights.flatMap(({ from, to }) =>
    Math.min(from, to) > leds ? [] : [{ from: Math.min(from, leds), to: Math.min(to, leds) }],
  );

const placeCache = new WeakMap<LightRange[], Map<number, number>>();
/** Each chosen light, counted from zero at the data input, with its place in travel order. */
export function lightPlaces(lights: LightRange[]): ReadonlyMap<number, number> {
  let places = placeCache.get(lights);
  if (!places) {
    places = new Map();
    for (const { from, to } of lights) {
      const step = from > to ? -1 : 1;
      for (let n = from; n !== to + step; n += step) places.set(n - 1, places.size);
    }
    placeCache.set(lights, places);
  }
  return places;
}

// ------------------------------------------------------------ combining

/**
 * Lays one light over another. Level is how bright the layer is by itself,
 * from 0 to 1, which is all that a brightness layer contributes.
 */
export function combine(mode: LayerMode, amount: number, below: RGB, own: RGB, level: number): RGB {
  const k = amount / 100;
  switch (mode) {
    case 'replace':
      return own;
    case 'mix':
      return below.map((v, i) => v + (own[i]! - v) * k) as RGB;
    case 'scale':
      return below.map((v) => v * (1 - k * (1 - level))) as RGB;
    case 'add':
      return below.map((v, i) => Math.min(255, v + own[i]! * k)) as RGB;
  }
}
export const layerModes: Record<LayerMode, { name: string; about: string }> = {
  replace: { name: 'Replace', about: 'These lights show only this layer. Black makes them dark.' },
  mix: { name: 'Mix', about: 'Shares each color with what is below.' },
  scale: {
    name: 'Scale brightness',
    about: 'Keeps the color below and dims it. This layer’s own color is ignored.',
  },
  add: { name: 'Add light', about: 'Adds to the color below. Full channels lose detail.' },
};

// ------------------------------------------------------------ timing

export const clockMs = ({ value, unit }: EffectClock, start: Beat, tm: TempoMap) =>
  unit === 'counts' ? tm.beatToMs(start + value) - tm.beatToMs(start) : value * 1000;
/** When a layer shows. Null runs for as long as its clip does. */
export function layerSpan({ at, for: length, unit }: LightLayer, start: Beat, tm: TempoMap) {
  const startMs = tm.beatToMs(start) + clockMs({ value: at, unit }, start, tm);
  const endMs = length === null ? null : tm.beatToMs(start) + clockMs({ value: at + length, unit }, start, tm);
  return { startMs, endMs };
}

const tidy = (n: number) => Math.round(n * 1e6) / 1e6;
/** A look whose time has passed becomes the one the part starts with. */
function retimePart(part: StripSegment, from: Beat, to: Beat, tm: TempoMap): StripSegment {
  if (!part.later) return part;
  const { later, ...rest } = part;
  const seconds = (tm.beatToMs(to) - tm.beatToMs(from)) / 1000;
  const moved = later.map((change) => {
    const { value, unit } = change.at;
    return { ...change, at: { value: tidy(value - (unit === 'counts' ? to - from : seconds)), unit } };
  });
  const order = (change: (typeof moved)[number]) => clockMs(change.at, to, tm);
  const passed = moved.filter((c) => c.at.value < 0.001).sort((a, b) => order(a) - order(b));
  const left = moved.filter((c) => c.at.value >= 0.001);
  const { name, leds } = rest;
  const { at: _, ...current } = passed.at(-1) ?? { at: null };
  return {
    ...(passed.length ? { name, leds, ...(current as Omit<StripSegment, 'name' | 'leds'>) } : rest),
    ...(left.length && { later: left }),
  };
}
/** Keeps timed layers and part changes on the same moment of the music when their clip starts somewhere else. */
export function retimeLayers<T extends SequenceStep>(step: T, from: Beat, to: Beat, tm: TempoMap): T {
  if (step.segments?.some((p) => p.later))
    step = { ...step, segments: step.segments.map((p) => retimePart(p, from, to, tm)) };
  if (!step.layers) return step;
  const layers = step.layers.flatMap((layer): LightLayer[] => {
    // A layer without an end belongs to the clip and starts over with it.
    if (!layer.at && layer.for === null) return [layer];
    const by = layer.unit === 'counts' ? to - from : (tm.beatToMs(to) - tm.beatToMs(from)) / 1000;
    const at = tidy(layer.at - by);
    if (at >= 0) return [{ ...layer, at }];
    if (layer.for === null) return [{ ...layer, at: 0 }];
    const left = tidy(layer.for + at);
    return left < 0.001 ? [] : [{ ...layer, at: 0, for: left }];
  });
  return { ...step, layers };
}
/** The later piece of a divided clip. Its entry blend already happened. */
export function laterPiece(clip: Clip, start: Beat, tm: TempoMap): Clip {
  const { blend: _, ...rest } = retimeLayers(clip, clip.start, start, tm);
  return { ...rest, params: { ...clip.params }, start, length: clip.start + clip.length - start };
}

// ------------------------------------------------------------ making and describing

export const newLayer = (name: string, lights: LightRange[], color = '#ff8200'): LightLayer => ({
  id: newId('layer'),
  name,
  lights,
  mode: 'replace',
  amount: 100,
  at: 0,
  for: null,
  unit: 'counts',
  effect: 'custom',
  params: {},
  custom: startCustom('Steady', color),
});
export const activeLayers = (step: SequenceStep) => step.layers?.filter((l) => !l.off) ?? [];
export const lookName = (step: SequenceStep) => (step.segments ? 'the split strip' : '“' + effectName(step) + '”');
export const blendNames = { cross: 'Crossfade', black: 'Fade through black' } as const;
