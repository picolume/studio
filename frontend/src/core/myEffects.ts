import { z } from 'zod';
import { CUSTOM, alongNames, describeClock, effectName, levelPercent, startCustom } from './customEffect';
import { EFFECTS, paramsFor } from './effects';
import { newId } from './ids';
import {
  MAX_SAVED,
  MAX_VERSIONS,
  canSave,
  everyLook,
  fitChoices,
  fitLook,
  fitsBuild,
  layeredNeeds,
  layeredStep,
  linkedTo,
  lookAt,
  putLook,
  sameFit,
  savedLook,
  type Build,
  type Place,
} from './library';
import { lookOf, type Look } from './looks';
import type { Clip, SavedItem, SavedLink, SequenceStep, Show } from './model';
import { looksIn } from './parts';
import { librarySchema } from './schema';

/**
 * Effects somebody can use again, from three places: saved in the open show, kept
 * on this computer for every show, or only used on the timeline so far. Using one
 * always places a full copy, so a show never needs anything outside its own file.
 */
export type Reusable = Extract<SavedItem, { kind: 'effect' | 'layered' }>;
export const isEffect = (item: SavedItem): item is Reusable => item.kind !== 'palette';
export const newest = (item: Reusable) => item.versions[item.versions.length - 1]!;

const count = (n: number, what: string) => n + ' ' + what + (n === 1 ? '' : 's');
/** What an effect does, in a few lines somebody can read before using it. */
export function aboutEffect(item: Reusable): string[] {
  const v = newest(item);
  if ('step' in v) return layeredNeeds(v.step, v.leds);
  const { custom } = v.look;
  if (!custom) return [EFFECTS[v.look.effect]?.description ?? ''];
  const { color: c, motion: m, brightness: b } = custom;
  const level = levelPercent(b.high) + '%';
  return [
    count(c.stops.length, 'color') + (c.stops.length > 1 ? ' ' + alongNames[c.along] : ''),
    m
      ? 'Moving head of ' +
        count(m.head, 'light') +
        ', ' +
        m.trail +
        ' behind it · ' +
        describeClock(m.clock) +
        ' a lap'
      : 'All lights together' + (c.clock ? ' · colors repeat every ' + describeClock(c.clock) : ''),
    'Brightness ' +
      (b.clock ? levelPercent(b.low) + '–' + level + ', every ' + describeClock(b.clock) : level) +
      ' · set up on ' +
      count(v.leds, 'light'),
  ];
}

// ------------------------------------------------------------ telling effects apart

/** Names, IDs and links do not change what plays. */
function plays(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(plays);
  if (!value || typeof value !== 'object') return value;
  const from = value as Record<string, unknown>;
  return Object.keys(from)
    .filter((k) => k !== 'saved' && k !== 'id' && from[k] !== undefined)
    .sort()
    .map((k) => [k, k === 'custom' ? plays({ ...(from[k] as object), name: undefined }) : plays(from[k])]);
}
const key = (value: unknown) => JSON.stringify(plays(value));
export const sameContent = (a: Reusable, b: Reusable) => a.kind === b.kind && key(newest(a)) === key(newest(b));

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
/** Two different effects never share a name, so a save cannot hide one behind another. */
export function freeName(items: SavedItem[], kind: SavedItem['kind'], wanted: string) {
  const base = wanted.trim().slice(0, 32).trim() || 'Effect';
  const taken = (name: string) => items.some((s) => s.kind === kind && same(s.name, name));
  let name = base;
  for (let n = 2; taken(name); n++) name = base.slice(0, 31 - String(n).length).trim() + ' ' + n;
  return name;
}

// ------------------------------------------------------------ used in this show

/** An effect on the timeline that nobody has saved. */
export interface Unsaved {
  item: Reusable;
  places: Place[];
  /** The first clip that plays it. */
  start: number;
}
/** Names a whole clip from what it is made of. */
function layeredName(clip: Clip) {
  const base = clip.segments ? clip.segments.map((p) => p.name).join(' + ') : effectName(clip);
  const n = clip.layers?.length ?? 0;
  return (
    (base.length > 20 ? base.slice(0, 19).trim() + '…' : base) +
    (n ? ' + ' + n + (n > 1 ? ' layers' : ' layer') : '')
  );
}
/** Every custom effect on the timeline, and every clip built from parts or layers, once each. */
export function unsavedEffects(show: Show): Unsaved[] {
  const looks = new Set<string>(),
    steps = new Set<string>();
  const stepKey = ({ length: _, ...step }: SequenceStep) => key(step);
  for (const s of show.library ?? [])
    if (s.kind === 'effect') for (const v of s.versions) looks.add(key(v.look));
    else if (s.kind === 'layered') for (const v of s.versions) steps.add(stepKey(v.step));

  const clips = new Map(show.clips.map((c) => [c.id, c]));
  const tracks = new Map(show.tracks.map((t) => [t.id, t.groupId]));
  // One prop decides the light count of a whole-strip effect, as it does in the Inspector.
  const counts = new Map(
    show.groups.map((g) => {
      const p = show.performers.find((p) => p.propId && g.performerIds.includes(p.id));
      return [g.id, show.profiles.find((v) => v.id === p?.profileId)?.ledCount];
    }),
  );
  const total = (c: Clip) =>
    c.segments ? c.segments.reduce((n, p) => n + p.leds, 0) : (counts.get(tracks.get(c.trackId) ?? '') ?? 164);

  const found = new Map<string, Unsaved>();
  const add = (id: string, start: number, place: Place, make: () => Reusable) => {
    const known = found.get(id);
    if (known) {
      known.places.push(place);
      known.start = Math.min(known.start, start);
    } else found.set(id, { item: make(), places: [place], start });
  };
  for (const [place, look] of everyLook(show)) {
    if (place.in !== 'clip' || look.effect !== CUSTOM) continue;
    const linked = linkedTo(show, look);
    if (linked && !linked.changes.length) continue;
    const id = key(lookOf(look));
    if (looks.has(id)) continue;
    const clip = clips.get(place.id)!;
    const layer = clip.layers?.find((l) => l.id === place.layer);
    const leds =
      place.part !== null
        ? clip.segments![place.part]!.leds
        : layer?.lights.length
          ? layer.lights.reduce((n, r) => n + Math.abs(r.to - r.from) + 1, 0)
          : total(clip);
    const { saved: _, ...plain } = lookOf(look);
    add('effect:' + id, clip.start, place, () => ({
      id: 'effect:' + id,
      kind: 'effect',
      name: effectName(look),
      note: '',
      versions: [{ leds, look: plain }],
    }));
  }
  for (const clip of show.clips) {
    if (!(clip.segments || clip.layers) || ![...looksIn(clip), ...(clip.layers ?? [])].every(canSave)) continue;
    const step = layeredStep(clip);
    const id = stepKey(step);
    if (steps.has(id)) continue;
    add('layered:' + id, clip.start, { in: 'clip', id: clip.id, step: 0, part: null, layer: null }, () => ({
      id: 'layered:' + id,
      kind: 'layered',
      name: layeredName(clip),
      note: '',
      versions: [{ leds: total(clip), step }],
    }));
  }
  return [...found.values()].sort((a, b) =>
    a.item.kind === b.item.kind ? a.start - b.start : a.item.kind === 'effect' ? -1 : 1,
  );
}

/** Saves an effect from the timeline under a name of its own and links its copies. Changes a draft. */
export function saveUnsaved(show: Show, { item, places }: Unsaved): string {
  const library = (show.library ??= []);
  if (library.length >= MAX_SAVED)
    throw Error('This show already has ' + MAX_SAVED + ' saved items. Remove one first.');
  const name = freeName(library, item.kind, item.name);
  const id = newId('saved');
  if (item.kind === 'layered') {
    library.push({ ...structuredClone(item), id, name });
    return name;
  }
  const { leds, look } = newest(item) as Extract<Reusable, { kind: 'effect' }>['versions'][number];
  const { version, fit } = savedLook(look, leds, name);
  library.push({ id, kind: 'effect', name, note: '', versions: [version] });
  const locked = new Set(show.tracks.filter((t) => t.lock).map((t) => t.id));
  for (const place of places) {
    const clip = show.clips.find((c) => c.id === place.id);
    const target = clip && !locked.has(clip.trackId) && lookAt(show, place);
    // Copies on a locked track play the same thing. They only go without the link.
    if (target) putLook(target, { ...structuredClone(version.look), saved: { id, version: 1, fit: { ...fit } } });
  }
  return name;
}

// ------------------------------------------------------------ kept for every show

/** Links point into one show's library, so a kept effect cannot carry them. */
function unlinked(item: Reusable): Reusable {
  const copy = structuredClone(item);
  copy.versions.splice(0, copy.versions.length - 1);
  if (copy.kind === 'layered') {
    const { step } = copy.versions[0]!;
    for (const look of [...looksIn(step), ...(step.layers ?? [])]) delete (look as Look).saved;
  }
  return copy;
}
export type Kept = 'no' | 'same' | 'different';
export function keptAs(mine: Reusable[], item: Reusable): Kept {
  const copy = mine.find((s) => s.id === item.id);
  if (!copy) return 'no';
  return sameContent(copy, item) && copy.name === item.name && copy.note === item.note ? 'same' : 'different';
}
/** Adds the newest version, or replaces the kept copy of the same effect. */
export function keepEffect(mine: Reusable[], item: Reusable): Reusable[] {
  const copy = unlinked(item);
  const others = mine.filter((s) => s.id !== item.id);
  if (others.length >= MAX_SAVED) throw Error('My effects is full. Remove an effect first.');
  copy.name = freeName(others, copy.kind, copy.name);
  return others.length === mine.length ? [...mine, copy] : mine.map((s) => (s.id === item.id ? copy : s));
}
/** Puts a kept effect in the show's own library, once. Returns the link for its copies. Changes a draft. */
export function adoptEffect(show: Show, item: Reusable): Pick<SavedLink, 'id' | 'version'> {
  const library = (show.library ??= []);
  const known = library.find((s) => s.id === item.id);
  if (known?.kind === item.kind) {
    const at = known.versions.map((v) => key(v)).lastIndexOf(key(newest(item)));
    if (at >= 0) return { id: known.id, version: at + 1 };
    if (known.versions.length >= MAX_VERSIONS)
      throw Error('This show already has ' + MAX_VERSIONS + ' versions of ' + known.name + '.');
    (known.versions as unknown[]).push(structuredClone(newest(item)));
    return { id: known.id, version: known.versions.length };
  }
  if (library.length >= MAX_SAVED)
    throw Error('This show already has ' + MAX_SAVED + ' saved items. Remove one first.');
  const id = known ? newId('saved') : item.id;
  library.push({ ...structuredClone(item), id, name: freeName(library, item.kind, item.name) });
  return { id, version: 1 };
}

// ------------------------------------------------------------ editing without a clip

/** An effect somebody is making or changing. It is in no show until they place it. */
export interface EffectDraft {
  id: string;
  isNew: boolean;
  name: string;
  note: string;
  leds: number;
  /** How a single effect plays has no length of its own, so this one is only for the preview. */
  step: SequenceStep;
}
const PREVIEW_BEATS = 16;
export function newDraft(mine: Reusable[], leds: number, effect = CUSTOM): EffectDraft {
  const custom = effect === CUSTOM;
  return {
    id: newId('saved'),
    isNew: true,
    name: freeName(mine, 'effect', custom ? 'My effect' : 'My ' + EFFECTS[effect]!.name),
    note: '',
    leds,
    step: {
      effect,
      params: custom ? {} : paramsFor(effect),
      length: PREVIEW_BEATS,
      ...(custom && { custom: startCustom() }),
    },
  };
}
/** Opens the newest version. Anything not kept in My effects becomes a new effect there. */
export function draftOf(item: Reusable, mine: Reusable[], own: boolean): EffectDraft {
  const copy = unlinked(item);
  const v = copy.versions[0]!;
  return {
    id: own ? item.id : newId('saved'),
    isNew: !own,
    name: own ? item.name : freeName(mine, item.kind, item.name),
    note: item.note,
    leds: v.leds,
    step: 'step' in v ? v.step : { ...v.look, length: PREVIEW_BEATS },
  };
}
/** Refuses anything My effects could not read back. */
export function fromDraft({ id, name, note, leds, step }: EffectDraft): Reusable {
  const own = structuredClone(step);
  if (!own.layers?.length) delete own.layers;
  if (own.custom) own.custom.name = name.trim();
  const base = { id, name: name.trim(), note };
  const item =
    own.segments || own.layers
      ? unlinked({ ...base, kind: 'layered', versions: [{ leds, step: own }] })
      : ({ ...base, kind: 'effect', versions: [savedLook(own, leds, name).version] } satisfies Reusable);
  const r = librarySchema.safeParse(JSON.parse(JSON.stringify([item])));
  if (r.success) return r.data[0] as Reusable;
  const { path, message } = r.error.issues[0]!;
  throw Error('This effect cannot be saved yet (' + path.slice(1).join('.') + ': ' + message + ').');
}
/** Puts an edited effect back in its place, or adds a new one at the end. */
export function putEffect(mine: Reusable[], item: Reusable): Reusable[] {
  if (mine.some((s) => s.id !== item.id && s.kind === item.kind && same(s.name, item.name)))
    throw Error('Another effect in My effects has that name.');
  if (mine.some((s) => s.id === item.id)) return mine.map((s) => (s.id === item.id ? item : s));
  if (mine.length >= MAX_SAVED) throw Error('My effects is full. Remove an effect first.');
  return [...mine, item];
}

// ------------------------------------------------------------ placing

/** The step a click or a drop adds, or null when somebody has to choose what plays where. */
export function quickStep(item: Reusable, build: Build | null) {
  if (item.kind === 'effect') {
    const { leds, look } = newest(item) as Extract<Reusable, { kind: 'effect' }>['versions'][number];
    const fit = sameFit(build?.leds ?? leds);
    const step: Look & Partial<SequenceStep> = structuredClone(fitLook(look, leds, fit));
    const choices = fitChoices(look);
    return {
      step,
      fit,
      length: null,
      fitted: fit.leds !== leds && (choices.lap || choices.sizes),
    };
  }
  const { leds, step } = newest(item) as Extract<Reusable, { kind: 'layered' }>['versions'][number];
  if (!build || leds !== build.leds || !fitsBuild(step, build)) return null;
  const { length, ...rest } = structuredClone(step);
  return { step: rest as Look & Partial<SequenceStep>, fit: null, length, fitted: false };
}

// ------------------------------------------------------------ the file

export const EFFECTS_FORMAT = 'picolume-effects';
const VERSION = 1;
const fileSchema = z
  .object({
    format: z.literal(EFFECTS_FORMAT),
    version: z.literal(VERSION),
    effects: librarySchema
      .refine((l) => l.every((s) => s.kind !== 'palette'), 'only effects belong here')
      .refine((l) => l.every((s) => s.versions.length === 1), 'an effect has more than one version')
      .refine((l) => new Set(l.map((s) => s.id)).size === l.length, 'duplicate IDs'),
  })
  .strict();
export const writeEffects = (effects: Reusable[]) =>
  JSON.stringify({ format: EFFECTS_FORMAT, version: VERSION, effects }, null, 2);
/** Effects on the timeline have no ID yet. The same effect always gets the same one, so adding it twice is noticed. */
function fileId(content: string) {
  let a = 0xdeadbeef,
    b = 0x41c6ce57;
  for (let i = 0; i < content.length; i++) {
    const c = content.charCodeAt(i);
    a = Math.imul(a ^ c, 2654435761);
    b = Math.imul(b ^ c, 1597334677);
  }
  return 'saved-' + (a >>> 0).toString(36) + (b >>> 0).toString(36);
}
/** Copies ready for a file: the newest version of each, under a name of its own. Any effect will do, saved or not. */
export function forFile(items: Reusable[]): Reusable[] {
  if (items.length > MAX_SAVED) throw Error('One file has room for ' + MAX_SAVED + ' effects.');
  const out: Reusable[] = [];
  for (const item of items) {
    const copy = unlinked(item);
    if (/^(effect|layered):/.test(copy.id)) {
      copy.id = fileId(copy.id);
      if (copy.kind === 'effect') {
        const { leds, look } = copy.versions[0]!;
        copy.versions = [savedLook(look, leds, copy.name).version];
      }
    }
    const name = freeName(out, copy.kind, copy.name);
    if (name !== copy.name) renameEffect(copy, name);
    out.push(copy);
  }
  return out;
}
/** Refuses the whole file rather than losing part of an effect. */
export function readEffects(json: string): Reusable[] {
  let data: { format?: unknown; version?: unknown } | null;
  try {
    data = JSON.parse(json) as typeof data;
  } catch {
    throw Error('This is not a Studio effects file.');
  }
  if (data?.format !== EFFECTS_FORMAT) throw Error('This is not a Studio effects file.');
  if (typeof data.version === 'number' && data.version > VERSION)
    throw Error('These effects were saved by a newer Studio. Update Studio to use them.');
  const r = fileSchema.safeParse(data);
  if (r.success) return r.data.effects as Reusable[];
  const { path, message } = r.error.issues[0]!;
  throw Error(
    'This effects file is damaged or from a newer Studio (' + (path.join('.') || 'file') + ': ' + message + ').',
  );
}
/** Adds effects from a file. Nothing already kept is replaced. */
export function mergeEffects(mine: Reusable[], incoming: Reusable[]) {
  const items = [...mine];
  let added = 0;
  for (const item of incoming) {
    if (items.some((s) => sameContent(s, item) && (s.id === item.id || same(s.name, item.name)))) continue;
    if (items.length >= MAX_SAVED) throw Error('My effects has room for ' + MAX_SAVED + '. Nothing was added.');
    const taken = items.some((s) => s.id === item.id);
    items.push({
      ...item,
      id: taken ? newId('saved') : item.id,
      name: freeName(items, item.kind, item.name),
    });
    added++;
  }
  return { items, added, already: incoming.length - added };
}

/** Renames an effect everywhere it keeps its name. Placed copies keep theirs. Changes a draft. */
export function renameEffect(item: SavedItem, name: string) {
  item.name = name;
  if (item.kind === 'effect') for (const v of item.versions) if (v.look.custom) v.look.custom.name = name;
}
