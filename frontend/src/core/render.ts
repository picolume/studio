import type { Clip, FieldPoint, Id, PropDesign, Show } from './model';
import { momentAt, partHeights, sampleCustom } from './customEffect';
import { positionAt } from './drill';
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
  let { effect, params: P, keys, custom } = clip;
  const total = count,
    address = led;
  if (clip.segments) {
    // The field samples physical addresses. Run each effect in its own local coordinates.
    for (const part of clip.segments) {
      if (led < part.leds) {
        effect = part.effect;
        P = part.params;
        keys = part.keys;
        custom = part.custom;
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
      momentAt(tm, timing.startMs, tMs),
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
}

export function buildFrameContext(show: Show, tm: TempoMap, tMs: number): FrameContext {
  const timings = new Map<Id, ClipTiming>();
  for (const c of show.clips)
    timings.set(c.id, {
      startMs: tm.beatToMs(c.start),
      endMs: tm.beatToMs(Math.min(c.start + c.length, show.lengthBeats)),
    });
  const anySolo = show.tracks.some((t) => t.solo);
  const audible = new Set(show.tracks.filter((t) => (anySolo ? t.solo : !t.mute)).map((t) => t.id));
  const groupMembers = new Map(show.groups.map((g) => [g.id, new Set(g.performerIds)]));
  return { show, tm, tMs, timings, audible, groupMembers };
}

/** The clip lighting a performer at the frame time: top track first, later clip wins within a track. */
export function activeClip(ctx: FrameContext, performerId: Id): Clip | null {
  for (const track of ctx.show.tracks) {
    if (!ctx.audible.has(track.id) || !ctx.groupMembers.get(track.groupId)?.has(performerId)) continue;
    let best: Clip | null = null;
    for (const c of ctx.show.clips) {
      if (c.trackId !== track.id) continue;
      const t = ctx.timings.get(c.id)!;
      if (ctx.tMs >= t.startMs && ctx.tMs < t.endMs && (!best || c.start >= best.start)) best = c;
    }
    if (best) return best;
  }
  return null;
}

/** Colors of all LEDs on a performer's prop, or null when it has no profile. */
export function performerLeds(ctx: FrameContext, performerIndex: number, ledCountOverride?: number): RGB[] | null {
  const perf = ctx.show.performers[performerIndex]!;
  const profile = perf.profileId ? ctx.show.profiles.find((p) => p.id === perf.profileId) : undefined;
  if (!profile || perf.propId == null) return null;
  const count = ledCountOverride ?? profile.ledCount;
  const clip = activeClip(ctx, perf.id);
  if (!clip) return new Array<RGB>(count).fill(OFF);
  const pos = positionAt(ctx.show, perf.id, clip.start);
  const timing = ctx.timings.get(clip.id)!;
  const out: RGB[] = [];
  for (let i = 0; i < count; i++) {
    const led =
      count >= profile.ledCount
        ? Math.floor((i * profile.ledCount) / count)
        : Math.floor(((i + 0.5) / count) * profile.ledCount);
    out.push(evalClip(clip, timing, ctx.tm, ctx.tMs, led, profile.ledCount, performerIndex, pos, profile.design));
  }
  return out;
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
