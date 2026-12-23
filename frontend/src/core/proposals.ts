import { z } from 'zod';
import { animations, presetKeys } from './animation';
import { compileShow, exportReadiness } from './compile';
import { CUSTOM } from './customEffect';
import { effectDesign } from './effectDesign';
import { EFFECTS, paramsFor } from './effects';
import { newId } from './ids';
import { MAX_SAVED, savedLook } from './library';
import { CUE_SLOTS, FIELD, type CustomEffect, type Id, type Show, type SequenceStep } from './model';
import { aboutEffect, adoptEffect, isEffect, quickStep, type Reusable } from './myEffects';
import { addGroup } from './roster';
import { routes } from './props';
import { animationKeys, showSchema } from './schema';
import { planSequence, saveSequence, totalBeats } from './sequences';
import { targetProfile } from './sequenceStart';
import { placeSet, shapes } from './studio';
import { sortedSets, moveDuration, countsForSeconds } from './drill';
import { clockOf, holdHits } from './music';
import { tempoMapOf } from './tempo';
import { insertionInfo, type NewSetTiming } from './drillEdit';

/** Why a draft could not be made. An app that may not read names gets `plain`, or the meaning of `check`. */
export class PlanError extends Error {
  readonly code: string;
  /** The same reason without a name, label or saved ID from the project. */
  readonly plain?: string;
  /** The compiler check that failed, when its message may quote the project. */
  readonly check?: string;
  constructor(message: string, reason: { code?: string; plain?: string; check?: string } = {}) {
    super(message);
    this.code = reason.code ?? 'bad_change';
    this.plain = reason.plain ?? (reason.check ? undefined : message);
    this.check = reason.check;
  }
}

const label = z.string().trim().min(1).max(80);
const ref = z.string().min(1).max(160);
const beat = z.number().finite().min(0).max(100000);
const hex = z.string().regex(/^#[0-9a-f]{6}$/i);
export const light = z
  .object({
    effect: z
      .string()
      .refine((id) => Object.hasOwn(EFFECTS, id), 'Unknown effect')
      .refine((id) => EFFECTS[id]?.kind !== 'design', 'A custom effect needs its design'),
    color: hex.optional(),
    color2: hex.optional(),
    speed: z.number().min(0.05).max(5).optional(),
    width: z.number().min(0.05).max(1).optional(),
    reverse: z.boolean().optional(),
    direction: z.enum(['lr', 'rl', 'fb', 'co']).optional(),
    animation: z.enum(animations).optional(),
    keys: animationKeys.optional(),
  })
  .strict();
const designed = z.object({ effect: z.literal(CUSTOM), design: effectDesign }).strict();
const has = (value: unknown, key: string) => !!value && typeof value === 'object' && key in value;
const isCustom = (value: unknown) => has(value, 'effect') && (value as { effect: unknown }).effect === CUSTOM;
/** Checks against the one shape that was meant, so a mistake is named instead of only “Invalid input”. */
function oneOf<T extends z.ZodTypeAny>(choose: (value: unknown) => T) {
  return z.unknown().transform((value, ctx): z.output<T> => {
    const r = choose(value).safeParse(value);
    if (r.success) return r.data as z.output<T>;
    r.error.issues.forEach((issue) => ctx.addIssue(issue));
    return z.NEVER;
  }) as z.ZodType<z.output<T>, z.ZodTypeDef, z.input<T>>;
}
const part = z.object({ name: label.max(32), leds: z.number().int().min(1).max(4096) });
const length = beat.min(0.125);
const lit = oneOf((v) => (isCustom(v) ? designed : light));
const partStep = { plain: light.extend(part.shape), custom: designed.extend(part.shape) };
const wholeStep = {
  plain: light.extend({ length }),
  custom: designed.extend({ length }),
  parts: z
    .object({
      length,
      parts: z
        .array(oneOf((v) => (isCustom(v) ? partStep.custom : partStep.plain)))
        .min(2)
        .max(64),
    })
    .strict(),
};
const step = oneOf((v) => (has(v, 'parts') ? wholeStep.parts : isCustom(v) ? wholeStep.custom : wholeStep.plain));
const placement = { track: ref, start: beat, repeats: z.number().int().min(1).max(64).default(1) };
const timing = { counts: beat.optional(), seconds: beat.optional() };
const action = z.discriminatedUnion('op', [
  z
    .object({
      op: z.literal('lighting'),
      ...placement,
      steps: z.array(step).min(1).max(128),
      saveAs: label.optional(),
    })
    .strict(),
  z.object({ op: z.literal('place'), ...placement, sequence: ref }).strict(),
  z.object({ op: z.literal('relight'), clip: ref, part: label.optional(), light: lit }).strict(),
  z.object({ op: z.literal('group'), name: label, performers: z.array(ref).min(1).max(1024) }).strict(),
  z.object({ op: z.literal('track'), name: label, group: ref }).strict(),
  z
    .object({
      op: z.literal('formation'),
      beat,
      shape: z.enum([...shapes, 'Snapshot']),
      name: label.optional(),
      ...timing,
    })
    .strict(),
  z.object({ op: z.literal('move'), beat, ...timing }).strict(),
  z
    .object({
      op: z.literal('position'),
      beat,
      performer: ref,
      x: z.number().min(0).max(FIELD.length),
      y: z.number().min(0).max(FIELD.width),
    })
    .strict(),
  z.object({ op: z.literal('marker'), beat, name: label, cue: z.enum(CUE_SLOTS).optional() }).strict(),
  z
    .object({
      op: z.literal('tempo'),
      beat,
      bpm: z.number().min(20).max(400),
      meter: z.number().int().min(1).max(32).optional(),
    })
    .strict(),
  z
    .object({
      op: z.literal('layout'),
      profile: ref,
      route: z.enum(['Staff', 'Flag', 'Arch', 'Ring', 'Star', 'Wings']).optional(),
      parts: z.array(part.strict()).min(1).max(64),
    })
    .strict(),
  z.object({ op: z.literal('extend'), length: beat.positive() }).strict(),
  z.object({ op: z.literal('shorten'), length: beat.min(1) }).strict(),
  z
    .object({
      op: z.literal('clip'),
      clip: ref,
      start: beat.optional(),
      length: length.optional(),
      track: ref.optional(),
    })
    .strict(),
  z.object({ op: z.literal('editMarker'), marker: ref, beat: beat.optional(), name: label.optional() }).strict(),
  z
    .object({
      op: z.literal('newEffect'),
      name: label.max(32),
      design: effectDesign,
      leds: z.number().int().min(1).max(4096).optional(),
      keep: z.boolean().default(false),
    })
    .strict(),
  z
    .object({
      op: z.literal('placeEffect'),
      effect: ref,
      track: ref,
      start: beat,
      length: length.optional(),
      repeats: z.number().int().min(1).max(64).default(1),
    })
    .strict(),
]);

export const MAX_PROPOSAL_ACTIONS = 96;
export type ProposalAction = z.input<typeof action>;
const batch = z.array(action).min(1).max(MAX_PROPOSAL_ACTIONS);

function checkNewName(items: { id: string; name: string }[], name: string, kind: string) {
  // A subsequent action can refer to the new item by name. Never redirect it to an existing ID.
  if (items.some((item) => item.id === name || item.name.trim().toLowerCase() === name.toLowerCase()))
    throw new PlanError('Choose a new ' + kind + ' name.', { code: 'name_taken' });
}

function find<T extends { id: string; name?: string; label?: string }>(items: T[], key: string) {
  const exact = items.find((i) => i.id === key);
  if (exact) return exact;
  const matches = items.filter((i) => (i.name ?? i.label)?.toLowerCase() === key.toLowerCase());
  if (matches.length !== 1)
    throw new PlanError('Unknown or ambiguous reference “' + key + '”. Use its ID.', {
      code: 'unknown_ref',
      plain: 'An earlier change in this draft removed something that a later one needs.',
    });
  return matches[0]!;
}
export function effectStep(input: z.infer<typeof light>, length: number): SequenceStep {
  const { effect, animation, keys, ...params } = input;
  const def = EFFECTS[effect]!;
  for (const key of Object.keys(params))
    if (!def.params.some((p) => p === key)) throw new PlanError(def.name + ' does not support ' + key + '.');
  const result: SequenceStep = { effect, length, params: paramsFor(effect, params) };
  if (animation && keys) throw new PlanError('Choose an animation preset or custom keyframes.');
  if (animation || keys) {
    if (def.kind !== 'native') throw new PlanError('Animations require a strip effect.');
    result.keys = animation ? presetKeys(result, animation) : keys!;
  }
  return result;
}
function anyStep(input: z.infer<typeof light> | z.infer<typeof designed>, length: number): SequenceStep {
  if (!('design' in input)) return effectStep(input, length);
  return { effect: CUSTOM, params: {}, length, custom: input.design };
}
function makeStep(input: z.infer<typeof step>): SequenceStep {
  const { length, ...value } = input;
  if (!('parts' in value)) return anyStep(value, length);
  return {
    effect: 'segments',
    length,
    params: {},
    segments: value.parts.map(({ name, leds, ...light }) => {
      if (EFFECTS[light.effect]!.kind === 'compiled') throw new PlanError('Parts require strip effects.');
      const { effect, params, keys, custom } = anyStep(light, length);
      return { name, leds, effect, params, ...(keys && { keys }), ...(custom && { custom }) };
    }),
  };
}

export interface Proposal {
  show: Show;
  /** As planned, so a revision can start from them. A new show begins with newShow. */
  actions: (z.output<typeof action> | ({ op: 'newShow' } & Record<string, unknown>))[];
  readiness: ReturnType<typeof exportReadiness>;
  changes: string[];
  start: number;
  warnings: string[];
  /** Effects it saves in the show that also join My effects on this computer when somebody applies it. */
  keeps: Id[];
  /** It is a show of its own, and takes the place of the open one. */
  newShow?: true;
}

const span = (from: number, length: number) => +from.toFixed(3) + '–' + +(from + length).toFixed(3);
/** The parts of a custom effect somebody would want to check before using it. */
const describeDesign = (custom: CustomEffect) => {
  const about = aboutEffect({
    id: '',
    kind: 'effect',
    name: '',
    note: '',
    versions: [{ leds: 1, look: { effect: CUSTOM, params: {}, custom } }],
  });
  return (
    about.map((line) => line.replace(/ · set up on .*$/, '')).join(' · ') +
    ' · ' +
    custom.color.stops.map((s) => s.color.toUpperCase()).join(', ')
  );
};

/** What a shorter show no longer plays. */
export function pastEnd({ clips, marks, drill, lengthBeats: end }: Show) {
  return {
    cut: clips.filter((c) => c.start < end && c.start + c.length > end + 1e-9).length,
    clips: clips.filter((c) => c.start >= end).length,
    marks: marks.filter((m) => m.beat >= end).length,
    sets: drill.filter((s) => s.beat > end).length,
  };
}

/** Validate one ordered batch, then build an isolated candidate. No editor or provider access. */
export function planProposal(
  base: Show,
  input: unknown,
  newSet?: NewSetTiming,
  /** Saved effects from outside the show that placeEffect may use. */
  effects: Reusable[] = [],
): Proposal {
  if (Array.isArray(input) && input.length > MAX_PROPOSAL_ACTIONS)
    throw new PlanError('Choose at most ' + MAX_PROPOSAL_ACTIONS + ' actions per proposal.');
  const parsed = batch.safeParse(input);
  if (!parsed.success) {
    const issue = parsed.error.issues[0]!;
    throw new PlanError('Invalid suggestion at ' + ['actions', ...issue.path].join('.') + ' — ' + issue.message);
  }
  const actions = parsed.data;
  // A request from New Drill Set may only propose positions for its one open beat.
  if (newSet) {
    const { beat, label, moveCounts } = newSet;
    const { error, gap } = insertionInfo(base, beat);
    if (!label.trim() || label.trim().length > 80) throw new PlanError('Enter a set name of up to 80 characters.');
    if (error || !Number.isFinite(moveCounts) || moveCounts < 0 || moveCounts > gap)
      throw new PlanError(error || 'Invalid move duration.');
    if (actions.some((a, i) => (a.op !== 'position' && !(i === 0 && a.op === 'formation')) || a.beat !== beat))
      throw new PlanError('Ask for just one formation at beat ' + beat + '.');
    const first = actions[0]!;
    if (first.op === 'formation') actions.shift();
    actions.unshift({
      op: 'formation',
      shape: first.op === 'formation' ? first.shape : 'Snapshot',
      beat,
      name: label.trim(),
      counts: moveCounts,
    });
    if (beat > base.lengthBeats) actions.unshift({ op: 'extend', length: beat });
  }
  const show = structuredClone(base);
  const changes: string[] = [];
  const keeps: Id[] = [];
  const moved = new Set<Id>();
  let start = Infinity;
  for (const a of actions) {
    if ('beat' in a && a.beat !== undefined) {
      if (a.beat > show.lengthBeats) throw new PlanError('Beat ' + a.beat + ' is outside the show.');
      start = Math.min(start, a.beat);
    }
    switch (a.op) {
      case 'extend':
        if (a.length <= show.lengthBeats) throw new PlanError('The proposed length must extend the show.');
        show.lengthBeats = a.length;
        changes.push('Extend show to ' + a.length + ' beats');
        break;
      case 'shorten': {
        if (a.length >= show.lengthBeats) throw new PlanError('The proposed length must shorten the show.');
        const before = show.lengthBeats;
        show.lengthBeats = a.length;
        start = Math.min(start, a.length);
        changes.push('Shorten show from ' + before + ' to ' + a.length + ' beats');
        // The same as shortening it by hand. Nothing is deleted, so a longer show has it all back.
        const { cut, clips, marks, sets } = pastEnd(show);
        const left = [
          clips && clips + ' clip(s)',
          marks && marks + ' marker(s)',
          sets && sets + ' drill set(s)',
        ].filter(Boolean);
        if (cut) changes.push(cut + ' clip(s) run past the new end and stop there');
        if (left.length)
          changes.push(left.join(', ') + ' come after the new end. They stay in the project but never play');
        break;
      }
      case 'clip': {
        const clip = find(show.clips, a.clip);
        const from = find(show.tracks, clip.trackId);
        const to = a.track === undefined ? from : find(show.tracks, a.track);
        if (from.lock || to.lock) throw new PlanError('Choose an unlocked track.', { code: 'locked_track' });
        if (a.start === undefined && a.length === undefined && a.track === undefined)
          throw new PlanError('Give a clip a new start, length or track.');
        const was = { start: clip.start, length: clip.length };
        const next = { start: a.start ?? clip.start, length: a.length ?? clip.length };
        if (next.start + next.length > show.lengthBeats + 1e-9)
          throw new PlanError(
            'That clip would end at beat ' +
              +(next.start + next.length).toFixed(3) +
              ', after the show ends at ' +
              show.lengthBeats +
              '.',
          );
        // Only its place changes, as when somebody drags it. Everything it plays stays the same.
        Object.assign(clip, next, { trackId: to.id });
        start = Math.min(start, was.start, next.start);
        changes.push(
          (next.start !== was.start || to !== from ? 'Move ' : 'Resize ') +
            (clip.segments ? 'split strip' : (clip.custom?.name ?? EFFECTS[clip.effect]?.name ?? clip.effect)) +
            ' on ' +
            from.name +
            (to === from ? '' : ' to ' + to.name) +
            ' · beats ' +
            span(was.start, was.length) +
            ' → ' +
            span(next.start, next.length),
        );
        break;
      }
      case 'editMarker': {
        const mark = find(show.marks, a.marker);
        if (a.beat === undefined && a.name === undefined) throw new PlanError('Give a marker a new name or beat.');
        if (a.beat !== undefined && a.beat >= show.lengthBeats)
          throw new PlanError('Place markers before the end.');
        const was = { ...mark };
        if (a.name !== undefined) mark.label = a.name;
        if (a.beat !== undefined) {
          mark.beat = a.beat;
          moved.add(mark.id);
          start = Math.min(start, was.beat);
        }
        const cues = CUE_SLOTS.filter((slot) => show.cues[slot] === mark.id);
        changes.push(
          'Marker ' +
            was.label +
            (mark.label !== was.label ? ' · rename to ' + mark.label : '') +
            (mark.beat !== was.beat ? ' · move from beat ' + was.beat + ' to ' + mark.beat : '') +
            (cues.length ? ' · keeps cue ' + cues.join(', ') : ''),
        );
        break;
      }
      case 'newEffect': {
        const library = (show.library ??= []);
        checkNewName(library, a.name, 'effect');
        if (library.length >= MAX_SAVED)
          throw new PlanError('This show already has ' + MAX_SAVED + ' saved items.', { code: 'budget_exceeded' });
        const leds = a.leds ?? show.profiles[0]?.ledCount ?? 164;
        const { version } = savedLook({ effect: CUSTOM, params: {}, custom: a.design }, leds, a.name);
        const id = newId('saved');
        library.push({ id, kind: 'effect', name: a.name, note: '', versions: [version] });
        changes.push('Save custom effect “' + a.name + '” in this show · ' + describeDesign(a.design));
        if (a.keep) {
          keeps.push(id);
          changes.push('Keep “' + a.name + '” in My effects on this computer. Undo does not remove it from there');
        }
        break;
      }
      case 'placeEffect': {
        const track = find(show.tracks, a.track);
        // An effect this draft just made comes before a kept one with the same name.
        const own = (show.library ?? []).filter(isEffect);
        const named = own.some((e) => e.id === a.effect || e.name.toLowerCase() === a.effect.toLowerCase());
        const item = effects.find((e) => e.id === a.effect) ?? find(named ? own : effects, a.effect);
        const profile = targetProfile(show, track.id);
        const quick = quickStep(
          item,
          profile ? { leds: profile.ledCount, parts: profile.design?.parts ?? [] } : null,
        );
        if (!quick)
          throw new PlanError(
            '“' + item.name + '” is built from parts that do not match the props on ' + track.name + '.',
            {
              plain: 'That effect is built from parts that do not match the props on that track.',
            },
          );
        const length = a.length ?? Math.min(quick.length ?? 16, (show.lengthBeats - a.start) / a.repeats);
        if (length < 0.125) throw new PlanError('There is no room for that effect before the end of the show.');
        let link;
        try {
          link = adoptEffect(show, item);
        } catch (e) {
          throw new PlanError((e as Error).message, {
            code: 'budget_exceeded',
            plain: 'The show has no room for another saved effect.',
          });
        }
        const placed: SequenceStep = {
          ...quick.step,
          length,
          ...(item.kind === 'effect' && { saved: { ...link, fit: quick.fit! } }),
        };
        const plan = planSequence(show, [placed], track.id, a.start, a.repeats);
        if (plan.error !== undefined) throw new PlanError(plan.error, plan);
        show.clips = plan.clips;
        start = Math.min(start, a.start);
        changes.push(
          track.name +
            ' · beats ' +
            span(a.start, length * a.repeats) +
            ' · ' +
            item.name +
            (a.repeats > 1 ? ' × ' + a.repeats : '') +
            (quick.fitted ? ' · fitted to ' + profile!.ledCount + ' lights' : '') +
            (plan.overlaps ? ' · replaces overlapping lighting in ' + plan.overlaps + ' clip(s)' : ''),
        );
        break;
      }
      case 'relight': {
        const clip = find(show.clips, a.clip);
        const track = find(show.tracks, clip.trackId);
        if (track.lock) throw new PlanError('Choose an unlocked track.', { code: 'locked_track' });
        const targets = clip.segments ? clip.segments.filter((p) => p.name === a.part) : a.part ? [] : [clip];
        if (targets.length !== 1) throw new PlanError('Choose one named part of this clip.');
        const target = targets[0]!;
        const step = anyStep(a.light, clip.length);
        const replaced = target.custom?.name;
        delete target.custom;
        delete target.saved;
        target.effect = step.effect;
        target.params = step.params;
        if (step.keys) target.keys = step.keys;
        else delete target.keys;
        if (step.custom) target.custom = step.custom;
        start = Math.min(start, clip.start);
        changes.push(
          track.name +
            ' · beat ' +
            clip.start +
            (a.part ? ' · ' + a.part : '') +
            (replaced ? ' · ' + (step.custom ? 'replace' : 'remove') + ' custom effect “' + replaced + '”' : '') +
            ('later' in target && target.later ? ' · keep its ' + target.later.length + ' later look(s)' : '') +
            (clip.layers ? ' · keep its ' + clip.layers.length + ' layer(s) on top' : '') +
            ' · replace lighting with ' +
            ('design' in a.light
              ? 'custom effect “' + a.light.design.name + '” · ' + describeDesign(a.light.design)
              : step.effect +
                (a.light.color ? ' ' + a.light.color : '') +
                (a.light.animation ? ' · ' + a.light.animation : step.keys ? ' · custom keyframes' : '')),
        );
        break;
      }
      case 'lighting':
      case 'place': {
        const track = find(show.tracks, a.track);
        const steps = a.op === 'lighting' ? a.steps.map(makeStep) : find(show.sequences ?? [], a.sequence).steps;
        const end = a.start + totalBeats(steps) * a.repeats;
        const plan = planSequence(show, steps, track.id, a.start, a.repeats);
        if (plan.error !== undefined) throw new PlanError(plan.error, plan);
        show.clips = plan.clips;
        start = Math.min(start, a.start);
        const effects = steps.map(
          (s) => s.segments?.map((p) => p.custom?.name ?? p.effect).join(' + ') ?? s.custom?.name ?? s.effect,
        );
        changes.push(
          track.name +
            ' · beats ' +
            a.start +
            '–' +
            +end.toFixed(3) +
            ' · ' +
            effects.join(' → ') +
            (a.repeats > 1 ? ' × ' + a.repeats : '') +
            (plan.overlaps ? ' · replaces overlapping lighting in ' + plan.overlaps + ' clip(s)' : ''),
        );
        if (a.op === 'lighting' && a.saveAs) {
          checkNewName(show.sequences ?? [], a.saveAs, 'sequence');
          saveSequence(show, { id: newId('seq'), name: a.saveAs, steps });
          changes.push('Save sequence “' + a.saveAs + '”');
        }
        break;
      }
      case 'group': {
        checkNewName(show.groups, a.name, 'group');
        const group = addGroup(
          show,
          newId('g'),
          a.name,
          a.performers.map((p) => find(show.performers, p).id),
        );
        changes.push('Group ' + group.name + ' · ' + group.performerIds.length + ' performers');
        break;
      }
      case 'track': {
        checkNewName(show.tracks, a.name, 'track');
        const group = find(show.groups, a.group);
        show.tracks.unshift({
          id: newId('track'),
          name: a.name,
          groupId: group.id,
          lock: false,
          mute: false,
          solo: false,
        });
        changes.push('Add top track ' + a.name + ' for ' + group.name);
        break;
      }
      case 'position': {
        const p = find(show.performers, a.performer);
        const set = show.drill.find((s) => s.beat === a.beat) ?? placeSet(show, a.beat, 'Snapshot');
        set.positions[p.id] = { x: a.x, y: a.y };
        changes.push(p.label + ' at beat ' + a.beat + ' · X ' + a.x + ', Y ' + a.y + ' yd');
        break;
      }
      case 'formation':
      case 'move': {
        const existing = show.drill.find((s) => s.beat === a.beat);
        const info = a.op === 'formation' && !existing ? insertionInfo(show, a.beat) : null;
        const set = a.op === 'move' ? existing : placeSet(show, a.beat, a.shape);
        if (!set) throw new PlanError('No formation at beat ' + a.beat);
        if (info?.shortened && info.next) {
          info.next.moveCounts = info.next.beat - a.beat;
          changes.push(
            'Shorten the move into ' + info.next.label + ' to ' + +info.next.moveCounts.toFixed(3) + ' counts',
          );
        }
        if (a.op === 'formation' && a.name) set.label = a.name;
        const sets = sortedSets(show.drill);
        const prior = sets[sets.indexOf(set) - 1];
        if (a.counts !== undefined && a.seconds !== undefined)
          throw new PlanError('Choose counts or seconds for a transition.');
        if (a.op === 'move' && (!prior || (a.counts === undefined && a.seconds === undefined)))
          throw new PlanError('A move needs a previous formation and duration.');
        if (prior) {
          const tempo = tempoMapOf(show.tempo);
          if (
            a.seconds !== undefined &&
            a.seconds * 1000 > tempo.beatToMs(set.beat) - tempo.beatToMs(prior.beat) + 1e-6
          )
            throw new PlanError('The proposed transition starts before the previous formation.');
          set.moveCounts =
            a.seconds !== undefined
              ? countsForSeconds(prior, set, tempo, a.seconds)
              : (a.counts ?? moveDuration(prior, set));
          if (set.moveCounts > set.beat - prior.beat)
            throw new PlanError('Too many move counts for ' + set.label, {
              plain: 'The move takes more counts than there are since the previous formation.',
            });
          start = Math.min(start, set.beat - set.moveCounts);
        } else if (a.counts || a.seconds) throw new PlanError('The first formation has no incoming move.');
        changes.push(
          (a.op === 'move' ? 'Retime ' : existing ? 'Replace formation with ' : 'Add formation ') +
            set.label +
            ' · beat ' +
            set.beat +
            (prior ? ' · ' + +set.moveCounts.toFixed(2) + ' counts' : ''),
        );
        break;
      }
      case 'marker': {
        if (a.beat >= show.lengthBeats) throw new PlanError('Place markers before the end.');
        let mark = show.marks.find((m) => m.beat === a.beat);
        if (!mark) {
          mark = { id: newId('m'), beat: a.beat, label: a.name };
          show.marks.push(mark);
        } else mark.label = a.name;
        if (a.cue) show.cues[a.cue] = mark.id;
        changes.push('Set marker ' + a.name + ' · beat ' + a.beat + (a.cue ? ' · assign cue ' + a.cue : ''));
        break;
      }
      case 'tempo': {
        if (a.beat >= show.lengthBeats) throw new PlanError('Tempo must start before the end.');
        const before = clockOf(show);
        const meter = a.meter ?? tempoMapOf(show.tempo).position(a.beat).beatsPerMeasure;
        show.tempo = show.tempo
          .filter((t) => t.startBeat !== a.beat)
          .concat({ startBeat: a.beat, bpm: a.bpm, beatsPerMeasure: meter })
          .sort((a, b) => a.startBeat - b.startBeat);
        changes.push(a.bpm + ' BPM · ' + meter + ' beats per measure from beat ' + a.beat);
        const problems = holdHits(show, before);
        const fixed = show.music?.moments.filter((m) => m.keeps === 'time').length;
        if (fixed) changes.push('Keep fixed hits and the lights on them at their recording time', ...problems);
        break;
      }
      case 'layout': {
        const profile = find(show.profiles, a.profile);
        const points = a.route ? routes[a.route] : (profile.design?.points ?? routes.Staff);
        // A new route replaces measured positions. Renaming parts does not.
        const lights = a.route ? undefined : profile.design?.lights;
        profile.design = { points: structuredClone(points), ...(lights && { lights }), parts: a.parts };
        changes.push(
          'Update ' +
            profile.name +
            ' layout · ' +
            (a.route ?? 'current route') +
            ' · ' +
            a.parts.map((p) => p.name + ' (' + p.leds + ')').join(', '),
        );
        break;
      }
    }
  }
  // Checked once everything has moved, so markers can swap places in one draft.
  for (const mark of show.marks)
    if (moved.has(mark.id) && show.marks.some((m) => m !== mark && m.beat === mark.beat))
      throw new PlanError('Two markers would be at beat ' + mark.beat + '.');
  const checked = showSchema.safeParse(show);
  if (!checked.success)
    throw new PlanError(checked.error.issues[0]!.message, { plain: 'The result would not be a valid show.' });
  const result = compileShow(show);
  // A planning-only show can still have no events. Export readiness reports that separately.
  const error = result.diagnostics.find((d) => d.severity === 'error');
  if (error)
    throw new PlanError(error.message, {
      code: ['event-limit', 'key-limit'].includes(error.code) ? 'budget_exceeded' : 'bad_change',
      check: error.code,
    });
  return {
    show,
    actions,
    changes,
    start: Number.isFinite(start) ? start : 0,
    readiness: exportReadiness(result),
    warnings: result.diagnostics.filter((d) => d.severity === 'warning').map((d) => d.message),
    keeps,
  };
}
