import { z } from 'zod';
import { effectName } from './customEffect';
import { newId } from './ids';
import { MAX_LAYERS, clockMs, laterPiece, blendNames, layerModes, formatLights } from './layers';
import {
  MAX_VERSIONS,
  layeredStep,
  paletteOf,
  putLook,
  removeSaved,
  saveToLibrary,
  savedLook,
  updateUses,
  usePaletteColors,
  usesOf,
} from './library';
import { MAX_CHANGES, looksIn } from './parts';
import { addChange, changeLookOf, keepChange, moveChange, removeLook } from './partTiming';
import {
  PlanError,
  ability,
  attempt,
  beat,
  blendFields,
  checkNewName,
  clipOf,
  count,
  describeDesign,
  find,
  hex,
  inClip,
  label,
  layerFields,
  lit,
  makeBlend,
  makeLayer,
  makeStep,
  nth,
  pick,
  ref,
  span,
  step,
  stripLook,
  unit,
  type Draft,
} from './planning';
import type { Look } from './looks';
import type { Clip, LightRange, PaletteColor, SavedItem, Show } from './model';
import { isEffect, newest, renameEffect } from './myEffects';
import { stripLength } from './segments';
import { clearSpan, saveSequence, sequenceClips, totalBeats } from './sequences';
import { targetProfile } from './sequenceStart';
import { tempoMapOf } from './tempo';
import { EFFECTS } from './effects';

/** What AI can suggest about lighting that is already on the timeline, and about what is saved for reuse. */

const lookWords = (look: Look) =>
  look.custom
    ? '“' + look.custom.name + '” · ' + describeDesign(look.custom)
    : effectName(look) + (look.params.color ? ' ' + look.params.color : '');
const where = (d: Draft, clip: Clip) => {
  const track = d.show.tracks.find((t) => t.id === clip.trackId)!;
  return track.name + ' · beats ' + span(clip.start, clip.length);
};
const clipRef = { clip: 'clip' } as const;
const ledsOf = (show: Show, clip: Clip) =>
  clip.segments ? stripLength(clip.segments) : (targetProfile(show, clip.trackId)?.ledCount ?? null);

// ------------------------------------------------------------ layers and blends

function layerLights(show: Show, clip: Clip, lights: LightRange[] | undefined, part: string | number | undefined) {
  if (part !== undefined) {
    if (lights) throw new PlanError('Choose lights or a part for a layer.');
    const { item, at } = pick(clip.segments, part, 'part');
    const before = stripLength(clip.segments!.slice(0, at));
    return [{ from: before + 1, to: before + item.leds }];
  }
  const most = ledsOf(show, clip);
  if (most && lights?.some((r) => Math.max(r.from, r.to) > most))
    throw new PlanError('A layer uses lights past the ' + most + ' on that prop.');
  return lights;
}
const layerWords = (l: NonNullable<Clip['layers']>[number]) =>
  layerModes[l.mode].name.toLowerCase() +
  (l.mode === 'replace' ? '' : ' ' + l.amount + '%') +
  ' on ' +
  (l.lights.length ? 'lights ' + formatLights(l.lights) : 'every light') +
  ' · ' +
  lookWords(l) +
  (l.at || l.for !== null
    ? ' · from ' + l.at + (l.for === null ? '' : ' for ' + l.for) + ' ' + l.unit + ' after the clip starts'
    : '');

const layer = ability(
  'layer',
  { clip: ref, part: nth.optional(), ...layerFields, light: lit },
  {
    refs: clipRef,
    about:
      '{"op":"layer","clip":"‹clip›","name":"Sparkle tips","lights":[{"from":1,"to":12}],"mode":"add","amount":60,"start":4,"length":8,"unit":"counts","light":{"effect":"sparkle","color":"#FFFFFF"}} puts another look on top of a clip. Only clip and light are required. lights are counted from 1 at the data input, high to low to travel the other way, and none covers the whole prop. "part":1 covers that part instead. mode is replace, mix, scale (dims what is below by the layer’s brightness) or add. amount is percent [100]. start is after the clip starts [0], length [as long as the clip], unit counts or seconds [counts]. New layers go on top. A lighting step takes the same as "layers":[{...}]. Layers need receiver firmware 0.4.0 or later.',
    run(d, a) {
      const { clip } = clipOf(d, a.clip);
      const all = (clip.layers ??= []);
      if (all.length >= MAX_LAYERS)
        throw new PlanError('A clip has at most ' + MAX_LAYERS + ' layers.', { code: 'budget_exceeded' });
      const { part, clip: _, ...input } = a;
      const made = makeLayer({ ...input, lights: layerLights(d.show, clip, a.lights, part) }, all.length + 1);
      all.push(made);
      d.touch(clip.start);
      d.say(where(d, clip) + ' · add layer ' + made.name + ' · ' + layerWords(made));
    },
  },
);
const editLayer = ability(
  'editLayer',
  {
    clip: ref,
    layer: nth,
    part: nth.optional(),
    ...layerFields,
    light: lit.optional(),
    off: z.boolean().optional(),
    order: z.number().int().min(1).max(MAX_LAYERS).optional(),
  },
  {
    refs: clipRef,
    about:
      '{"op":"editLayer","clip":"‹clip›","layer":1,"amount":40} changes a layer. Give only what changes, as in layer. "off":true leaves it out of the show without deleting it. "order":1 moves it to the bottom. Layers count from 1 at the bottom.',
    run(d, a) {
      const { clip } = clipOf(d, a.clip);
      const { item, at } = pick(clip.layers, a.layer, 'layer');
      const was = JSON.stringify([item, at]);
      const lights = layerLights(d.show, clip, a.lights, a.part);
      if (a.name !== undefined) item.name = a.name;
      if (lights) item.lights = lights;
      if (a.mode !== undefined) item.mode = a.mode;
      if (a.amount !== undefined) item.amount = a.amount;
      if (a.start !== undefined) item.at = a.start;
      if (a.length !== undefined) item.for = a.length;
      if (a.unit !== undefined) item.unit = a.unit;
      if (a.light) putLook(item, stripLook(a.light, 'Layers'));
      if (a.off) item.off = true;
      else if (a.off === false) delete item.off;
      if (a.order !== undefined) {
        clip.layers!.splice(at, 1);
        clip.layers!.splice(a.order - 1, 0, item);
      }
      if (JSON.stringify([item, clip.layers!.indexOf(item)]) === was)
        throw new PlanError('Say what to change about the layer.');
      d.touch(clip.start);
      d.say(
        where(d, clip) + ' · change layer ' + item.name + ' · ' + (item.off ? 'off · ' : '') + layerWords(item),
      );
    },
  },
);
const deleteLayer = ability(
  'deleteLayer',
  { clip: ref, layer: nth },
  {
    refs: clipRef,
    about: '{"op":"deleteLayer","clip":"‹clip›","layer":1} deletes a layer. The ones above it move down.',
    run(d, a) {
      const { clip } = clipOf(d, a.clip);
      const { item, at } = pick(clip.layers, a.layer, 'layer');
      clip.layers!.splice(at, 1);
      if (!clip.layers!.length) delete clip.layers;
      d.touch(clip.start);
      d.say(where(d, clip) + ' · delete layer ' + item.name);
    },
  },
);
const blend = ability(
  'blend',
  { clip: ref, ...blendFields, kind: z.enum(['cross', 'black', 'none']), length: blendFields.length.optional() },
  {
    refs: clipRef,
    about:
      '{"op":"blend","clip":"‹clip›","kind":"cross","length":2,"unit":"counts","hold":false} makes a clip fade in from whatever played before it. kind is cross, black (through black) or none, which cuts. hold true freezes the outgoing look. The blend happens at the start of the clip. A lighting step takes the same as "blend":{"kind":"cross","length":2}. Blends need receiver firmware 0.4.0 or later.',
    run(d, a) {
      const { clip } = clipOf(d, a.clip);
      if (a.kind === 'none') {
        if (!clip.blend) throw new PlanError('That clip has no blend.');
        delete clip.blend;
      } else {
        if (a.length === undefined) throw new PlanError('Give the length of the blend.');
        clip.blend = makeBlend({ kind: a.kind, length: a.length, unit: a.unit, hold: a.hold });
      }
      d.touch(clip.start);
      d.say(
        where(d, clip) +
          ' · ' +
          (clip.blend
            ? blendNames[clip.blend.kind].toLowerCase() + ' over ' + a.length + ' ' + a.unit
            : 'cut in without a blend'),
      );
    },
  },
);

// ------------------------------------------------------------ one part, partway through a clip

const partTrouble =
  'That change does not fit between the other changes of that part. Leave at least 0.05 s for each look.';
function partOf(d: Draft, key: string, part: string | number) {
  const { clip } = clipOf(d, key);
  const { item } = pick(clip.segments, part, 'part');
  const tm = tempoMapOf(d.show.tempo);
  const ms = (value: number, unit: 'counts' | 'seconds') =>
    tm.beatToMs(clip.start) + clockMs({ value, unit }, clip.start, tm);
  d.touch(clip.start);
  return { clip, part: item, ms, at: { clipId: clip.id, part: item.name } };
}
const later = ability(
  'later',
  { clip: ref, part: nth, at: inClip.min(0.001), unit: unit.default('counts'), light: lit },
  {
    refs: clipRef,
    about:
      '{"op":"later","clip":"‹clip›","part":1,"at":4,"unit":"counts","light":{"effect":"solid","color":"#FFD700"}} changes one part of a split clip partway through, while the other parts carry on. at is after the clip starts. A part in a lighting step takes the same as "later":[{"at":4,"light":{...}}]. Parts whose effects move must change together or be Solid, because a receiver restarts the whole strip.',
    run(d, a) {
      const { clip, part, ms, at } = partOf(d, a.clip, a.part);
      if ((part.later?.length ?? 0) >= MAX_CHANGES)
        throw new PlanError('A part changes at most ' + MAX_CHANGES + ' times in a clip.', {
          code: 'budget_exceeded',
        });
      const look = stripLook(a.light, 'Parts');
      attempt(partTrouble, () => addChange(d.show, [at], ms(a.at, a.unit), a.unit, look));
      d.say(
        where(d, clip) + ' · ' + part.name + ' changes after ' + a.at + ' ' + a.unit + ' to ' + lookWords(look),
      );
    },
  },
);
const laterNumber = z.number().int().min(1).max(MAX_CHANGES);
const editLater = ability(
  'editLater',
  {
    clip: ref,
    part: nth,
    later: laterNumber,
    at: inClip.min(0.001).optional(),
    unit: unit.optional(),
    light: lit.optional(),
  },
  {
    refs: clipRef,
    about:
      '{"op":"editLater","clip":"‹clip›","part":1,"later":1,"at":6} moves a later look, or changes it with "light":{...}. later counts them from 1, in the order clips lists them. What finished at that moment still does.',
    run(d, a) {
      const { clip, part, ms, at } = partOf(d, a.clip, a.part);
      const change = part.later?.[a.later - 1];
      if (!change) throw new PlanError('That part has no such later look.', { code: 'unknown_ref' });
      if (a.at === undefined && a.unit === undefined && !a.light)
        throw new PlanError('Say what to change about the later look.');
      const target = { ...at, index: a.later };
      attempt(partTrouble, () => {
        if (a.unit) keepChange(d.show, [target], a.unit);
        if (a.at !== undefined) moveChange(d.show, [target], ms(a.at, a.unit ?? change.at.unit));
        if (a.light) changeLookOf(d.show, target, stripLook(a.light, 'Parts'));
      });
      d.say(
        where(d, clip) +
          ' · ' +
          part.name +
          ' · later look ' +
          a.later +
          ' at ' +
          +change.at.value.toFixed(3) +
          ' ' +
          change.at.unit +
          ' · ' +
          lookWords(change),
      );
    },
  },
);
const deleteLater = ability(
  'deleteLater',
  { clip: ref, part: nth, later: laterNumber },
  {
    refs: clipRef,
    about:
      '{"op":"deleteLater","clip":"‹clip›","part":1,"later":1} removes a later look. The look before it carries on.',
    run(d, a) {
      const { clip, part, at } = partOf(d, a.clip, a.part);
      if (!part.later?.[a.later - 1])
        throw new PlanError('That part has no such later look.', { code: 'unknown_ref' });
      attempt(partTrouble, () => removeLook(d.show, [{ ...at, index: a.later }]));
      d.say(where(d, clip) + ' · ' + part.name + ' · remove later look ' + a.later);
    },
  },
);

// ------------------------------------------------------------ clips

const deleteClip = ability(
  'deleteClip',
  { clip: ref },
  {
    refs: clipRef,
    about: '{"op":"deleteClip","clip":"‹clip›"} deletes a clip. Tracks below may show through.',
    run(d, a) {
      const { clip } = clipOf(d, a.clip);
      d.show.clips = d.show.clips.filter((c) => c !== clip);
      d.touch(clip.start);
      d.say(where(d, clip) + ' · delete ' + (clip.segments ? 'split strip' : effectName(clip)));
    },
  },
);
const clear = ability(
  'clear',
  { from: beat, to: beat, track: ref.optional() },
  {
    refs: { track: 'track' },
    about:
      '{"op":"clear","track":"‹track›","from":16,"to":24} removes lighting between two beats. Clips that reach outside keep their other ends. Without track it clears every track that is not locked.',
    run(d, a) {
      const { show } = d;
      if (a.to <= a.from) throw new PlanError('to must come after from.');
      const track = a.track === undefined ? null : find(show.tracks, a.track);
      if (track?.lock) throw new PlanError('Choose an unlocked track.', { code: 'locked_track' });
      const on = track ? [track] : show.tracks.filter((t) => !t.lock);
      const hit = show.clips.filter(
        (c) => on.some((t) => t.id === c.trackId) && c.start < a.to && c.start + c.length > a.from,
      );
      if (!hit.length) throw new PlanError('There is no lighting to clear there.');
      show.clips = clearSpan(show.clips, on, a.from, a.to, tempoMapOf(show.tempo));
      d.touch(a.from);
      d.say(
        'Clear beats ' +
          span(a.from, a.to - a.from) +
          ' on ' +
          (track?.name ?? 'every unlocked track') +
          ' · ' +
          count(hit.length, 'clip'),
      );
    },
  },
);
const splitClip = ability(
  'splitClip',
  { clip: ref, beat, as: label.optional() },
  {
    refs: clipRef,
    about:
      '{"op":"splitClip","clip":"‹clip›","beat":12,"as":"second half"} cuts a clip in two at a beat of the show. The first piece keeps the ref. as is optional and names the second piece for later actions in this draft, in place of a clip.',
    run(d, a) {
      const { clip } = clipOf(d, a.clip);
      if (a.beat - clip.start < 0.125 || clip.start + clip.length - a.beat < 0.125)
        throw new PlanError('Split a clip at least 0.125 beats from its ends.');
      const piece = { ...laterPiece(clip, a.beat, tempoMapOf(d.show.tempo)), id: newId('clip') };
      const was = where(d, clip);
      clip.length = a.beat - clip.start;
      d.show.clips.push(structuredClone(piece));
      nameClip(d, a.as, piece.id);
      d.say(was + ' · split at beat ' + a.beat);
    },
  },
);
/** Lets a later action in the same draft change a clip that had no ref yet. */
export function nameClip(d: Draft, name: string | undefined, id: string | undefined) {
  if (name === undefined || id === undefined) return;
  const key = name.trim().toLowerCase();
  if (d.clips.has(key) || d.show.clips.some((c) => c.id === name))
    throw new PlanError('Choose another name in "as". That one is taken.');
  d.clips.set(key, id);
}
const copy = ability(
  'copy',
  {
    clips: z.array(ref).min(1).max(256),
    start: beat,
    track: ref.optional(),
    repeats: z.number().int().min(1).max(64).default(1),
    as: label.optional(),
  },
  {
    refs: { clips: 'clip', track: 'track' },
    about:
      '{"op":"copy","clips":["‹clip›"],"start":32,"track":"‹track›","repeats":2} copies clips with everything they play, layers and blends included. Several keep their spacing, and the earliest one lands on start. They stay on their own tracks unless you give track. Copies replace what was there. repeats is optional. "as":"echo" names a single copy for later actions in this draft.',
    run(d, a) {
      const { show } = d;
      const sources = a.clips.map((c) => {
        // A locked track can still be copied from.
        const id = d.clips.get(c.trim().toLowerCase());
        return structuredClone(id === undefined ? find(show.clips, c) : clipOf(d, c).clip);
      });
      if (a.as !== undefined && (sources.length > 1 || a.repeats > 1))
        throw new PlanError('"as" names one copy of one clip.');
      const to = a.track === undefined ? null : find(show.tracks, a.track);
      const first = Math.min(...sources.map((c) => c.start));
      const block = Math.max(...sources.map((c) => c.start + c.length)) - first;
      const end = a.start + block * a.repeats;
      if (end > show.lengthBeats + 1e-9)
        throw new PlanError(
          'The copies would end at beat ' + +end.toFixed(3) + ', after the show ends at ' + show.lengthBeats + '.',
        );
      const tm = tempoMapOf(show.tempo);
      const old = new Set(show.clips);
      let made = '';
      const overlapped = new Set<Clip>();
      for (let i = 0; i < a.repeats; i++)
        for (const clip of sources) {
          const track = to ?? show.tracks.find((t) => t.id === clip.trackId)!;
          if (track.lock) throw new PlanError('Choose an unlocked track.', { code: 'locked_track' });
          const start = a.start + i * block + clip.start - first;
          const stop = start + clip.length;
          for (const c of show.clips)
            if (old.has(c) && c.trackId === track.id && c.start < stop && c.start + c.length > start)
              overlapped.add(c);
          const [added] = sequenceClips([layeredStep(clip)], track.id, start);
          show.clips = [...clearSpan(show.clips, [track], start, stop, tm), added!];
          made = added!.id;
        }
      nameClip(d, a.as, made);
      d.touch(a.start);
      d.say(
        'Copy ' +
          count(sources.length, 'clip') +
          ' to beats ' +
          span(a.start, block * a.repeats) +
          (to ? ' on ' + to.name : '') +
          (a.repeats > 1 ? ' × ' + a.repeats : '') +
          (overlapped.size ? ' · replaces lighting in ' + count(overlapped.size, 'clip') : ''),
      );
    },
  },
);

// ------------------------------------------------------------ colors

const swatch = z.object({ color: hex, name: z.string().trim().max(32).default('') }).strict();
const paletteItem = (show: Show, key: string) => {
  const item = find(
    (show.library ?? []).filter((s) => s.kind === 'palette'),
    key,
  );
  return { item, colors: item.versions.at(-1)!.colors };
};
function paint(look: Look, colors: PaletteColor[]) {
  if (look.custom) {
    look.custom.color = usePaletteColors(look.custom.color, colors);
    return true;
  }
  const uses = EFFECTS[look.effect]?.params ?? [];
  if (!uses.includes('color')) return false;
  look.params.color = colors[0]!.color;
  if (uses.includes('color2') && colors[1]) look.params.color2 = colors[1].color;
  look.keys?.forEach((k, i, all) => {
    k.color = colors[Math.round((i * (colors.length - 1)) / (all.length - 1))]!.color;
  });
  return true;
}
const recolor = ability(
  'recolor',
  {
    clips: z.array(ref).min(1).max(512),
    colors: z.array(hex).min(1).max(16).optional(),
    palette: ref.optional(),
    part: nth.optional(),
    layer: nth.optional(),
  },
  {
    refs: { clips: 'clip', palette: 'palette' },
    about:
      '{"op":"recolor","clips":["‹clip›"],"colors":["#0044FF","#FFFFFF"]} changes only colors and keeps the rest of each look. Use "palette":"‹palette›" for a saved one. A built-in effect takes the first two. A custom effect takes them all, in order. "part":1 or "layer":1 limits it. Without either it covers every part, but no layers.',
    run(d, a) {
      if ((a.colors === undefined) === (a.palette === undefined)) throw new PlanError('Give colors or a palette.');
      const saved = a.palette === undefined ? null : paletteItem(d.show, a.palette);
      const colors = saved?.colors ?? a.colors!.map((color) => ({ color, name: '' }));
      if (a.part !== undefined && a.layer !== undefined) throw new PlanError('Choose a part or a layer.');
      let painted = 0;
      for (const key of a.clips) {
        const { clip } = clipOf(d, key);
        const part = a.part === undefined ? null : pick(clip.segments, a.part, 'part').item;
        const looks: Look[] =
          a.layer !== undefined
            ? [pick(clip.layers, a.layer, 'layer').item]
            : part
              ? [part, ...(part.later ?? [])]
              : looksIn(clip);
        if (looks.filter((look) => paint(look, colors)).length) painted++;
        d.touch(clip.start);
      }
      if (!painted) throw new PlanError('Those effects have no colors to change.');
      d.say(
        'Recolor ' +
          count(painted, 'clip') +
          ' with ' +
          (saved ? 'palette ' + saved.item.name + ' · ' : '') +
          colors.map((c) => c.color.toUpperCase()).join(', '),
      );
    },
  },
);
const palette = ability(
  'palette',
  {
    palette: ref.optional(),
    name: label.optional(),
    colors: z.array(swatch).min(1).max(16).optional(),
    clip: ref.optional(),
  },
  {
    refs: { palette: 'palette', clip: 'clip' },
    makes: 'palette',
    about:
      '{"op":"palette","name":"Fall","colors":[{"color":"#8B2500","name":"Rust"},{"color":"#FFB347"}]} saves colors to use again. Color names are optional. "clip":"‹clip›" takes the colors of its custom effect instead. With "palette":"‹palette›" it adds a version or renames one.',
    run(d, a) {
      const { show } = d;
      const old = a.palette === undefined ? null : paletteItem(show, a.palette).item;
      let colors = a.colors;
      if (a.clip !== undefined) {
        if (colors) throw new PlanError('Give colors or a clip to take them from.');
        const { clip } = clipOf(d, a.clip);
        const custom = looksIn(clip).find((l) => l.custom)?.custom;
        if (!custom) throw new PlanError('That clip has no custom effect to take colors from.');
        colors = paletteOf(custom.color);
      }
      if (!old) {
        if (!a.name || !colors) throw new PlanError('Give the palette a name and colors.');
        checkNewName(
          (show.library ?? []).filter((s) => s.kind === 'palette'),
          a.name,
          'palette',
        );
      } else if (!a.name && !colors) throw new PlanError('Give the palette a new name or new colors.');
      const was = old?.name;
      if (old && a.name) {
        checkNewName(
          (show.library ?? []).filter((s) => s.kind === 'palette' && s !== old),
          a.name,
          'palette',
        );
        old.name = a.name;
      }
      const name = a.name ?? was!;
      if (colors)
        attempt(
          'The show has no room for another saved item.',
          () => saveToLibrary(show, { kind: 'palette', name, note: '', version: { colors: colors! } }),
          'budget_exceeded',
        );
      d.say(
        (old ? 'Change palette ' + was + (name !== was ? ' · rename to ' + name : '') : 'Save palette ' + name) +
          (colors ? ' · ' + colors.map((c) => c.color.toUpperCase()).join(', ') : ''),
      );
    },
  },
);
const deletePalette = ability(
  'deletePalette',
  { palette: ref },
  {
    refs: { palette: 'palette' },
    about: '{"op":"deletePalette","palette":"‹palette›"} deletes a saved palette. Lighting keeps its colors.',
    run(d, a) {
      const { item } = paletteItem(d.show, a.palette);
      removeSaved(d.show, item.id);
      d.say('Delete palette ' + item.name);
    },
  },
);

// ------------------------------------------------------------ saved effects and sequences

function savedHere(show: Show, key: string) {
  const own = (show.library ?? []).filter(isEffect);
  if (!own.some((s) => s.id === key || s.name.toLowerCase() === key.toLowerCase()))
    throw new PlanError('That effect is not saved in this show.', {
      code: 'unknown_ref',
      plain:
        'That effect is not saved in this show. Effects kept only on this computer are changed by the user, under Effects.',
    });
  return find(own, key);
}
const full = 'That effect has no room for another version, or the show for another saved item.';
const saveEffect = ability(
  'saveEffect',
  {
    clip: ref,
    part: nth.optional(),
    layer: nth.optional(),
    name: label.max(32).optional(),
    effect: ref.optional(),
    keep: z.boolean().default(false),
  },
  {
    refs: { clip: 'clip', effect: 'effect' },
    makes: 'effect',
    about:
      '{"op":"saveEffect","clip":"‹clip›","name":"Gold sweep"} saves what a clip plays, to place again with placeEffect. Any effect works, and so does a whole split or layered clip. "part":1 or "layer":1 saves only that. Use "effect":"‹effect›" instead of name to add a version to a saved one. "keep":true also keeps it in My effects for every show.',
    run(d, a) {
      const { show } = d;
      const { clip } = clipOf(d, a.clip);
      if (a.part !== undefined && a.layer !== undefined) throw new PlanError('Choose a part or a layer.');
      const old = a.effect === undefined ? null : savedHere(show, a.effect);
      if ((a.name === undefined) === !old)
        throw new PlanError('Give the effect a name, or a saved effect to add a version to.');
      const name = old?.name ?? a.name!;
      const target =
        a.layer !== undefined
          ? pick(clip.layers, a.layer, 'layer').item
          : a.part !== undefined
            ? pick(clip.segments, a.part, 'part').item
            : null;
      const whole = !target && !!(clip.segments || clip.layers);
      const leds = (target && 'leds' in target ? target.leds : null) ?? ledsOf(show, clip) ?? 164;
      if (!old) checkNewName((show.library ?? []).filter(isEffect), name, 'effect');
      else if (old.kind !== (whole ? 'layered' : 'effect'))
        throw new PlanError(
          'One of those is a single effect and the other is built from parts or layers. Save it under a new name.',
        );
      let id: string;
      if (whole) {
        ({ id } = attempt(
          full,
          () =>
            saveToLibrary(show, { kind: 'layered', name, note: '', version: { leds, step: layeredStep(clip) } }),
          'budget_exceeded',
        ));
      } else {
        const look: Look = target ?? clip;
        if (EFFECTS[look.effect]!.kind === 'compiled')
          throw new PlanError('Effects that cross the field cannot be saved.');
        const { version, fit } = savedLook(look, leds, name);
        const made = attempt(
          full,
          () => saveToLibrary(show, { kind: 'effect', name, note: '', version }),
          'budget_exceeded',
        );
        id = made.id;
        look.saved = { ...made, fit };
        if (look.custom) look.custom.name = name;
      }
      d.say((old ? 'Save a new version of “' : 'Save effect “') + name + '” from ' + where(d, clip));
      if (a.keep) keepToo(d, id, name);
    },
  },
);
function keepToo(d: Draft, id: string, name: string) {
  d.keep(id);
  d.say('Keep “' + name + '” in My effects on this computer. Undo does not remove it from there');
}
const editEffect = ability(
  'editEffect',
  {
    effect: ref,
    name: label.max(32).optional(),
    note: z.string().trim().max(240).optional(),
    light: lit.optional(),
    leds: z.number().int().min(1).max(4096).optional(),
    updateUses: z.boolean().default(false),
    keep: z.boolean().default(false),
  },
  {
    refs: { effect: 'effect' },
    renames: 'effect',
    about:
      '{"op":"editEffect","effect":"‹effect›","light":{"effect":"custom","design":{"color":{"stops":[{"at":0,"color":"#FFD700"}]},"motion":null,"brightness":{"high":200}}},"updateUses":true} changes an effect saved in this show. light adds a new version and older ones stay. "updateUses":true also gives it to every copy on the timeline that came from that effect. name renames it and note describes it. "keep":true also updates it in My effects. An effect that is only in My effects has to be placed or saved in this show first.',
    run(d, a) {
      const { show } = d;
      const item = savedHere(show, a.effect);
      if (a.name === undefined && a.note === undefined && !a.light && !a.updateUses && !a.keep)
        throw new PlanError('Say what to change about the effect.');
      const said = ['Change saved effect “' + item.name + '”'];
      if (a.name !== undefined) {
        checkNewName(
          (show.library ?? []).filter((s) => isEffect(s) && s !== item),
          a.name,
          'effect',
        );
        renameEffect(item, a.name);
        said.push('rename to “' + a.name + '”');
      }
      if (a.note !== undefined) {
        item.note = a.note;
        said.push('new note');
      }
      if (a.light) {
        if (item.kind !== 'effect')
          throw new PlanError(
            'That saved effect is built from parts or layers. Change a clip and use saveEffect.',
          );
        if (item.versions.length >= MAX_VERSIONS)
          throw new PlanError('A saved effect has at most ' + MAX_VERSIONS + ' versions.', {
            code: 'budget_exceeded',
          });
        const look = stripLook(a.light, 'Saved effects');
        item.versions.push(savedLook(look, a.leds ?? newest(item).leds, item.name).version);
        said.push('version ' + item.versions.length + ' · ' + lookWords(look));
      }
      d.say(said.join(' · '));
      if (a.updateUses) {
        if (item.kind !== 'effect') throw new PlanError('Only copies of a single effect can be updated.');
        const version = item.versions.length;
        const uses = usesOf(show, item.id).filter((u) => u.link.version !== version || u.changes.length);
        const open = uses.filter((u) => !u.locked);
        attempt('Those copies cannot be updated.', () =>
          updateUses(
            show,
            item.id,
            open.map((u) => u.place),
            version,
          ),
        );
        for (const { place } of open)
          if (place.in === 'clip') d.touch(show.clips.find((c) => c.id === place.id)!.start);
        const changed = open.filter((u) => u.changes.length).length;
        d.say(
          'Update ' +
            count(open.length, 'placed copy').replace('copys', 'copies') +
            ' of “' +
            item.name +
            '”' +
            (changed ? ' · ' + changed + ' had changes of their own, which are replaced' : '') +
            (uses.length > open.length ? ' · leave ' + (uses.length - open.length) + ' on locked tracks' : ''),
        );
      }
      if (a.keep) keepToo(d, item.id, item.name);
    },
  },
);
const deleteEffect = ability(
  'deleteEffect',
  { effect: ref },
  {
    refs: { effect: 'effect' },
    about:
      '{"op":"deleteEffect","effect":"‹effect›"} removes a saved effect from this show. Copies on the timeline keep playing. My effects stays as it is.',
    run(d, a) {
      const item: SavedItem = savedHere(d.show, a.effect);
      removeSaved(d.show, item.id);
      d.say('Remove saved effect “' + item.name + '” from this show. Placed copies stay');
    },
  },
);
const editSequence = ability(
  'editSequence',
  { sequence: ref, name: label.optional(), steps: z.array(step).min(1).max(128).optional() },
  {
    refs: { sequence: 'sequence' },
    renames: 'sequence',
    about:
      '{"op":"editSequence","sequence":"‹sequence›","name":"Ocean 2","steps":[{"length":4,"effect":"wipe","color":"#0088FF"}]} renames a saved sequence or replaces its steps, as in lighting. Lighting it placed before stays as it is.',
    run(d, a) {
      const all = d.show.sequences ?? [];
      const old = find(all, a.sequence);
      if (!a.name && !a.steps) throw new PlanError('Give the sequence a new name or new steps.');
      if (a.name)
        checkNewName(
          all.filter((s) => s !== old),
          a.name,
          'sequence',
        );
      const steps = a.steps?.map(makeStep) ?? old.steps;
      saveSequence(d.show, { id: old.id, name: a.name ?? old.name, steps });
      d.say(
        'Change saved sequence ' +
          old.name +
          (a.name ? ' · rename to ' + a.name : '') +
          (a.steps ? ' · ' + count(steps.length, 'step') + ', ' + +totalBeats(steps).toFixed(3) + ' beats' : ''),
      );
    },
  },
);
const deleteSequence = ability(
  'deleteSequence',
  { sequence: ref },
  {
    refs: { sequence: 'sequence' },
    about: '{"op":"deleteSequence","sequence":"‹sequence›"} deletes a saved sequence. Lighting it placed stays.',
    run(d, a) {
      const old = find(d.show.sequences ?? [], a.sequence);
      d.show.sequences = d.show.sequences!.filter((s) => s !== old);
      d.say('Delete saved sequence ' + old.name);
    },
  },
);

export const lightAbilities = [
  layer,
  editLayer,
  deleteLayer,
  blend,
  later,
  editLater,
  deleteLater,
  deleteClip,
  clear,
  splitClip,
  copy,
  recolor,
  palette,
  deletePalette,
  saveEffect,
  editEffect,
  deleteEffect,
  editSequence,
  deleteSequence,
];
