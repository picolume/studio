import { z } from 'zod';
import { animations, presetKeys } from './animation';
import { CUSTOM } from './customEffect';
import { effectDesign } from './effectDesign';
import { EFFECTS, paramsFor } from './effects';
import { newId } from './ids';
import type { LightLayer, CustomEffect, Id, PartChange, SequenceStep, Show, StripSegment } from './model';
import { aboutEffect, type Reusable } from './myEffects';
import { MAX_LAYERS } from './layers';
import type { Look } from './looks';
import { MAX_CHANGES } from './parts';
import { animationKeys } from './schema';

/** What every planned action needs: reading what was asked, finding things and saying what changes. */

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

export const label = z.string().trim().min(1).max(80);
export const ref = z.string().min(1).max(160);
export const beat = z.number().finite().min(0).max(100000);
export const hex = z.string().regex(/^#[0-9a-f]{6}$/i);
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
export const has = (value: unknown, key: string) => !!value && typeof value === 'object' && key in value;
const isCustom = (value: unknown) => has(value, 'effect') && (value as { effect: unknown }).effect === CUSTOM;
/** Checks against the one shape that was meant, so a mistake is named instead of only “Invalid input”. */
export function oneOf<T extends z.ZodTypeAny>(choose: (value: unknown) => T) {
  return z.unknown().transform((value, ctx): z.output<T> => {
    const r = choose(value).safeParse(value);
    if (r.success) return r.data as z.output<T>;
    r.error.issues.forEach((issue) => ctx.addIssue(issue as z.core.$ZodRawIssue));
    return z.NEVER;
  }) as z.ZodType<z.output<T>, z.input<T>>;
}
export const part = z.object({ name: label.max(32), leds: z.number().int().min(1).max(4096) });
export const length = beat.min(0.125);
export const lit = oneOf((v) => (isCustom(v) ? designed : light));

/** Times inside a clip, counted from its start. */
export const unit = z.enum(['counts', 'seconds']);
export const inClip = z.number().finite().min(0).max(100000);
export const ranges = z
  .array(z.object({ from: z.number().int().min(1).max(4096), to: z.number().int().min(1).max(4096) }).strict())
  .max(256);
export const layerFields = {
  name: label.optional(),
  /** Empty covers the whole strip. */
  lights: ranges.optional(),
  mode: z.enum(['replace', 'mix', 'scale', 'add']).optional(),
  amount: z.number().int().min(0).max(100).optional(),
  start: inClip.optional(),
  length: inClip.min(0.001).nullable().optional(),
  unit: unit.optional(),
};
export const blendFields = {
  kind: z.enum(['cross', 'black']),
  length: z.number().min(0.05).max(3600),
  unit: unit.default('counts'),
  hold: z.boolean().default(false),
};
export const laterFields = { at: inClip.min(0.001), unit: unit.default('counts') };
const newLayer = z.object({ ...layerFields, off: z.boolean().optional(), light: lit }).strict();
const over = {
  layers: z.array(newLayer).min(1).max(MAX_LAYERS).optional(),
  blend: z.object(blendFields).strict().optional(),
};
const later = {
  later: z
    .array(z.object({ ...laterFields, light: lit }).strict())
    .min(1)
    .max(MAX_CHANGES)
    .optional(),
};
const partStep = {
  plain: light.extend({ ...part.shape, ...later }),
  custom: designed.extend({ ...part.shape, ...later }),
};
const wholeStep = {
  plain: light.extend({ length, ...over }),
  custom: designed.extend({ length, ...over }),
  parts: z
    .object({
      length,
      ...over,
      parts: z
        .array(oneOf((v) => (isCustom(v) ? partStep.custom : partStep.plain)))
        .min(2)
        .max(64),
    })
    .strict(),
};
export const step = oneOf((v) =>
  has(v, 'parts') ? wholeStep.parts : isCustom(v) ? wholeStep.custom : wholeStep.plain,
);
export function checkNewName(items: { id: string; name: string }[], name: string, kind: string) {
  // A subsequent action can refer to the new item by name. Never redirect it to an existing ID.
  if (items.some((item) => item.id === name || item.name.trim().toLowerCase() === name.toLowerCase()))
    throw new PlanError('Choose a new ' + kind + ' name.', { code: 'name_taken' });
}

export function find<T extends { id: string; name?: string; label?: string }>(items: T[], key: string) {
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
export function anyStep(input: z.infer<typeof light> | z.infer<typeof designed>, length: number): SequenceStep {
  if (!('design' in input)) return effectStep(input, length);
  return { effect: CUSTOM, params: {}, length, custom: input.design };
}
/** A look on some of the lights. Effects drawn across the field only make sense on a whole prop. */
export function stripLook(input: z.infer<typeof lit>, where: string): Look {
  if (EFFECTS[input.effect]!.kind === 'compiled') throw new PlanError(where + ' require strip effects.');
  const { effect, params, keys, custom } = anyStep(input, 1);
  return { effect, params, ...(keys && { keys }), ...(custom && { custom }) };
}
export function makeLayer(input: z.infer<typeof newLayer>, number: number): LightLayer {
  const look = stripLook(input.light, 'Layers');
  return {
    id: newId('layer'),
    name: input.name ?? look.custom?.name ?? 'Layer ' + number,
    lights: input.lights ?? [],
    mode: input.mode ?? 'replace',
    amount: input.amount ?? 100,
    ...(input.off && { off: true as const }),
    at: input.start ?? 0,
    for: input.length ?? null,
    unit: input.unit ?? 'counts',
    ...look,
  };
}
export const makeBlend = ({ kind, length: value, unit, hold }: z.output<z.ZodObject<typeof blendFields>>) => ({
  kind,
  length: { value, unit },
  hold,
});
export function makeStep(input: z.infer<typeof step>): SequenceStep {
  const { length, layers, blend, ...value } = input;
  const extras = {
    ...(layers && { layers: layers.map((l, i) => makeLayer(l, i + 1)) }),
    ...(blend && { blend: makeBlend(blend) }),
  };
  if (!('parts' in value)) return { ...anyStep(value, length), ...extras };
  return {
    effect: 'segments',
    length,
    params: {},
    segments: value.parts.map(({ name, leds, later, ...look }): StripSegment => ({
      name,
      leds,
      ...stripLook(look, 'Parts'),
      ...(later && {
        later: later.map(({ at, unit, light }): PartChange => ({
          at: { value: at, unit },
          ...stripLook(light, 'Parts'),
        })),
      }),
    })),
    ...extras,
  };
}

export const span = (from: number, length: number) => +from.toFixed(3) + '–' + +(from + length).toFixed(3);
/** The parts of a custom effect somebody would want to check before using it. */
export const describeDesign = (custom: CustomEffect) => {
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

/** The things in a show that an action can point at. */
export const kinds = [
  'track',
  'clip',
  'group',
  'person',
  'prop',
  'set',
  'mark',
  'effect',
  'section',
  'sequence',
  'palette',
  'plan',
  'phrase',
  'moment',
] as const;
export type Kind = (typeof kinds)[number];

/** A candidate show while its actions run, one after another. */
export interface Draft {
  readonly show: Show;
  /** Saved effects from outside the show. */
  readonly effects: Reusable[];
  /** Clips this draft made and named, so a later action can change them. */
  readonly clips: Map<string, Id>;
  /** Tells the person reviewing it what happens, in the order it happens. */
  say(...changes: string[]): void;
  /** Something changes at this beat. */
  touch(beat: number): void;
  keep(id: Id): void;
}
export interface Ability {
  op: string;
  input: z.ZodObject;
  /** The fields that point at something in the show, or a list of them. A dot reaches into a list of objects. */
  refs: Record<string, Kind>;
  /** What the name field names. */
  makes?: Kind;
  renames?: Kind;
  /** What an AI has to know to use it. ‹track› stands for the way that AI points at a track. */
  about: string;
  run(draft: Draft, action: never): void;
}
/** One thing an AI can suggest. The checks, the words and the change are together, so neither AI can miss one. */
export function ability<S extends z.ZodRawShape>(
  op: string,
  shape: S,
  {
    refs = {},
    ...rest
  }: Pick<Ability, 'about' | 'makes' | 'renames'> & {
    refs?: Ability['refs'];
    run(draft: Draft, action: z.output<z.ZodObject<S>>): void;
  },
): Ability {
  return { op, input: z.object({ op: z.literal(op), ...shape }).strict(), refs, ...rest } as Ability;
}

/** Studio's own editing functions explain a refusal with names from the project. */
export function attempt<T>(plain: string, edit: () => T, code = 'bad_change'): T {
  try {
    return edit();
  } catch (e) {
    if (e instanceof PlanError) throw e;
    throw new PlanError((e as Error).message, { plain, code });
  }
}
export function clipOf(d: Draft, key: string) {
  const id = d.clips.get(key.trim().toLowerCase());
  const clip = id === undefined ? find(d.show.clips, key) : d.show.clips.find((c) => c.id === id);
  if (!clip)
    throw new PlanError('“' + key + '” was replaced or removed earlier in this draft.', {
      code: 'unknown_ref',
      plain: 'An earlier change in this draft removed a clip that a later one needs.',
    });
  const track = d.show.tracks.find((t) => t.id === clip.trackId)!;
  if (track.lock) throw new PlanError('Choose an unlocked track.', { code: 'locked_track' });
  return { clip, track };
}
/** By number, counted from one, or by name. */
export const nth = z.union([z.number().int().min(1).max(4096), label]);
export function pick<T extends { name: string }>(items: T[] | undefined, key: string | number, what: string) {
  const all = items ?? [];
  const at = typeof key === 'number' ? key - 1 : all.findIndex((x) => x.name.toLowerCase() === key.toLowerCase());
  if (!all[at])
    throw new PlanError(
      all.length ? 'Choose a ' + what + ' from 1 to ' + all.length + '.' : 'That clip has no ' + what + 's.',
      { code: 'unknown_ref' },
    );
  return { item: all[at], at };
}
export const count = (n: number, what: string) => n + ' ' + what + (n === 1 ? '' : 's');
