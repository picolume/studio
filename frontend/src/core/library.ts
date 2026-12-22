import { CUSTOM, describeClock, describeStep, effectName } from './customEffect';
import { EFFECTS } from './effects';
import { newId } from './ids';
import { blendNames, countLights, formatLights, separate } from './layers';
import { lookChanges, lookOf, type Look } from './looks';
import type {
  Clip,
  CustomEffect,
  EffectClock,
  Id,
  LightLayer,
  LightRange,
  LookFit,
  PaletteColor,
  SavedItem,
  SavedLink,
  SequenceStep,
  Show,
  StripSegment,
} from './model';
import { looksIn } from './parts';
import { stripLength } from './segments';

/**
 * Looks and palettes kept apart from the timeline. An effect placed from the
 * library is its own copy with a link back, so editing one placement never
 * reaches the library or another placement.
 */
export const MAX_VERSIONS = 50;
export const MAX_SAVED = 500;
export type SavedKind = SavedItem['kind'];
type Version<K extends SavedKind> = Extract<SavedItem, { kind: K }>['versions'][number];

const tidy = (n: number) => Math.round(n * 1e6) / 1e6;
const plural = (n: number, what: string) => n + ' ' + what + (n === 1 ? '' : 's');

// ------------------------------------------------------------ fitting a look to a light count

const scaled = (clock: EffectClock, k: number): EffectClock => ({
  ...clock,
  value: Math.max(0.05, Math.min(3600, tidy(clock.value * k))),
});
/** Starts from the other end. Doing it twice gives the look back. */
function flipLook(look: Look): Look {
  const { custom, params } = look;
  if (!custom)
    return EFFECTS[look.effect]?.params.includes('reverse')
      ? { ...look, params: { ...params, reverse: !params.reverse } }
      : look;
  const { color, motion } = custom;
  const along = color.along === 'path';
  return {
    ...look,
    custom: {
      ...custom,
      color: along
        ? {
            ...color,
            stops: [...color.stops].reverse().map((s) => ({ ...s, at: 100 - s.at })),
            backward: !color.backward,
          }
        : color,
      motion: motion && { ...motion, reverse: !motion.reverse },
    },
  };
}
/** The same look on another number of lights. Everything the fit does not name stays as it was. */
export function fitLook(look: Look, from: number, { leds, lap, sizes, closed, flip }: LookFit): Look {
  const { custom } = look;
  if (custom) {
    const k = leds / from;
    const { color: c, motion: m } = custom;
    const length = (n: number) => (sizes === 'scale' ? Math.round(n * k) : n);
    const size = c.size === null ? null : Math.max(2, length(c.size));
    const drift = c.along === 'path' && lap === 'step' ? (size ?? leds) / (c.size ?? from) : 1;
    // An unchanged count keeps its settings, even ones longer than the part.
    const room = (n: number, most: number) => (leds === from ? n : Math.min(n, most));
    // A run that keeps level with another is measured on that one.
    const head = m ? (m.over ? m.head : room(Math.max(1, length(m.head)), leds)) : 0;
    look = {
      ...look,
      custom: {
        ...custom,
        color: { ...c, size, clock: c.clock && scaled(c.clock, drift) },
        motion: m && {
          ...m,
          clock: scaled(m.clock, lap === 'step' && !m.over ? k : 1),
          head,
          trail: m.over ? m.trail : room(length(m.trail), leds - head),
          closed: closed ?? m.closed,
        },
      },
    };
  }
  return flip ? flipLook(look) : look;
}
/** Whether a different light count leaves a choice about speed or lengths. */
export function fitChoices({ custom }: Look) {
  const c = custom?.color;
  return {
    lap: !!custom?.motion || !!(c?.clock && c.along === 'path'),
    sizes: !!custom?.motion || (c?.along === 'path' && c.size !== null),
    ends: !!custom?.motion,
  };
}
/** What a fit does, in numbers somebody can check. */
export function describeFit(look: Look, leds: number) {
  const { motion: m, color: c } = look.custom!;
  const sizes = [
    ...(m ? [plural(m.head, 'head light'), plural(m.trail, 'trailing light')] : []),
    ...(c.along === 'path' && c.size !== null ? [c.size + '-light pattern'] : []),
  ];
  const clock = m?.clock ?? c.clock;
  return {
    lap: clock ? describeClock(clock) + ' · ' + describeStep(clock, m ? (m.over ?? leds) : (c.size ?? leds)) : '',
    sizes: sizes.join(', '),
  };
}
export const sameFit = (leds: number): LookFit => ({ leds, lap: 'time', sizes: 'keep' });

// ------------------------------------------------------------ finding looks and their links

/** Where a look sits. The part and layer are null for a look over the whole strip. */
export interface Place {
  in: 'clip' | 'sequence' | 'layered';
  id: Id;
  /** The step of a sequence, or the version of a layered look. */
  step: number;
  part: number | null;
  layer: Id | null;
  /** One of the looks the part changes to. Absent for the look it starts with. */
  later?: number;
}
export const clipPlace = (id: Id, part: number | null = null, layer: Id | null = null): Place => ({
  in: 'clip',
  id,
  step: 0,
  part,
  layer,
});
function stepAt(show: Show, { in: kind, id, step }: Place): SequenceStep | undefined {
  if (kind === 'clip') return show.clips.find((c) => c.id === id);
  if (kind === 'sequence') return show.sequences?.find((s) => s.id === id)?.steps[step];
  const item = show.library?.find((s) => s.id === id);
  return item?.kind === 'layered' ? item.versions[step]?.step : undefined;
}
export function lookAt(show: Show, place: Place): Look | undefined {
  const step = stepAt(show, place);
  if (place.layer !== null) return step?.layers?.find((l) => l.id === place.layer);
  if (place.part === null) return step?.segments ? undefined : step;
  const part = step?.segments?.[place.part];
  return place.later === undefined ? part : part?.later?.[place.later];
}
/** Changes a look in a draft of the show. */
export function putLook(target: Look, next: Look) {
  target.effect = next.effect;
  target.params = next.params;
  for (const key of ['keys', 'custom', 'saved'] as const) {
    if (next[key]) Object.assign(target, { [key]: next[key] });
    else delete target[key];
  }
}

export interface Use {
  place: Place;
  link: SavedLink;
  look: Look;
  /** Differences from the version it came from. */
  changes: string[];
  /** On a locked track. */
  locked: boolean;
}
export const savedItem = (show: Show, id: Id) => show.library?.find((s) => s.id === id);
function savedEffect(show: Show, link: SavedLink | undefined) {
  const item = link && savedItem(show, link.id);
  return item?.kind === 'effect' && item.versions[link!.version - 1] ? item : null;
}
/** The saved effect behind a look, or null when it has none or somebody removed it. */
export function linkedTo(show: Show, look: Look) {
  const item = savedEffect(show, look.saved);
  if (!item) return null;
  const link = look.saved!;
  const from = item.versions[link.version - 1]!;
  const original = { ...fitLook(from.look, from.leds, link.fit), saved: link };
  return { item, link, original, changes: lookChanges(original, look), newest: item.versions.length };
}
function* everyLook(show: Show): Generator<[Place, Look]> {
  function* inStep(step: SequenceStep, place: Omit<Place, 'part' | 'layer'>): Generator<[Place, Look]> {
    if (step.segments)
      for (const [part, look] of step.segments.entries()) {
        yield [{ ...place, part, layer: null }, look];
        for (const [later, next] of (look.later ?? []).entries())
          yield [{ ...place, part, layer: null, later }, next];
      }
    else yield [{ ...place, part: null, layer: null }, step];
    for (const layer of step.layers ?? []) yield [{ ...place, part: null, layer: layer.id }, layer];
  }
  for (const c of show.clips) yield* inStep(c, { in: 'clip', id: c.id, step: 0 });
  for (const s of show.sequences ?? [])
    for (const [step, v] of s.steps.entries()) yield* inStep(v, { in: 'sequence', id: s.id, step });
  for (const s of show.library ?? [])
    if (s.kind === 'layered')
      for (const [step, v] of s.versions.entries()) yield* inStep(v.step, { in: 'layered', id: s.id, step });
}
/** Every copy placed from a saved effect, in the timeline and in other saved items. */
export function usesOf(show: Show, id: Id): Use[] {
  const locked = new Set(show.tracks.filter((t) => t.lock).map((t) => t.id));
  const out: Use[] = [];
  for (const [place, look] of everyLook(show)) {
    if (look.saved?.id !== id) continue;
    const linked = linkedTo(show, look);
    if (!linked) continue;
    const clip = place.in === 'clip' && show.clips.find((c) => c.id === place.id);
    out.push({
      place,
      link: linked.link,
      look,
      changes: linked.changes,
      locked: !!clip && locked.has(clip.trackId),
    });
  }
  return out;
}

// ------------------------------------------------------------ saving

type Content<K extends SavedKind> = { kind: K; name: string; note: string; version: Version<K> };
export type NewSaved = Content<'palette'> | Content<'effect'> | Content<'layered'>;
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
/** The item a save would add a version to. */
export const savedNamed = (show: Show, kind: SavedKind, name: string) =>
  show.library?.find((s) => s.kind === kind && same(s.name, name));

/** Adds an item, or a version to the one with this name. Earlier versions stay. Changes a draft. */
export function saveToLibrary(show: Show, { kind, name, note, version }: NewSaved) {
  const library = (show.library ??= []);
  const item = savedNamed(show, kind, name);
  if (!item) {
    if (library.length >= MAX_SAVED) throw Error('The library is full. Remove a saved look first.');
    const made = { id: newId('saved'), kind, name: name.trim(), note, versions: [version] } as SavedItem;
    library.push(made);
    return { id: made.id, version: 1 };
  }
  if (item.versions.length >= MAX_VERSIONS) throw Error('That has ' + MAX_VERSIONS + ' versions. Use a new name.');
  (item.versions as unknown[]).push(version);
  if (note) item.note = note;
  return { id: item.id, version: item.versions.length };
}
/** A look with its own copy of everything, facing the way it was first saved. */
export function savedLook(look: Look, leds: number, name: string) {
  const { saved, ...plain } = lookOf(look);
  const flip = saved?.fit.flip;
  const own = structuredClone(flip ? flipLook(plain) : plain);
  if (own.custom) own.custom.name = name.trim();
  return { version: { leds, look: own }, fit: { ...sameFit(leds), ...(flip && { flip }) } satisfies LookFit };
}
/** Everything a clip plays, without its place in the show. */
export function layeredStep({ effect, params, keys, custom, saved, segments, layers, blend, length }: Clip) {
  return structuredClone({
    effect,
    params,
    length,
    ...(keys && { keys }),
    ...(custom && { custom }),
    ...(saved && { saved }),
    ...(segments && { segments }),
    ...(layers && { layers }),
    ...(blend && { blend }),
  }) satisfies SequenceStep;
}
/** Looks that need the whole field have no meaning apart from it. */
export const canSave = (look: Look) => EFFECTS[look.effect]?.kind === 'native' || look.effect === CUSTOM;

/** Gives chosen copies another version, each with its own fit. Changes a draft. */
export function updateUses(show: Show, id: Id, places: Place[], version: number) {
  const item = savedItem(show, id);
  const saved = item?.kind === 'effect' && item.versions[version - 1];
  if (!saved) throw Error('That version is no longer in the library.');
  for (const place of places) {
    const target = lookAt(show, place);
    if (target?.saved?.id !== id) throw Error('One of those copies changed. Check the list and try again.');
    const clip = place.in === 'clip' && show.clips.find((c) => c.id === place.id);
    const track = clip && show.tracks.find((t) => t.id === clip.trackId);
    if (track && track.lock) throw Error('Unlock ' + track.name + ' first.');
    const { fit } = target.saved;
    // Drafts share nothing with the library afterward.
    const next = structuredClone(fitLook(plainLook(saved.look), saved.leds, { ...fit }));
    putLook(target, { ...next, saved: { id, version, fit: { ...fit } } });
  }
}
const plainLook = (look: Look): Look => JSON.parse(JSON.stringify(look)) as Look;
/** Placed copies keep their look and lose only the link. Changes a draft. */
export function removeSaved(show: Show, id: Id) {
  for (const [, look] of everyLook(show)) if (look.saved?.id === id) delete look.saved;
  show.library = show.library?.filter((s) => s.id !== id);
}

// ------------------------------------------------------------ palettes

export const paletteOf = ({ stops }: CustomEffect['color']): PaletteColor[] =>
  stops.map(({ color, name }) => ({ color, name }));
/** Colors keep their places when the count matches. Otherwise they spread evenly. */
export function usePaletteColors(color: CustomEffect['color'], colors: PaletteColor[]): CustomEffect['color'] {
  const { stops } = color;
  return {
    ...color,
    stops: colors.map((c, i) => ({
      ...c,
      at:
        stops.length === colors.length
          ? stops[i]!.at
          : colors.length === 1
            ? 0
            : Math.round((100 * i) / (colors.length - 1)),
    })),
  };
}

// ------------------------------------------------------------ what a saved item depends on

export function lookNeeds({ custom, effect, keys }: Look, leds: number): string[] {
  if (!custom)
    return [
      effectName({ effect, params: {} }) +
        ' plays on any number of lights' +
        (keys ? ', with its keyframes.' : '.'),
    ];
  const { color: c, motion: m, brightness: b, follows } = custom;
  const clocks = [c.clock, m?.clock, b.clock, c.soften].filter((v) => !!v);
  return [
    ...(m || (c.along === 'path' && c.size !== null)
      ? ['Set up on ' + plural(leds, 'light') + '. On another count, you choose what stays the same.']
      : []),
    ...(c.along === 'height' ? ['Colors by height need a drawn prop. Without one they follow the strip.'] : []),
    ...(clocks.some((v) => v.unit === 'counts') ? ['Counts follow the tempo of the show it is in.'] : []),
    ...(follows ? ['It runs from the start of the show, so its place in the show matters.'] : []),
    'Receivers cannot play it yet. It only previews in Studio.',
  ];
}
export function layeredNeeds(step: SequenceStep, leds: number): string[] {
  const { segments, layers = [], blend } = step;
  const looks: Look[] = [...looksIn(step), ...layers];
  const has = (test: (e: CustomEffect) => boolean) => looks.some((l) => l.custom && test(l.custom));
  return [
    segments
      ? 'Needs lights for ' + segments.map((p) => p.name).join(', ') + '. On another prop, you choose them.'
      : 'Set up on ' + plural(leds, 'light') + '.',
    ...layers.map(
      (l) => 'Layer: ' + l.name + ' on ' + (l.lights.length ? formatLights(l.lights) : 'the whole strip') + '.',
    ),
    ...(blend
      ? [blendNames[blend.kind] + ' over ' + describeClock(blend.length) + ' from whatever plays before it.']
      : []),
    ...(has((e) => e.color.along === 'height') ? ['Colors by height need a drawn prop.'] : []),
    ...(has((e) => !!e.follows) ? ['Part of it runs from the start of the show.'] : []),
    ...(layers.length || blend || has(() => true)
      ? ['Receivers cannot play it yet. It only previews in Studio.']
      : []),
  ];
}
export const STAYS_BEHIND =
  'The music, its place in the show, receiver numbers and the prop’s drawing and wiring are not saved with it.';

// ------------------------------------------------------------ moving parts to another prop

export interface Build {
  leds: number;
  /** Fewer than two means the whole strip. */
  parts: { name: string; leds: number }[];
}
/** What plays on one part of the new prop. */
export interface Role {
  /** A part of the saved look. Null stays dark. */
  from: number | null;
  flip?: boolean;
}
const buildParts = ({ leds, parts }: Build) => (parts.length > 1 ? parts : [{ name: 'Whole strip', leds }]);
/** The new prop's parts that need a choice. A look over the whole strip needs none. */
export const rolesFor = (step: SequenceStep, build: Build) => (step.segments ? buildParts(build) : []);
/** Only matching names are filled in. Studio never guesses which part is which. */
export const suggestRoles = (step: SequenceStep, build: Build): (Role | null)[] =>
  rolesFor(step, build).map(({ name }) => {
    const from = step.segments!.findIndex((p) => same(p.name, name));
    return from < 0 ? null : { from };
  });
export function fitsBuild({ segments }: SequenceStep, { leds, parts }: Build) {
  if (!segments) return true;
  if (stripLength(segments) !== leds) return false;
  return parts.length < 2 || parts.every((p, i) => segments[i]?.name === p.name && segments[i].leds === p.leds);
}

export interface MovedLayer {
  step: number;
  id: Id;
  name: string;
  before: LightRange[];
  /** Null when none of its lights have a place here. */
  after: LightRange[] | null;
}
export interface Retarget {
  steps: SequenceStep[];
  layers: MovedLayer[];
  /** Saved parts that nothing here plays. */
  unused: string[];
}
/** Moves one stretch of lights from a part to another of any length. Addresses count from zero. */
function moveRange(
  range: LightRange,
  from: { at: number; leds: number },
  to: { at: number; leds: number },
  flip = false,
) {
  const down = range.from > range.to;
  const low = Math.min(range.from, range.to) - 1 - from.at,
    high = Math.max(range.from, range.to) - 1 - from.at;
  let a = Math.min(to.leds - 1, Math.round((low * to.leds) / from.leds));
  let b = Math.max(a, Math.round(((high + 1) * to.leds) / from.leds) - 1);
  if (flip) [a, b] = [to.leds - 1 - b, to.leds - 1 - a];
  const out = { from: to.at + a + 1, to: to.at + b + 1 };
  return down !== flip ? { from: out.to, to: out.from } : out;
}
/** Shrinking can put two stretches on one light. The first keeps it. */
function withoutRepeats(ranges: LightRange[]): LightRange[] {
  if (separate(ranges)) return ranges;
  const seen = new Set<number>();
  const out: LightRange[] = [];
  for (const { from, to } of ranges) {
    const by = from > to ? -1 : 1;
    let open: LightRange | null = null;
    for (let n = from; n !== to + by; n += by) {
      if (seen.has(n)) open = null;
      else if (open) open.to = n;
      else out.push((open = { from: n, to: n }));
      seen.add(n);
    }
  }
  return out;
}
export const layerKey = (step: number, id: Id) => step + ':' + id;

/**
 * Rebuilds steps for another prop. The saved steps are untouched. A part without
 * a choice stays dark, so callers check that every part has one first.
 */
export function retarget(
  steps: SequenceStep[],
  leds: number,
  build: Build,
  roles: (Role | null)[],
  choice: Pick<LookFit, 'lap' | 'sizes'>,
  /** Lights somebody chose for a layer instead of the moved ones. */
  lights: Record<string, LightRange[]> = {},
): Retarget {
  const layers: MovedLayer[] = [];
  const refit = <T extends Look>(look: T, from: number, to: number, flip = false): Look => {
    const { lap, sizes } = choice;
    const { saved, ...rest } = lookOf(look);
    const next = structuredClone(fitLook(rest, from, { leds: to, lap, sizes, ...(flip && { flip }) }));
    if (!saved) return next;
    const turned = !!saved.fit.flip !== flip;
    const { flip: _, ...fit } = saved.fit;
    const same = from === to;
    return {
      ...next,
      saved: {
        ...saved,
        fit: {
          ...fit,
          leds: to,
          lap: same ? fit.lap : lap,
          sizes: same ? fit.sizes : sizes,
          ...(turned && { flip: true }),
        },
      },
    };
  };
  const parts = buildParts(build);
  const starts = (list: { leds: number }[]) => {
    let at = 0;
    return list.map(({ leds }) => ({ at: (at += leds) - leds, leds }));
  };
  const to = starts(parts);
  const moved = steps.map((step, i): SequenceStep => {
    const { segments, layers: over, blend, length } = step;
    const from = starts(segments ?? [{ leds }]);
    const map = segments ? roles : null;
    const whole = map && parts.length < 2;
    const play = (t: number): Look & Pick<StripSegment, 'later'> => {
      const role = map![t];
      const part = role && role.from !== null ? segments![role.from] : null;
      if (!part) return { effect: 'solid', params: { color: '#000000' } };
      const fit = (look: Look) => refit(look, part.leds, parts[t]!.leds, !!role!.flip);
      // Only a split strip can change one part at a time.
      const later = !whole && part.later?.map((next) => ({ at: next.at, ...fit(next) }));
      return { ...fit(part), ...(later && { later }) };
    };
    const base = !map
      ? refit(step, leds, build.leds)
      : whole
        ? play(0)
        : {
            effect: 'segments',
            params: {},
            segments: parts.map((p, t): StripSegment => ({ name: p.name, leds: p.leds, ...play(t) })),
          };
    const kept = (over ?? []).flatMap((layer): LightLayer[] => {
      const chosen = lights[layerKey(i, layer.id)];
      const spots = layer.lights.flatMap((range) =>
        from.flatMap((source, s) => {
          const low = Math.max(Math.min(range.from, range.to), source.at + 1),
            high = Math.min(Math.max(range.from, range.to), source.at + source.leds);
          if (low > high) return [];
          const piece = range.from > range.to ? { from: high, to: low } : { from: low, to: high };
          if (!map) return [moveRange(piece, source, { at: 0, leds: build.leds })];
          return to.flatMap((target, t) =>
            map[t]?.from === s ? [moveRange(piece, source, target, map[t].flip)] : [],
          );
        }),
      );
      const after = chosen ?? (layer.lights.length ? withoutRepeats(spots) : []);
      const lost = !chosen && layer.lights.length > 0 && !after.length;
      if (layer.lights.length)
        layers.push({ step: i, id: layer.id, name: layer.name, before: layer.lights, after: lost ? null : after });
      if (lost) return [];
      const look = refit(
        layer,
        layer.lights.length ? countLights(layer.lights) : leds,
        after.length ? countLights(after) : build.leds,
      );
      const { keys: _, custom: __, saved: ___, ...rest } = layer;
      return [{ ...rest, ...look, lights: after }];
    });
    return { ...base, length, ...(kept.length && { layers: kept }), ...(blend && { blend }) };
  });
  const used = new Set(roles.map((r) => r?.from));
  return {
    steps: moved,
    layers,
    unused: steps[0]?.segments?.filter((_, s) => !used.has(s)).map((p) => p.name) ?? [],
  };
}
