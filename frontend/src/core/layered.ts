import { MAX_KEYS, keySpeed, keyWidth } from './animation';
import { CUSTOM, lightHeights, partHeights } from './customEffect';
import { activeLayers, clockMs, countLights, layerSpan } from './layers';
import { curves } from './model';
import type {
  Clip,
  CustomEffect,
  HardwareProfile,
  LayerMode,
  LightKey,
  LightRange,
  ParamValue,
  StripSegment,
} from './model';
import { partPhases } from './parts';
import { FIELD_WIPE_BANDS, bandColor } from './spatial';
import type { TempoMap } from './tempo';

/**
 * Show format V7, for everything a V5 event cannot say: custom effects, layers,
 * blends, parts with their own clocks and lights that stay dark.
 *
 * It stores what render.ts draws from, not finished frames. The receiver works out
 * the same picture for any time in LayeredShow.h, which also checks every limit here.
 */
export const LAYERED_FORMAT = 7;
/** The first receiver that plays it. */
export const LAYERED_FIRMWARE = '0.4.0';
export const LAYERED_MAX_EVENTS = 2048;
export const LAYERED_MAX_BYTES = 96 * 1024;
const NONE = 0xffff;
/** Heights are places in a pattern of 256 steps, each with 18 fractional bits. */
const TURN = 256 * 2 ** 18;
const sizes = {
  directory: 40,
  tempos: 32,
  clips: 64,
  spans: 24,
  layers: 32,
  customs: 64,
  darks: 32,
  heightSets: 8,
  looks: 20,
  stops: 4,
  ranges: 4,
  heights: 4,
  keys: 10,
};
type List = Exclude<keyof typeof sizes, 'directory'>;
/** In file order. */
const lists: List[] = [
  'tempos',
  'clips',
  'spans',
  'layers',
  'customs',
  'darks',
  'heightSets',
  'looks',
  'stops',
  'ranges',
  'heights',
  'keys',
];

/** The receiver's numbers for effects. */
export const effectCodes: Record<string, number> = {
  off: 0,
  solid: 1,
  flash: 2,
  strobe: 3,
  rainbow: 4,
  rainbowHold: 5,
  chase: 6,
  wipe: 9,
  scanner: 10,
  meteor: 11,
  fire: 12,
  heartbeat: 13,
  glitch: 14,
  energy: 15,
  sparkle: 16,
  breathe: 17,
  alternate: 18,
};
const BEAT_PULSE = 19;
export const byte = (v: number) => Math.max(0, Math.min(255, v));

/** Clips that share everything but their props are stored once for each set of props. */
export interface LayeredClip {
  clip: Clip;
  /** Position of the track from the top. */
  lane: number;
  targets: {
    prop: number;
    profile?: HardwareProfile;
    /** For looks that move across the field. */ band?: number;
  }[];
}
export interface LayeredResult {
  /** Everything between the prop table and the remote cues, with an empty checksum. */
  body: Uint8Array;
  events: number;
  keys: number;
  perClip: Record<string, number>;
  /** What plays when, so two files can be compared by time. */
  outline: { startMs: number; durationMs: number; props: number[]; look: string }[];
}

type Write = (view: DataView, at: number) => void;
type Light = {
  effect: string;
  params: Record<string, ParamValue>;
  keys?: LightKey[];
  custom?: CustomEffect;
};
const rgb = (v: unknown, otherwise: string) => parseInt((typeof v === 'string' ? v : otherwise).slice(1), 16);
const number = (v: unknown, otherwise: number) => (typeof v === 'number' && Number.isFinite(v) ? v : otherwise);
const modes: LayerMode[] = ['replace', 'mix', 'scale', 'add'];

export function encodeLayered(
  clips: LayeredClip[],
  profiles: HardwareProfile[],
  props: Map<string, number[]>,
  tm: TempoMap,
  lengthBeats: number,
): LayeredResult {
  const records = Object.fromEntries(lists.map((l) => [l, [] as Write[]])) as Record<List, Write[]>;
  const known = new Map<string, number>();
  /** Adds records unless the same ones are already there. Returns the place of the first. */
  const share = (list: List, key: unknown, make: () => Write[]) => {
    const text = list + JSON.stringify(key);
    let at = known.get(text);
    if (at === undefined) {
      at = records[list].length;
      records[list].push(...make());
      known.set(text, at);
    }
    return at;
  };
  const u16 = (v: DataView, at: number, ...n: number[]) => n.forEach((x, i) => v.setUint16(at + 2 * i, x, true));
  const u32 = (v: DataView, at: number, ...n: number[]) => n.forEach((x, i) => v.setUint32(at + 4 * i, x, true));
  const f64 = (v: DataView, at: number, ...n: number[]) => n.forEach((x, i) => v.setFloat64(at + 8 * i, x, true));
  const u8 = (v: DataView, at: number, ...n: number[]) => n.forEach((x, i) => v.setUint8(at + i, x));
  const mask = (ids: number[]) => {
    const words = Array<number>(7).fill(0);
    for (const id of ids) words[(id - 1) >> 5] = (words[(id - 1) >> 5]! | (1 << ((id - 1) % 32))) >>> 0;
    return words;
  };

  for (const { startBeat, bpm, beatsPerMeasure } of tm.segments())
    records.tempos.push((v, at) => f64(v, at, tm.beatToMs(startBeat), startBeat, 60000 / bpm, beatsPerMeasure));

  const ranges = (lights: LightRange[]) =>
    lights.length
      ? share(
          'ranges',
          lights.map((r) => [r.from, r.to]),
          () => lights.map((r) => (v, at) => u16(v, at, r.from, r.to)),
        )
      : 0;
  const heightSet = (values: (number | null)[]) => {
    const whole = values.map((h) => (h === null ? 0xffffffff : Math.round(h * TURN)));
    const first = share('heights', whole, () => whole.map((n) => (v, at) => u32(v, at, n)));
    return share('heightSets', [first, whole.length], () => [(v, at) => u32(v, at, first, whole.length)]);
  };
  function custom(e: CustomEffect) {
    const { color: c, motion: m, brightness: b } = e;
    const stops = c.stops.map((s) => s.at * 2 ** 24 + rgb(s.color, '#000000'));
    const firstStop = share('stops', stops, () => stops.map((n) => (v, at) => u32(v, at, n)));
    const flags = [
      c.loop,
      c.backward,
      c.soften,
      e.follows === 'show',
      c.clock?.unit === 'counts',
      m?.clock.unit === 'counts',
      b.clock?.unit === 'counts',
      c.soften?.unit === 'counts',
      m,
      m?.reverse,
      m?.closed,
    ].reduce<number>((n, on, i) => (on ? n | (1 << i) : n), 0);
    const clocks = [
      c.clock?.value ?? 0,
      m?.clock.value ?? 0,
      b.clock?.value ?? 0,
      c.soften?.at ?? 0,
      c.soften?.for ?? 0,
    ];
    const words = [firstStop, c.size ?? 0, m?.head ?? 0, m?.trail ?? 0, m?.over ?? 0, flags];
    const bytes = [
      stops.length,
      ['path', 'height', 'time', 'head'].indexOf(c.along),
      c.softness,
      c.soften?.to ?? 0,
      m?.peak ?? 0,
      m?.tail ?? 0,
      m?.rest ?? 0,
      b.high,
      // Without a clock the effect stays at its high level.
      b.clock ? b.low : b.high,
      m ? ['even', 'fast', 'slow'].indexOf(m.fade) : 0,
    ];
    return share('customs', [clocks, words, bytes], () => [
      (v, at) => {
        f64(v, at, ...clocks);
        u16(v, at + 40, ...words);
        u8(v, at + 52, ...bytes);
      },
    ]);
  }
  /** Returns the place of a look and a text that only changes when the look does. */
  function look({ effect, params: p, keys = [], custom: own }: Light, heights: (number | null)[] | null) {
    const native = !own;
    const colors = native ? [rgb(p.color, '#ffffff'), rgb(p.color2, '#000000')] : [0, 0];
    const firstKey = keys.length
      ? share(
          'keys',
          keys.map(({ at, brightness, color, speed, width, curve }) => [
            at,
            brightness,
            color,
            speed,
            width,
            curve,
          ]),
          () =>
            keys.map((k) => (v, at) => {
              const n = rgb(k.color, '#000000');
              u16(v, at, 0);
              u8(
                v,
                at + 2,
                k.at,
                k.brightness,
                n >> 16,
                (n >> 8) & 255,
                n & 255,
                keySpeed(k),
                keyWidth(k),
                curves.indexOf(k.curve),
              );
            }),
        )
      : 0;
    const words = [own ? custom(own) : NONE, heights ? heightSet(heights) : NONE, firstKey];
    const speed = number(p.speed, 1);
    const code = effect === 'beatPulse' ? BEAT_PULSE : effectCodes[effect];
    if (native && code === undefined) throw Error('Unknown effect ' + effect);
    const bytes = native
      ? [
          code!,
          byte((speed > 0 ? speed : 1) * 50),
          byte(number(p.width, 0) * 255),
          Number(p.reverse === true),
          keys.length,
        ]
      : [0, 0, 0, 0, 0];
    const key = [colors, words, bytes.map(Math.floor)];
    return {
      at: share('looks', key, () => [
        (v, at) => {
          u32(v, at, ...colors);
          u16(v, at + 8, ...words);
          u8(v, at + 14, ...bytes);
        },
      ]),
      key,
    };
  }
  const tall = (l: Light) => l.effect === CUSTOM && l.custom?.color.along === 'height';

  const outline: LayeredResult['outline'] = [];
  const perClip: Record<string, number> = {};
  for (const { clip, lane, targets } of clips) {
    const span = {
      startMs: tm.beatToMs(clip.start),
      endMs: tm.beatToMs(Math.min(clip.start + clip.length, lengthBeats)),
    };
    if (span.endMs <= span.startMs) continue;
    const layers = activeLayers(clip)
      .map((layer) => ({ layer, ...layerSpan(layer, clip.start, tm) }))
      .filter((l) => l.startMs < span.endMs);
    const parts: StripSegment[] = clip.segments ?? [{ ...clip, name: '', leds: 0 }];
    const phases = parts.map((p) => partPhases(p, clip, span, tm));
    // A height depends on the prop's drawing, so each kind of prop gets its own copy.
    const byHeight = [...phases.flat().map((p) => p.look), ...layers.map((l) => l.layer)].some(tall);
    const sets = new Map<string, LayeredClip['targets']>();
    for (const t of targets) {
      const key = [t.band ?? '', byHeight ? t.profile?.id : ''].join();
      sets.set(key, [...(sets.get(key) ?? []), t]);
    }
    for (const set of sets.values()) {
      const { profile, band = 0 } = set[0]!;
      const total = profile?.ledCount ?? 0;
      const seen: unknown[] = [];
      const firstSpan = records.spans.length;
      const addSpan = (
        light: Light,
        heights: (number | null)[] | null,
        startMs: number,
        endMs: number,
        offset: number,
        count: number,
      ) => {
        const l = look(light, heights);
        seen.push([startMs, endMs, offset, count, l.key]);
        records.spans.push((v, at) => {
          f64(v, at, startMs, endMs);
          u16(v, at + 16, offset, count, l.at);
        });
      };
      const solid = (color: string): Light => ({ effect: 'solid', params: { color } });
      if (clip.effect === 'fieldWipe' && !clip.segments) {
        const cross = tm.beatToMs(
          clip.start + ((band + 0.5) / FIELD_WIPE_BANDS) * (tm.msToBeat(span.endMs) - clip.start),
        );
        addSpan(solid(String(clip.params.color2 ?? '#000000')), null, span.startMs, span.endMs, 0, 0);
        addSpan(solid(String(clip.params.color ?? '#ffffff')), null, cross, span.endMs, 0, 0);
      } else if (clip.effect === 'prism' && !clip.segments)
        addSpan(
          solid(bandColor(String(clip.params.color), String(clip.params.color2), band)),
          null,
          span.startMs,
          span.endMs,
          0,
          0,
        );
      else {
        let offset = 0;
        parts.forEach(({ leds }, i) => {
          for (const p of phases[i]!) {
            // Another look starts at the same moment, so this one never shows.
            if (p.endMs <= p.startMs) continue;
            addSpan(
              p.look,
              tall(p.look) ? partHeights(profile?.design, total, offset, leds || total) : null,
              p.startMs,
              p.endMs,
              offset,
              leds,
            );
          }
          offset += leds;
        });
      }
      const firstLayer = records.layers.length;
      for (const { layer, startMs, endMs } of layers) {
        const whole = !layer.lights.length;
        const heights = !tall(layer)
          ? null
          : whole
            ? partHeights(profile?.design, total, 0, total)
            : lightHeights(profile?.design, total, layer.lights);
        const l = look(layer, heights);
        const from = ranges(layer.lights);
        const size = countLights(layer.lights);
        const mode = modes.indexOf(layer.mode);
        const lasts = [startMs, endMs ?? span.endMs];
        seen.push([lasts, layer.lights.map((r) => [r.from, r.to]), mode, layer.amount, endMs === null, l.key]);
        records.layers.push((v, at) => {
          f64(v, at, ...lasts);
          u16(v, at + 16, from, layer.lights.length, size, l.at);
          u8(v, at + 24, mode, layer.amount, Number(endMs === null));
        });
      }
      const { blend } = clip;
      const blendMs = blend ? clockMs(blend.length, clip.start, tm) : 0;
      const kind = blend ? (blend.kind === 'cross' ? 1 : 2) : 0;
      const ids = set.map((t) => t.prop).sort((a, b) => a - b);
      const counts = [records.spans.length - firstSpan, records.layers.length - firstLayer] as const;
      records.clips.push((v, at) => {
        f64(v, at, span.startMs, span.endMs, blendMs);
        u32(v, at + 24, ...mask(ids));
        u16(v, at + 52, lane);
        u8(v, at + 54, kind, Number(!!blend?.hold));
        u16(v, at + 56, firstSpan, counts[0], firstLayer, counts[1]);
      });
      perClip[clip.id] = (perClip[clip.id] ?? 0) + counts[0] + counts[1];
      const startMs = Math.round(span.startMs);
      outline.push({
        startMs,
        durationMs: Math.max(1, Math.round(span.endMs) - startMs),
        props: ids,
        look: checksum(new TextEncoder().encode(JSON.stringify([seen, kind, blendMs, !!blend?.hold]))).toString(
          16,
        ),
      });
    }
  }
  for (const p of profiles) {
    const ids = props.get(p.id) ?? [];
    if (!p.dark?.length || !ids.length) continue;
    const first = ranges(p.dark),
      count = p.dark.length;
    records.darks.push((v, at) => {
      u32(v, at, ...mask(ids));
      u16(v, at + 28, first, count);
    });
  }

  const length = lists.reduce((n, l) => n + sizes[l] * records[l].length, sizes.directory);
  const body = new Uint8Array(Math.ceil(length / 8) * 8);
  const view = new DataView(body.buffer);
  u32(view, 0, body.length);
  const count = (l: List) => records[l].length;
  const counts = (
    [
      'tempos',
      'clips',
      'spans',
      'layers',
      'customs',
      'darks',
      'looks',
      'stops',
      'ranges',
      'heightSets',
      'keys',
    ] as const
  ).map(count);
  u16(view, 8, ...counts);
  u32(view, 32, count('heights'));
  let at = sizes.directory;
  for (const l of lists)
    for (const write of records[l]) {
      write(view, at);
      at += sizes[l];
    }
  return {
    body,
    events: count('spans') + count('layers'),
    keys: count('keys'),
    perClip,
    outline,
    // A count that does not fit its field would wrap. The limits below stop that show first.
    ...(counts.some((n) => n > 0xffff) && { events: Infinity }),
  };
}
/** Why receivers would refuse a file, in words. */
export function layeredLimit({ body, events, keys }: LayeredResult) {
  if (events > LAYERED_MAX_EVENTS)
    return {
      code: 'event-limit',
      message: `The show needs ${events} events. Receivers play at most ${LAYERED_MAX_EVENTS.toLocaleString('en-US')}.`,
    };
  if (keys > MAX_KEYS)
    return { code: 'key-limit', message: `Show uses ${keys} keyframes. Receivers support up to ${MAX_KEYS}.` };
  if (body.length > LAYERED_MAX_BYTES)
    return {
      code: 'event-limit',
      message: `The lighting takes ${Math.ceil(body.length / 1024)} KB. Receivers hold at most ${LAYERED_MAX_BYTES / 1024} KB.`,
    };
  return null;
}

/** FNV-1a, as the receiver counts it. */
export function checksum(...parts: Uint8Array[]) {
  let h = 2166136261;
  for (const part of parts) for (const b of part) h = Math.imul(h ^ b, 16777619);
  return h >>> 0;
}
export function toBase64(bytes: Uint8Array) {
  let text = '';
  for (let i = 0; i < bytes.length; i += 8192) text += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(text);
}
export const fromBase64 = (text: string) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
