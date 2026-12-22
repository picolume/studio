import type { Clip, FieldPoint, Id, LightLayer, LightRange, PropDesign, Show } from './model';
import {
  describeSample,
  effectMoment,
  effectName,
  levelPercent,
  lightHeights,
  partHeights,
  sampleCustom,
} from './customEffect';
import { activeLayers, clockMs, combine, countLights, layerModes, layerSpan, lightPlaces } from './layers';
import { positionAt } from './drill';
import { phaseAt } from './parts';
import { isSweepDirection, bandOf, bandColor, FIELD_WIPE_BANDS } from './spatial';
import type { TempoMap } from './tempo';
import { keyAt } from './animation';

/**
 * Preview renderer: the color of every LED at a moment in time.
 *
 * These are approximations of the firmware effects. The plan is to replace
 * them with the firmware's own effect code compiled to WebAssembly so the
 * preview matches hardware exactly; keep this module's interface stable.
 */

export type RGB = [number, number, number];
const OFF: RGB = [0, 0, 0];

const rgbCache = new Map<string, RGB>();
export function hexToRgb(h: unknown): RGB {
  const key = typeof h === 'string' ? h : '#ffffff';
  let c = rgbCache.get(key);
  if (!c) {
    const n = parseInt(key.slice(1), 16) || 0;
    c = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
    rgbCache.set(key, c);
  }
  return c;
}
const scale = (c: RGB, k: number): RGB => [c[0] * k, c[1] * k, c[2] * k];
const lerp = (a: RGB, b: RGB, k: number): RGB => [
  a[0] + (b[0] - a[0]) * k,
  a[1] + (b[1] - a[1]) * k,
  a[2] + (b[2] - a[2]) * k,
];
function hsv(h: number, s: number, v: number): RGB {
  const i = Math.floor(h * 6),
    f = h * 6 - i,
    p = v * (1 - s),
    q = v * (1 - f * s),
    t = v * (1 - (1 - f) * s);
  const r = (
    [
      [v, t, p],
      [q, v, p],
      [p, v, t],
      [p, q, v],
      [t, p, v],
      [v, p, q],
    ] as const
  )[((i % 6) + 6) % 6]!;
  return [r[0] * 255, r[1] * 255, r[2] * 255];
}
function hash(a: number, b: number): number {
  let h = (Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}
const n = (v: unknown, d: number) => (typeof v === 'number' ? v : d);

export interface ClipTiming {
  startMs: number;
  endMs: number;
}

/** Color of one LED for a clip at time tMs. */
export function evalClip(
  clip: Clip,
  timing: ClipTiming,
  tm: TempoMap,
  tMs: number,
  led: number,
  count: number,
  seed: number,
  pos: FieldPoint,
  design?: PropDesign,
): RGB {
  // A layer keeps its own times, so only a part of a split strip moves the clock.
  let { effect, params: P, keys, custom } = clip;
  const total = count,
    address = led;
  if (clip.segments) {
    // The field samples physical addresses. Run each effect in its own local coordinates.
    for (const part of clip.segments) {
      if (led < part.leds) {
        const phase = phaseAt(part, clip, timing, tm, tMs);
        ({ effect, params: P, keys, custom } = phase.look);
        timing = phase;
        count = part.leds;
        break;
      }
      led -= part.leds;
    }
    if (effect === 'segments') return OFF;
  }
  if (custom)
    return sampleCustom(
      custom,
      effectMoment(custom, tm, timing.startMs, tMs),
      led,
      count,
      custom.color.along === 'height' ? partHeights(design, total, address - led, count) : null,
    ).rgb;
  const lt = tMs - timing.startMs;
  const dur = Math.max(1, timing.endMs - timing.startMs);
  const key = keys && keyAt(keys, Math.max(0, Math.min(100, (100 * lt) / dur)));
  const col = key?.rgb ?? hexToRgb(P.color);
  const speed = key?.averageSpeed ?? (Math.floor(Math.min(5.1, n(P.speed, 1)) * 50) / 50 || 1);
  const width = key?.width ?? Math.floor(n(P.width, 0) * 255) / 255;
  const phase = ((lt * speed) / 1000) % 1;
  const rgb = sample();
  return key && key.brightness < 100 ? scale(rgb, key.brightness / 100) : rgb;
  function sample(): RGB {
    switch (effect) {
      case 'solid':
        return col;
      case 'flash':
        return lt % 500 < 50 ? [255, 255, 255] : OFF;
      case 'strobe':
        return Math.floor(lt / 33) % 2 === 0 ? col : OFF;
      case 'breathe':
        return scale(col, (Math.sin((lt / 1000) * speed * Math.PI) + 1) / 2);
      case 'heartbeat': {
        const t = (lt % 1000) / 1000;
        return scale(
          col,
          t < 0.15
            ? Math.sin((t * Math.PI) / 0.15)
            : t > 0.25 && t < 0.45
              ? 0.6 * Math.sin(((t - 0.25) * Math.PI) / 0.2)
              : 0,
        );
      }
      case 'alternate':
        return led % 2 === 0 ? col : hexToRgb(P.color2);
      case 'chase': {
        const center = Math.floor((P.reverse ? 1 - phase : phase) * count);
        return Math.abs(led - center) < Math.max(1, Math.floor(count * (width || 0.1))) ? col : OFF;
      }
      case 'wipe':
        return (P.reverse ? count - 1 - led : led) < Math.floor((count * lt) / dur) ? col : OFF;
      case 'scanner': {
        const center = Math.floor((Math.sin((lt / 1000) * speed) + 1) * 0.5 * (count - 1));
        return scale(col, Math.max(0, 1 - Math.abs(led - center) / Math.max(2, (width || 0.1) * 50)));
      }
      case 'meteor': {
        const tail = Math.max(1, Math.floor(count * (width || 0.33)));
        const dist = Math.floor(phase * count) - (P.reverse ? count - 1 - led : led);
        return dist >= 0 && dist < tail ? scale(col, 1 - dist / tail) : OFF;
      }
      case 'rainbow':
        return hsv((led / count + (lt * speed) / 2000) % 1, 1, 1);
      case 'rainbowHold':
        return hsv(led / count, 1, 1);
      case 'energy': {
        const t = lt / 500;
        return lerp(col, hexToRgb(P.color2), (Math.sin(led * 0.2 + t) + Math.sin(led * 0.3 - 1.5 * t) + 2) / 4);
      }
      case 'sparkle':
        return hash(seed * 131 + led, Math.floor(lt / 50)) < 0.09 ? [255, 255, 255] : scale(col, 0.2);
      case 'glitch':
        return hash(0, Math.floor(lt / 50)) < 0.2 ? hexToRgb(P.color2) : col;
      case 'fire': {
        const r = hash(seed * 97 + led, Math.floor(lt / 80));
        return [255, r > 0.8 ? 255 : r > 0.5 ? 80 : 0, 0];
      }
      case 'beatPulse': {
        const b = tm.msToBeat(tMs),
          hit = clip.start + Math.floor(b - clip.start + 1e-6);
        if (b - hit >= 0.27) return OFF;
        return scale(col, Math.abs(tm.position(hit).count - 1) < 1e-6 ? 1 : 0.55);
      }
      case 'prism':
      case 'fieldWipe': {
        const dir = isSweepDirection(P.direction) ? P.direction : 'lr';
        const band = bandOf(dir, pos);
        if (effect === 'prism') return hexToRgb(bandColor(String(P.color), String(P.color2), band));
        const cross = clip.start + ((band + 0.5) / FIELD_WIPE_BANDS) * (tm.msToBeat(timing.endMs) - clip.start);
        return tMs >= tm.beatToMs(cross) ? col : hexToRgb(P.color2);
      }
    }
    return OFF;
  }
}

export interface FrameContext {
  show: Show;
  tm: TempoMap;
  tMs: number;
  /** Clip timing cache keyed by clip id. */
  timings: Map<Id, ClipTiming>;
  /** Track ids that are audible (mute/solo applied). */
  audible: Set<Id>;
  groupMembers: Map<Id, Set<Id>>;
  clipsByTrack: Map<Id, Clip[]>;
  view?: LayerView | null;
}

export function buildFrameContext(show: Show, tm: TempoMap, tMs: number, view?: LayerView | null): FrameContext {
  const timings = new Map<Id, ClipTiming>();
  for (const c of show.clips)
    timings.set(c.id, {
      startMs: tm.beatToMs(c.start),
      endMs: tm.beatToMs(Math.min(c.start + c.length, show.lengthBeats)),
    });
  const anySolo = show.tracks.some((t) => t.solo);
  const audible = new Set(show.tracks.filter((t) => (anySolo ? t.solo : !t.mute)).map((t) => t.id));
  const groupMembers = new Map(show.groups.map((g) => [g.id, new Set(g.performerIds)]));
  const clipsByTrack = new Map<Id, Clip[]>(show.tracks.map((t) => [t.id, []]));
  for (const c of show.clips) clipsByTrack.get(c.trackId)?.push(c);
  return { show, tm, tMs, timings, audible, groupMembers, clipsByTrack, view };
}

// ------------------------------------------------------------ choosing and blending looks

/** Hides layers while somebody works on one. It never changes the show. */
export interface LayerView {
  clipId: Id;
  hidden: Id[];
  only: Id | null;
}
interface LookSource {
  tm: TempoMap;
  /** Top track first. */
  lanes: Clip[][];
  timing: (clip: Clip) => ClipTiming;
  position: (clip: Clip) => FieldPoint;
  view?: LayerView | null;
}
/** One clip at one instant, with everything that decides how it looks. */
interface Look {
  clip: Clip;
  timing: ClipTiming;
  tMs: number;
  pos: FieldPoint;
  layers: { layer: LightLayer; clip: Clip; timing: ClipTiming }[];
  /** Somebody is looking at one layer by itself. */
  alone: boolean;
  blend: { from: Look | null; amount: number; kind: 'cross' | 'black'; hold: boolean } | null;
}

/** A later clip wins where clips on one track overlap. */
function playing(clips: Clip[], timing: LookSource['timing'], tMs: number): Clip | null {
  let best: Clip | null = null;
  for (const c of clips) {
    const t = timing(c);
    if (tMs >= t.startMs && tMs < t.endMs && (!best || c.start >= best.start)) best = c;
  }
  return best;
}
function lookAt(src: LookSource, tMs: number, lane = 0): Look | null {
  for (; lane < src.lanes.length; lane++) {
    const clip = playing(src.lanes[lane]!, src.timing, tMs);
    if (clip) return lookOf(src, clip, lane, tMs);
  }
  return null;
}
/** The clip may already have ended. A blend keeps its motion going while the next one takes over. */
function lookOf(src: LookSource, clip: Clip, lane: number, tMs: number): Look {
  const { tm } = src;
  const timing = src.timing(clip);
  const view = src.view?.clipId === clip.id ? src.view : null;
  const look: Look = { clip, timing, tMs, pos: src.position(clip), layers: [], alone: !!view?.only, blend: null };
  for (const layer of clip.layers ? activeLayers(clip) : []) {
    if (view && (view.only ? view.only !== layer.id : view.hidden.includes(layer.id))) continue;
    const { startMs, endMs } = layerSpan(layer, clip.start, tm);
    if (tMs < startMs || startMs >= timing.endMs || (endMs !== null && tMs >= endMs)) continue;
    const { effect, params, keys, custom } = layer;
    look.layers.push({
      layer,
      clip: {
        id: clip.id,
        trackId: clip.trackId,
        start: clip.start,
        length: clip.length,
        effect,
        params,
        keys,
        custom,
      },
      timing: { startMs, endMs: endMs ?? timing.endMs },
    });
  }
  const { blend } = clip;
  if (!blend || look.alone) return look;
  const length = Math.min(clockMs(blend.length, clip.start, tm), timing.endMs - timing.startMs);
  const since = tMs - timing.startMs;
  if (since >= length) return look;
  // Whatever showed just before the clip began, on its own track or a lower one.
  const last = timing.startMs - 1;
  const moment = blend.hold ? last : tMs;
  const before = playing(src.lanes[lane]!, src.timing, last);
  look.blend = {
    from: before ? lookOf(src, before, lane, moment) : lookAt(src, moment, lane + 1),
    amount: since / length,
    kind: blend.kind,
    hold: blend.hold,
  };
  return look;
}

// ------------------------------------------------------------ one light

interface Strip {
  tm: TempoMap;
  count: number;
  seed: number;
  design?: PropDesign;
  dark?: LightRange[];
}
/** What one look or layer adds to a light, for showing how its color came about. */
export interface TraceRow {
  name: string;
  detail: string[];
  /** By itself. */
  own: RGB;
  /** With everything below it. */
  rgb: RGB;
}
/** Colors are before the hardware limit. */
export interface LightTrace {
  clipId: Id;
  rows: TraceRow[];
  rgb: RGB;
  blend: { from: LightTrace | null; amount: number; kind: 'cross' | 'black'; hold: boolean; own: RGB } | null;
}

function shade(look: Look, strip: Strip, led: number, rows?: TraceRow[]): RGB {
  const { clip, timing, tMs, pos } = look;
  const { tm, count, seed, design } = strip;
  let rgb: RGB = OFF;
  if (!look.alone) {
    rgb = evalClip(clip, timing, tm, tMs, led, count, seed, pos, design);
    if (rows) {
      let from = 0;
      const part = clip.segments?.find((p) => led < from + p.leds || ((from += p.leds), false));
      const phase = part && phaseAt(part, clip, timing, tm, tMs);
      const own = phase?.look ?? clip;
      const size = part?.leds ?? count;
      const { custom } = own;
      const detail = custom
        ? describeSample(
            custom,
            sampleCustom(
              custom,
              effectMoment(custom, tm, (phase ?? timing).startMs, tMs),
              led - from,
              size,
              custom.color.along === 'height' ? partHeights(design, count, from, size) : null,
            ),
          )
        : [];
      rows.push({ name: (part ? part.name + ' · ' : '') + effectName(own), detail, own: rgb, rgb });
    }
  }
  for (const { layer, clip: own, timing: span } of look.layers) {
    const whole = !layer.lights.length;
    const place = whole ? led : lightPlaces(layer.lights).get(led);
    if (place === undefined) continue;
    const size = whole ? count : countLights(layer.lights);
    const { custom } = layer;
    let light: RGB,
      level: number,
      detail: string[] = [];
    if (custom) {
      const heights =
        custom.color.along !== 'height'
          ? null
          : whole
            ? partHeights(design, count, 0, count)
            : lightHeights(design, count, layer.lights);
      const sample = sampleCustom(custom, effectMoment(custom, tm, span.startMs, tMs), place, size, heights);
      light = sample.rgb;
      level = (sample.motion * sample.brightness) / 65025;
      if (rows) detail = describeSample(custom, sample);
    } else {
      light = evalClip(own, span, tm, tMs, place, size, seed, pos);
      level = Math.max(...light) / 255;
    }
    const before = rgb;
    rgb = look.alone ? light : combine(layer.mode, layer.amount, rgb, light, level);
    if (!rows) continue;
    detail.push(
      layerModes[layer.mode].name.toLowerCase() + (layer.mode === 'replace' ? '' : ' ' + layer.amount + '%'),
    );
    if (layer.mode === 'scale') detail.push('level ' + levelPercent(level * 255) + '%');
    if (layer.mode === 'add' && before.some((v, i) => v + (light[i]! * layer.amount) / 100 > 255))
      detail.push('a channel is full, so some color is lost');
    rows.push({ name: layer.name, detail, own: light, rgb });
  }
  return rgb;
}
/** The field and the light inspector both come through here, so they cannot disagree. */
function paint(look: Look | null, strip: Strip, led: number, trace?: (t: LightTrace) => void): RGB {
  if (!look) return OFF;
  const rows: TraceRow[] | undefined = trace && [];
  const own = shade(look, strip, led, rows);
  let rgb = own;
  let blend: LightTrace['blend'] = null;
  if (look.blend) {
    const { from, amount, kind, hold } = look.blend;
    let source: LightTrace | null = null;
    const old = paint(from, strip, led, trace && ((t) => (source = t)));
    if (kind === 'cross') rgb = lerp(old, own, amount);
    else rgb = amount < 0.5 ? scale(old, 1 - 2 * amount) : scale(own, 2 * amount - 1);
    blend = { from: source, amount, kind, hold, own };
  }
  trace?.({ clipId: look.clip.id, rows: rows!, rgb, blend });
  return rgb;
}

/** A prop at one instant. */
export interface PropScene {
  count: number;
  color(led: number): RGB;
  /** Null when nothing is lighting the prop. Dark lights stay black whatever the trace says. */
  explain(led: number): { trace: LightTrace | null; dark: boolean; rgb: RGB };
}
function sceneOf(look: Look | null, strip: Strip): PropScene {
  const dark = strip.dark?.length ? lightPlaces(strip.dark) : null;
  return {
    count: strip.count,
    color: (led) => (dark?.has(led) ? OFF : paint(look, strip, led)),
    explain(led) {
      let trace: LightTrace | null = null;
      const rgb = paint(look, strip, led, (t) => (trace = t));
      const kept = !!dark?.has(led);
      return { trace, dark: kept, rgb: kept ? OFF : rgb };
    },
  };
}
/** One track of clips on one strip, away from a show. */
export function stripScene(clips: Clip[], strip: Strip, tMs: number, view?: LayerView | null): PropScene {
  const { tm } = strip;
  const src: LookSource = {
    tm,
    lanes: [clips],
    timing: (c) => ({ startMs: tm.beatToMs(c.start), endMs: tm.beatToMs(c.start + c.length) }),
    position: () => ({ x: 0, y: 0 }),
    view,
  };
  return sceneOf(lookAt(src, tMs), strip);
}

/** The clip lighting a performer at the frame time: top track first, later clip wins within a track. */
export function activeClip(ctx: FrameContext, performerId: Id): Clip | null {
  for (const clips of lanesOf(ctx, performerId)) {
    const best = playing(clips, (c) => ctx.timings.get(c.id)!, ctx.tMs);
    if (best) return best;
  }
  return null;
}
const lanesOf = (ctx: FrameContext, performerId: Id) =>
  ctx.show.tracks
    .filter((t) => ctx.audible.has(t.id) && ctx.groupMembers.get(t.groupId)?.has(performerId))
    .map((t) => ctx.clipsByTrack.get(t.id)!);

/** Everyone in a group whose prop can show something. */
export function litPerformers(show: Show, groupId: Id) {
  const members = new Set(show.groups.find((g) => g.id === groupId)?.performerIds);
  return show.performers.filter((p) => members.has(p.id) && p.propId != null && p.profileId);
}

/** Null when the performer has no prop or profile. */
export function propScene(ctx: FrameContext, performerIndex: number): PropScene | null {
  const perf = ctx.show.performers[performerIndex]!;
  const profile = perf.profileId ? ctx.show.profiles.find((p) => p.id === perf.profileId) : undefined;
  if (!profile || perf.propId == null) return null;
  const look = lookAt(
    {
      tm: ctx.tm,
      lanes: lanesOf(ctx, perf.id),
      timing: (c) => ctx.timings.get(c.id)!,
      position: (c) => positionAt(ctx.show, perf.id, c.start),
      view: ctx.view,
    },
    ctx.tMs,
  );
  const { ledCount: count, design, dark } = profile;
  return sceneOf(look, { tm: ctx.tm, count, seed: performerIndex, design, dark });
}

/** Colors of all LEDs on a performer's prop, or null when it has no profile. */
export function performerLeds(ctx: FrameContext, performerIndex: number, ledCountOverride?: number): RGB[] | null {
  const scene = propScene(ctx, performerIndex);
  if (!scene) return null;
  const count = ledCountOverride ?? scene.count;
  return Array.from({ length: count }, (_, i) =>
    scene.color(
      count >= scene.count ? Math.floor((i * scene.count) / count) : Math.floor(((i + 0.5) / count) * scene.count),
    ),
  );
}

/** One representative color per performer, for the field view. */
export function performerColor(ctx: FrameContext, performerIndex: number): RGB | null {
  const leds = performerLeds(ctx, performerIndex, 8);
  if (!leds) return null;
  let r = 0,
    g = 0,
    b = 0,
    mx = 0;
  for (const c of leds) {
    r += c[0];
    g += c[1];
    b += c[2];
    mx = Math.max(mx, c[0], c[1], c[2]);
  }
  const avg: RGB = [r / leds.length, g / leds.length, b / leds.length];
  const am = Math.max(avg[0], avg[1], avg[2]) || 1;
  const f = Math.min(255 / am, Math.max(1, mx / am));
  return scale(avg, f);
}
