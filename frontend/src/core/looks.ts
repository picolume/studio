import { compileShow, exportReadiness } from './compile';
import { CUSTOM, customChanges, effectName, lightColor } from './customEffect';
import { EFFECTS } from './effects';
import { clockMs } from './layers';
import type { Clip, CustomEffect, Id, Show, StripSegment } from './model';
import { customEffectSchema } from './schema';
import type { TempoMap } from './tempo';

/**
 * Alternatives for one part of one clip. An option holds only that part's look, so
 * the rest of the clip, its timing, layers and blend cannot change with it.
 */
export type Look = Pick<StripSegment, 'effect' | 'params' | 'keys' | 'custom' | 'saved'>;
export interface LookTarget {
  clipId: Id;
  /** The named part, or null when one look covers the whole strip. */
  part: string | null;
}
export interface LookOption {
  id: Id;
  /** A, B, C. A revision of B is B2. */
  tag: string;
  name: string;
  /** What to watch or listen for. May be empty. */
  note: string;
  look: Look;
  /** The option it was revised from. */
  from: string | null;
}
export const MAX_LOOKS = 8;

export const lookOf = ({ effect, params, keys, custom, saved }: Look): Look => ({
  effect,
  params,
  ...(keys && { keys }),
  ...(custom && { custom }),
  ...(saved && { saved }),
});
/** Where a look was saved does not change what it plays. */
const content = (look: Look) => JSON.stringify({ ...lookOf(look), saved: undefined });
export const sameLook = (a: Look, b: Look) => content(a) === content(b);

/** Null when the clip or part is gone. */
export function targetLook(show: Show, { clipId, part }: LookTarget) {
  const clip = show.clips.find((c) => c.id === clipId);
  const track = clip && show.tracks.find((t) => t.id === clip.trackId);
  if (!clip || !track) return null;
  if (!clip.segments) return part === null ? { clip, track, first: 0, leds: null, look: lookOf(clip) } : null;
  const i = clip.segments.findIndex((p) => p.name === part);
  if (i < 0) return null;
  const first = clip.segments.slice(0, i).reduce((n, p) => n + p.leds, 0);
  return { clip, track, first, leds: clip.segments[i]!.leds, look: lookOf(clip.segments[i]!) };
}
/** Everything outside the chosen part is the same object as before. */
export function withLook(show: Show, target: LookTarget, look: Look): Show {
  if (!targetLook(show, target)) throw Error('That clip or part is no longer in the show.');
  const swap = <T extends Look>({ keys: _, custom: __, saved: ___, ...rest }: T) =>
    ({ ...rest, ...lookOf(look) }) as T;
  return {
    ...show,
    clips: show.clips.map((c): Clip => {
      if (c.id !== target.clipId) return c;
      if (!c.segments) return swap(c);
      return { ...c, segments: c.segments.map((p) => (p.name === target.part ? swap(p) : p)) };
    }),
  };
}

export function nextTag(options: { tag: string }[], from: string | null = null) {
  const used = new Set(options.map((o) => o.tag));
  if (from) {
    const letter = from.replace(/\d+$/, '');
    let n = 2;
    while (used.has(letter + n)) n++;
    return letter + n;
  }
  const letters = new Set(options.map((o) => o.tag.replace(/\d+$/, '')));
  let i = 0;
  while (letters.has(String.fromCharCode(65 + i))) i++;
  return String.fromCharCode(65 + i);
}

/** Starts far enough back to hear the approach, and runs through the change at the end. */
export function excerpt(show: Show, clip: Clip, tm: TempoMap) {
  const ms = (beat: number) => tm.beatToMs(beat);
  const start = ms(clip.start),
    end = ms(clip.start + clip.length);
  const others = show.clips.filter((c) => c.trackId === clip.trackId && c.id !== clip.id);
  const lead = others.map((c) => ms(c.start)).filter((t) => t < start && start - t <= 10000);
  const next = others.find((c) => Math.abs(ms(c.start) - end) < 50);
  return {
    from: Math.max(0, lead.length ? Math.min(...lead) - 2000 : start - 5000),
    to: Math.min(ms(show.lengthBeats), end + (next?.blend ? clockMs(next.blend.length, next.start, tm) : 3000)),
    /** The next clip fades from this look, so a change also shows there. */
    exit: !!next?.blend,
  };
}

// ------------------------------------------------------------ playback support

export interface LookSupport {
  /** Preview is an illustration no receiver can play. */
  state: 'fits' | 'preview' | 'blocked';
  reasons: string[];
  /** Whole show. A look no receiver can play is not in these totals. */
  events: number;
  maxEvents: number;
  keys: number;
  maxKeys: number;
  /** This clip alone. */
  clipEvents: number;
  /** Problems in other clips that also stop the export. */
  elsewhere: number;
}
export function lookSupport(show: Show, clipId: Id): LookSupport {
  const result = compileShow(show);
  const { issues, events, maxEvents, keys, maxKeys } = exportReadiness(result);
  const errors = issues.filter((d) => d.severity === 'error');
  const totals = ['event-limit', 'key-limit', 'no-events'];
  const here = errors.filter((d) => d.clipIds?.includes(clipId) || totals.includes(d.code));
  const preview = here.some((d) => d.code === 'preview-only');
  // Without this clip there may be nothing left to count. That is not a second problem.
  const reasons = here.filter((d) => !preview || d.code !== 'no-events').map((d) => d.message);
  return {
    state: preview ? 'preview' : reasons.length ? 'blocked' : 'fits',
    reasons,
    events,
    maxEvents,
    keys,
    maxKeys,
    clipEvents: result.eventsPerClip[clipId] ?? 0,
    elsewhere: errors.length - here.length,
  };
}

// ------------------------------------------------------------ comparing and borrowing

const paramNames: Record<string, string> = {
  color: 'Color',
  color2: 'Second color',
  speed: 'Speed',
  width: 'Width',
  reverse: 'Reverse',
  direction: 'Direction',
};
export function lookChanges(before: Look, after: Look): string[] {
  if (before.custom && after.custom) return customChanges(before.custom, after.custom);
  if (before.effect !== after.effect) return ['Effect: ' + effectName(before) + ' → ' + effectName(after)];
  const said = (v: unknown) => (typeof v === 'boolean' ? (v ? 'on' : 'off') : String(v));
  const out = Object.keys(paramNames).flatMap((k) =>
    before.params[k] === after.params[k]
      ? []
      : [paramNames[k] + ': ' + said(before.params[k]) + ' → ' + said(after.params[k])],
  );
  if (JSON.stringify(before.keys) !== JSON.stringify(after.keys)) out.push('Keyframes edited');
  return out;
}

export interface Detail {
  id: string;
  name: string;
  /** The look with only this detail replaced. */
  look: Look;
  changes: string[];
}
/** Single details of one look that another could take without changing anything else. */
export function borrowable(to: Look, from: Look): Detail[] {
  const found: [string, string, Look | null][] = [];
  const a = to.custom,
    b = from.custom;
  if (a && b) {
    const add = (id: string, name: string, patch: Partial<CustomEffect>) =>
      found.push([id, name, { ...to, custom: { ...a, ...patch } }]);
    const color = (id: string, name: string, patch: Partial<CustomEffect['color']>) =>
      add(id, name, { color: { ...a.color, ...patch } });
    const { stops, softness, soften, along, size, loop, clock, backward } = b.color;
    const timed = along === 'time' || a.color.along === 'time';
    color('colors', 'Colors', { stops });
    color('edges', 'Color edges', { softness, soften });
    color('placement', 'Where colors go', { along, size, loop, ...(timed && { clock, backward }) });
    if (!timed) color('drift', 'Color movement', { clock, backward });
    if (a.motion && b.motion) {
      const { clock, reverse, closed, ...trail } = b.motion;
      add('lap', 'Travel', { motion: { ...a.motion, clock, reverse, closed } });
      add('trail', 'Head and trail', { motion: { ...a.motion, ...trail } });
    } else add('motion', 'Motion', { motion: b.motion });
    add('brightness', 'Brightness', { brightness: b.brightness });
    add('clock', 'Clock', { follows: b.follows });
  } else if (!to.keys && !from.keys) {
    const takes = (key: string) => !!EFFECTS[to.effect]?.params.some((p) => p === key);
    if (a) {
      if (typeof from.params.color === 'string')
        found.push([
          'colors',
          'Color',
          {
            ...to,
            custom: { ...a, color: { ...a.color, stops: [{ at: 0, color: from.params.color, name: '' }] } },
          },
        ]);
    } else if (b) {
      if (takes('color'))
        found.push(['colors', 'Color', { ...to, params: { ...to.params, color: lightColor(from) } }]);
    } else
      for (const [key, name] of Object.entries(paramNames))
        if (takes(key) && from.params[key] !== undefined)
          found.push([key, name, { ...to, params: { ...to.params, [key]: from.params[key]! } }]);
  }
  return found.flatMap(([id, name, look]) => {
    if (!look) return [];
    if (look.effect === CUSTOM) {
      // Drops cleared options and refuses pairs that cannot work, such as colors on a head that is not there.
      const checked = customEffectSchema.safeParse(JSON.parse(JSON.stringify(look.custom)));
      if (!checked.success) return [];
      look = { ...look, custom: checked.data };
    }
    const changes = lookChanges(to, look);
    return changes.length ? [{ id, name, look, changes }] : [];
  });
}
