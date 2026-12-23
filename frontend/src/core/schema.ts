import { MAX_MOMENTS, MAX_PHRASES, MAX_REJECTED, mapIsEmpty } from './music';
import { z } from 'zod';
import { CUSTOM, MAX_STOPS } from './customEffect';
import { MAX_CHANGES } from './parts';
import { EFFECTS } from './effects';
import { MAX_LAYERS, countLights, separate } from './layers';
import { RECEIVER_MAX_EVENTS } from './compile';
import { CUE_SLOTS, LENGTH_UNITS, MAX_PROP_ID, SCHEMA_VERSION, curves, type Show } from './model';
import { isDay, isLightingCode, MAX_OBSERVATIONS } from './handoff';
import { MAX_CORNERS, MAX_CURVE, MAX_POSITION, MIN_LENGTH, sketchDrawing, straightLength } from './drawing';

const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'must be a #RRGGBB color');
const id = z.string().min(1);
const audioFile = z
  .string()
  .regex(/^audio\/[^/\\]+$/)
  .refine((file) => !file.includes('..'), 'invalid soundtrack entry');
const beat = z.number().finite().min(0);
const point = z.object({ x: z.number().finite(), y: z.number().finite() });
const percent = z.number().int().min(0).max(100);
export const animationKeys = z
  .array(
    z.object({
      at: percent,
      brightness: percent,
      color: hex,
      speed: z.number().min(0.05).max(5),
      width: z.number().min(0.05).max(1),
      curve: z.enum(curves),
    }),
  )
  .min(2)
  .max(16)
  .refine(
    (k) => k[0]?.at === 0 && k.at(-1)?.at === 100 && k.every((v, i) => !i || v.at > k[i - 1]!.at),
    'invalid animation timing',
  );
const routePoint = z.object({ x: z.number().min(0).max(480), y: z.number().min(0).max(320) });
const part = z.object({ name: z.string().trim().min(1).max(32), leds: z.number().int().min(1).max(4096) });
const uniqueNames = (parts: { name: string }[]) =>
  new Set(parts.map((p) => p.name.toLowerCase())).size === parts.length;
const design = z
  .object({
    points: z.array(routePoint).min(2).max(128),
    knots: z
      .array(routePoint.extend({ smooth: z.boolean().optional() }))
      .min(2)
      .max(128)
      .optional(),
    lights: z.array(routePoint.nullable()).min(1).max(4096).optional(),
    parts: z.array(part).min(1).max(512),
  })
  .refine((d) => d.points.some((p) => p.x !== d.points[0]?.x || p.y !== d.points[0]?.y), 'empty LED route')
  .refine((d) => uniqueNames(d.parts), 'duplicate part names');
const address = z.number().int().min(1).max(4096);
const lightRanges = z
  .array(z.object({ from: address, to: address }).strict())
  .max(256)
  .refine(separate, 'the same light is listed twice');
export const profileSchema = z
  .object({
    id,
    name: z.string(),
    ledCount: z.number().int().min(1).max(4096),
    ledType: z.number().int().min(0).max(255),
    colorOrder: z.number().int().min(0).max(255),
    brightnessCap: z.number().int().min(0).max(255),
    dark: lightRanges.optional(),
    design: design.optional(),
  })
  .refine(
    (p) => !p.design || p.design.parts.reduce((n, v) => n + v.leds, 0) === p.ledCount,
    'part lengths must cover the strip',
  )
  .refine(
    (p) => !p.design?.lights || p.design.lights.length === p.ledCount,
    'light positions must cover the strip',
  );
const position = z.number().min(-MAX_POSITION).max(MAX_POSITION);
const sectionName = z.string().trim().min(1).max(32);
const size = z.number().min(MIN_LENGTH).max(MAX_POSITION);
const angle = z.number().min(-360).max(360);
const planPiece = z.discriminatedUnion('kind', [
  z
    .object({
      kind: z.literal('line'),
      id,
      closed: z.boolean(),
      corners: z
        .array(z.object({ x: position, y: position, fixed: z.boolean(), smooth: z.boolean().optional() }).strict())
        .min(1)
        .max(MAX_CORNERS - 1),
      sections: z.array(
        z
          .object({ id, name: sectionName, curve: z.number().min(-MAX_CURVE).max(MAX_CURVE), locked: z.boolean() })
          .strict(),
      ),
    })
    .strict(),
  z
    .object({
      kind: z.literal('oval'),
      id,
      name: sectionName,
      x: position,
      y: position,
      width: size,
      height: size,
      rotation: angle,
      start: angle,
      clockwise: z.boolean(),
    })
    .strict(),
]);
const drawing = z
  .object({ unit: z.enum(LENGTH_UNITS), pieces: z.array(planPiece).max(32) })
  .strict()
  .superRefine(({ pieces }, ctx) => {
    const ids = pieces.flatMap((p) => [p.id, ...(p.kind === 'line' ? p.sections.map((s) => s.id) : [])]);
    if (new Set(ids).size !== ids.length)
      ctx.addIssue({ code: 'custom', message: 'duplicate piece or section IDs' });
    pieces.forEach((p, i) => {
      if (p.kind !== 'line') return;
      const count = p.corners.length - (p.closed ? 0 : 1);
      if (p.sections.length !== count || (p.closed && count < 3))
        ctx.addIssue({ code: 'custom', path: ['pieces', i], message: 'sections do not match the corners' });
      else if (p.sections.some((_, k) => straightLength(p, k) < MIN_LENGTH / 2))
        ctx.addIssue({ code: 'custom', path: ['pieces', i], message: 'a section has no length' });
    });
  });
const span = z.number().min(0).max(MAX_POSITION);
const installation = z
  .object({
    runs: z
      .array(
        z
          .object({
            id,
            name: sectionName,
            use: z.enum(['show', 'dark', 'wire']),
            back: z.boolean(),
            first: address.nullable(),
            leds: address.nullable(),
            spacing: size.nullable(),
            start: span,
            end: span,
            path: z.array(z.object({ section: id, reverse: z.boolean() }).strict()).max(512),
          })
          .strict(),
      )
      .max(64),
    pins: z.array(z.object({ address, section: id, from: z.enum(['start', 'end']), at: span }).strict()).max(4096),
  })
  .strict()
  .refine((i) => new Set(i.runs.map((r) => r.id)).size === i.runs.length, 'duplicate run IDs')
  .refine((i) => new Set(i.pins.map((p) => p.address)).size === i.pins.length, 'a light is recorded twice')
  .refine(
    (i) => i.runs.every((r) => new Set(r.path.map((l) => l.section)).size === r.path.length),
    'a run repeats a section',
  );
const selection = z
  .object({
    id,
    name: sectionName,
    path: z
      .array(z.object({ from: address, to: address }).strict())
      .min(1)
      .max(64),
    checked: z.boolean(),
  })
  .strict();
// Strict, unlike the rest of the show. A field this build cannot keep must block
// opening instead of disappearing on the next save.
export const planSchema = z
  .object({
    id,
    name: z.string().trim().min(1).max(80),
    drawing,
    installation,
    selections: z.array(selection).max(64),
    ledCount: z.number().int().min(1).max(4096).nullable(),
    ledType: z.number().int().min(0).max(255).nullable(),
    colorOrder: z.number().int().min(0).max(255).nullable(),
    brightnessCap: z.number().int().min(0).max(255),
    parts: z.array(part.strict()).max(512),
  })
  .strict()
  .refine((p) => uniqueNames(p.parts), 'duplicate part names')
  .refine(
    (p) => uniqueNames(p.selections) && new Set(p.selections.map((s) => s.id)).size === p.selections.length,
    'duplicate selections',
  )
  .refine((p) => {
    const drawn = new Set(
      p.drawing.pieces.flatMap((v) => (v.kind === 'oval' ? [v.id] : v.sections.map((s) => s.id))),
    );
    return p.installation.runs.every((r) => r.path.every((l) => drawn.has(l.section)));
  }, 'a run follows a section that is not drawn')
  .refine(
    (p) => (p.ledCount === null ? !p.parts.length : p.parts.reduce((n, v) => n + v.leds, 0) === p.ledCount),
    'part lengths must cover the planned strip',
  );
const clock = z.object({ value: z.number().min(0.05).max(3600), unit: z.enum(['seconds', 'counts']) }).strict();
const level = z.number().int().min(0).max(255);
const lights = z.number().int().min(0).max(4096);
const offset = z.number().min(0).max(100000);
// Strict for the same reason as plans.
export const customEffectSchema = z
  .object({
    name: z.string().trim().min(1).max(80),
    follows: z.literal('show').optional(),
    color: z
      .object({
        stops: z
          .array(z.object({ at: percent, color: hex, name: z.string().max(32) }).strict())
          .min(1)
          .max(MAX_STOPS)
          .refine((s) => s.every((v, i) => !i || v.at > s[i - 1]!.at), 'color stops are out of order'),
        along: z.enum(['path', 'height', 'time', 'head']),
        softness: percent,
        soften: z.object({ to: percent, at: offset, for: offset, unit: clock.shape.unit }).strict().optional(),
        size: lights.min(2).nullable(),
        loop: z.boolean(),
        clock: clock.nullable(),
        backward: z.boolean(),
      })
      .strict()
      .refine((c) => c.along !== 'time' || c.clock, 'a color change needs a duration'),
    motion: z
      .object({
        clock,
        reverse: z.boolean(),
        head: lights.min(1),
        trail: lights,
        fade: z.enum(['even', 'fast', 'slow']),
        peak: level,
        tail: level,
        rest: level,
        closed: z.boolean(),
        over: lights.min(2).optional(),
      })
      .strict()
      .nullable(),
    brightness: z
      .object({ high: level, low: level, clock: clock.nullable() })
      .strict()
      .refine((b) => b.low <= b.high, 'the low level is above the high level'),
  })
  .strict()
  .refine((e) => e.motion || e.color.along !== 'head', 'colors follow a head that does not move');
// Strict, so a fit this build cannot keep is refused instead of dropped.
const savedLink = z
  .object({
    id,
    version: z.number().int().min(1).max(50),
    fit: z
      .object({
        leds: lights.min(1),
        lap: z.enum(['time', 'step']),
        sizes: z.enum(['keep', 'scale']),
        closed: z.boolean().optional(),
        flip: z.literal(true).optional(),
      })
      .strict(),
  })
  .strict();
/** A custom effect carries its own controls. Every other effect must not. */
const ownControls = (step: { effect: string; custom?: unknown; keys?: unknown }) =>
  (step.effect === CUSTOM) === !!step.custom && !(step.custom && step.keys);
const stripEffect = {
  saved: savedLink.optional(),
  keys: animationKeys.optional(),
  custom: customEffectSchema.optional(),
  effect: id.refine(
    (k) => Object.hasOwn(EFFECTS, k) && (EFFECTS[k]!.kind === 'native' || k === CUSTOM),
    'invalid strip effect',
  ),
  params: z
    .object({
      color: hex.optional(),
      color2: hex.optional(),
      speed: z.number().min(0.05).max(5).optional(),
      width: z.number().min(0.05).max(1).optional(),
      reverse: z.boolean().optional(),
    })
    .strict(),
};
function hasControls(step: { effect: string; params: object }) {
  return EFFECTS[step.effect]?.params?.every((key) => Object.hasOwn(step.params, key));
}
/** Whole-prop additions to a clip or step. Strict, like custom effects. */
const overlays = {
  layers: z
    .array(
      z
        .object({
          id,
          name: z.string().trim().min(1).max(80),
          lights: lightRanges,
          mode: z.enum(['replace', 'mix', 'scale', 'add']),
          amount: percent,
          at: offset,
          for: offset.min(0.001).nullable(),
          unit: clock.shape.unit,
          off: z.literal(true).optional(),
          ...stripEffect,
        })
        .strict()
        .refine(hasControls, 'missing layer controls')
        .refine(ownControls, 'invalid custom effect'),
    )
    .min(1)
    .max(MAX_LAYERS)
    .refine((l) => new Set(l.map((v) => v.id)).size === l.length, 'duplicate layer IDs')
    .refine((l) => l.every((v) => countLights(v.lights) <= 4096), 'too many lights')
    .optional(),
  blend: z
    .object({ kind: z.enum(['cross', 'black']), length: clock, hold: z.boolean() })
    .strict()
    .optional(),
};
/** Looks a part changes to. Strict, so a build that cannot keep one refuses the show. */
const partChange = z
  .object({
    at: z.object({ value: offset.min(0.001), unit: clock.shape.unit }).strict(),
    ...stripEffect,
  })
  .strict()
  .refine(hasControls, 'missing controls for a later look')
  .refine(ownControls, 'invalid custom effect');
const segments = z
  .array(
    z
      .object({
        name: z.string().trim().min(1).max(32),
        leds: z.number().int().min(1).max(4096),
        later: z.array(partChange).min(1).max(MAX_CHANGES).optional(),
        ...stripEffect,
      })
      .refine(hasControls, 'missing segment controls')
      .refine(ownControls, 'invalid custom effect'),
  )
  .min(2)
  .max(RECEIVER_MAX_EVENTS)
  .refine((parts) => parts.reduce((n, p) => n + p.leds, 0) <= 4096, 'strip too long');
const length = z.number().finite().min(0.125).max(100000);
const sequenceStep = z.union([
  z
    .object({ ...stripEffect, ...overlays, length, segments: z.never().optional() })
    .refine(hasControls, 'missing effect controls')
    .refine(ownControls, 'invalid custom effect'),
  z.object({ effect: z.literal('segments'), params: z.object({}), length, segments, ...overlays }),
]);

const { saved: _, ...savedEffect } = stripEffect;
const savedBase = { id, name: z.string().trim().min(1).max(80), note: z.string().max(240) };
const versions = <T extends z.ZodTypeAny>(content: T) => z.array(content).min(1).max(50);
export const librarySchema = z
  .array(
    z.discriminatedUnion('kind', [
      z
        .object({
          ...savedBase,
          kind: z.literal('palette'),
          versions: versions(
            z
              .object({
                colors: z
                  .array(z.object({ color: hex, name: z.string().max(32) }).strict())
                  .min(1)
                  .max(MAX_STOPS),
              })
              .strict(),
          ),
        })
        .strict(),
      z
        .object({
          ...savedBase,
          kind: z.literal('effect'),
          versions: versions(
            z
              .object({
                leds: lights.min(1),
                look: z
                  .object(savedEffect)
                  .strict()
                  .refine(hasControls, 'missing effect controls')
                  .refine(ownControls, 'invalid custom effect'),
              })
              .strict(),
          ),
        })
        .strict(),
      z
        .object({
          ...savedBase,
          kind: z.literal('layered'),
          versions: versions(
            z
              .object({ leds: lights.min(1), step: sequenceStep })
              .strict()
              .refine(
                ({ leds, step }) => !step.segments || step.segments.reduce((n, p) => n + p.leds, 0) === leds,
                'part lengths must cover the saved strip',
              ),
          ),
        })
        .strict(),
    ]),
  )
  .max(500);

const recordingId = z.string().min(1).max(100);
const observation = z
  .object({
    id,
    on: z.string().refine(isDay, 'invalid date'),
    lighting: z.string().refine(isLightingCode, 'invalid lighting code'),
    result: z.enum(['good', 'problem']),
    where: z.string().trim().min(1).max(60).optional(),
    note: z.string().trim().min(1).max(500),
    setup: z.string().trim().min(1).max(200).optional(),
    next: z.string().trim().min(1).max(200).optional(),
    by: z.string().trim().min(1).max(60).optional(),
    solved: z.literal(true).optional(),
  })
  .strict()
  .refine((o) => o.result === 'problem' || !o.solved, 'only a problem can be solved');
const musicMap = z
  .object({
    recording: z
      .object({ id: recordingId, name: z.string(), durationMs: z.number().finite().nonnegative() })
      .strict()
      .optional(),
    offsetMs: z.number().finite().optional(),
    moments: z
      .array(
        z
          .object({
            id,
            label: z.string().trim().min(1).max(60),
            kind: z.enum(['hit', 'start', 'release', 'end']),
            keeps: z.enum(['time', 'count']),
            at: z.number().finite().nonnegative(),
            recording: recordingId.optional(),
            suggested: z.literal(true).optional(),
          })
          .strict(),
      )
      .max(MAX_MOMENTS),
    phrases: z
      .array(
        z
          .object({
            id,
            label: z.string().trim().min(1).max(60),
            role: z.string().min(1).max(40).optional(),
            start: beat,
            end: beat,
            brief: z.string().trim().min(1).max(500).optional(),
            differs: z.string().trim().min(1).max(500).optional(),
            agreed: z.literal(true).optional(),
          })
          .strict()
          .refine((p) => p.end > p.start, 'a phrase ends before it starts')
          .refine((p) => !p.agreed || p.differs, 'an agreed difference is missing'),
      )
      .max(MAX_PHRASES),
    rejected: z
      .array(z.object({ at: z.number().finite().nonnegative(), recording: recordingId.optional() }).strict())
      .max(MAX_REJECTED),
  })
  .strict()
  .refine(
    (m) => new Set([...m.moments, ...m.phrases].map((x) => x.id)).size === m.moments.length + m.phrases.length,
    'duplicate IDs',
  );
export const showSchema = z
  .object({
    schemaVersion: z.literal(SCHEMA_VERSION),
    name: z.string(),
    subtitle: z.string().default(''),
    lengthBeats: z.number().finite().positive().max(100000),
    tempo: z
      .array(
        z.object({
          startBeat: beat,
          bpm: z.number().min(20).max(400),
          beatsPerMeasure: z.number().int().min(1).max(32),
        }),
      )
      .min(1)
      .refine((t) => t.some((s) => s.startBeat === 0), 'tempo map must start at beat 0'),
    marks: z.array(z.object({ id, label: z.string().min(1), beat })),
    cues: z.object(
      Object.fromEntries(CUE_SLOTS.map((s) => [s, id.nullable()])) as Record<
        (typeof CUE_SLOTS)[number],
        z.ZodNullable<z.ZodString>
      >,
    ),
    profiles: z.array(profileSchema),
    plans: z.array(planSchema),
    legacyDefaultProfileId: id.optional(),
    sections: z.array(z.object({ id, name: z.string(), color: hex })),
    performers: z.array(
      z.object({
        id,
        label: z.string(),
        sectionId: id.nullable(),
        propId: z.number().int().min(1).max(MAX_PROP_ID).nullable(),
        profileId: id.nullable(),
      }),
    ),
    groups: z.array(z.object({ id, name: z.string(), color: hex, performerIds: z.array(id) })),
    drill: z.array(
      z.object({ id, label: z.string(), beat, moveCounts: z.number().min(0), positions: z.record(id, point) }),
    ),
    tracks: z.array(
      z.object({ id, name: z.string(), groupId: id, mute: z.boolean(), solo: z.boolean(), lock: z.boolean() }),
    ),
    sequences: z
      .array(
        z
          .object({
            id,
            name: z.string().trim().min(1).max(80),
            steps: z.array(sequenceStep).min(1).max(RECEIVER_MAX_EVENTS),
          })
          .refine(({ steps }) => {
            const layout = (step: (typeof steps)[number]) =>
              JSON.stringify(step.segments?.map((p) => [p.name, p.leds]));
            const first = steps.length && layout(steps[0]!);
            return steps.every((s) => layout(s) === first);
          }, 'segment layouts differ across steps'),
      )
      .optional(),
    library: librarySchema.optional(),
    clips: z.array(
      z
        .object({
          id,
          trackId: id,
          effect: z.string().min(1),
          start: beat,
          length: z.number().finite().positive(),
          params: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])),
          segments: segments.optional(),
          keys: animationKeys.optional(),
          custom: customEffectSchema.optional(),
          saved: savedLink.optional(),
          ...overlays,
        })
        .refine(ownControls, 'invalid custom effect')
        .refine((c) => !c.keys || EFFECTS[c.effect]?.kind === 'native', 'keyframes require a strip effect')
        .refine((c) => (c.effect === 'segments') === !!c.segments, 'invalid segmented clip'),
    ),
    audio: z
      .object({
        file: audioFile,
        name: z.string(),
        offsetMs: z.number().finite(),
        segments: z
          .array(
            z.object({
              file: audioFile,
              startMs: z.number().finite().nonnegative(),
              durationMs: z.number().finite().positive(),
              volume: z.number().min(0).max(1),
              fromMs: z.number().finite().positive().optional(),
            }),
          )
          .min(1)
          .optional(),
      })
      .nullable(),
    music: musicMap.optional(),
    observations: z.array(observation).max(MAX_OBSERVATIONS).optional(),
  })
  .superRefine((s, ctx) => {
    for (const key of [
      'clips',
      'sequences',
      'library',
      'marks',
      'performers',
      'profiles',
      'plans',
      'groups',
      'sections',
      'drill',
      'tracks',
      'observations',
    ] as const) {
      const ids = (s[key] ?? []).map((item) => item.id);
      if (new Set(ids).size !== ids.length)
        ctx.addIssue({ code: 'custom', path: [key], message: 'duplicate IDs' });
    }
    const profiles = new Set(s.profiles.map((p) => p.id));
    if (s.plans.some((p) => profiles.has(p.id)))
      ctx.addIssue({ code: 'custom', path: ['plans'], message: 'a plan shares an ID with a hardware profile' });
    const groups = new Set(s.groups.map((g) => g.id));
    const tracks = new Set(s.tracks.map((t) => t.id));
    const marks = new Set(s.marks.map((m) => m.id));
    s.tracks.forEach((t, i) => {
      if (!groups.has(t.groupId))
        ctx.addIssue({
          code: 'custom',
          path: ['tracks', i, 'groupId'],
          message: `track "${t.name}" points at a missing group`,
        });
    });
    s.clips.forEach((c, i) => {
      if (!tracks.has(c.trackId))
        ctx.addIssue({ code: 'custom', path: ['clips', i, 'trackId'], message: 'clip points at a missing track' });
    });
    for (const slot of CUE_SLOTS) {
      const m = s.cues[slot];
      if (m && !marks.has(m))
        ctx.addIssue({
          code: 'custom',
          path: ['cues', slot],
          message: `cue ${slot} points at a missing rehearsal mark`,
        });
    }
  });

const looseSection = z.object({ id: z.undefined().optional() }).passthrough();
/** Plans drawn before milestone 2C have no strips and no lasting section names. */
function installable(plan: unknown) {
  const old = z
    .object({
      installation: z.undefined().optional(),
      drawing: z
        .object({
          pieces: z.array(
            z
              .object({
                id,
                sections: z.array(z.union([looseSection, z.object({ id }).passthrough()])).optional(),
              })
              .passthrough(),
          ),
        })
        .passthrough(),
    })
    .passthrough()
    .safeParse(plan);
  if (!old.success) return plan;
  const { drawing } = old.data;
  return {
    ...old.data,
    drawing: {
      ...drawing,
      pieces: drawing.pieces.map((p) =>
        p.sections ? { ...p, sections: p.sections.map((s, i) => ({ ...s, id: s.id ?? p.id + '-' + i })) } : p,
      ),
    },
    installation: { runs: [], pins: [] },
  };
}
/** Plans saved before milestone 2D have no named selections. */
function selectable(plan: unknown) {
  const old = z.object({ selections: z.undefined().optional() }).passthrough().safeParse(plan);
  return old.success ? { ...old.data, selections: [] } : plan;
}
/** Development builds of format 3 kept a plan's canvas points. Later ones measure the drawing. */
function measurePlans(data: { plans?: unknown }) {
  if (!Array.isArray(data.plans)) return data;
  return {
    ...data,
    plans: data.plans.map((plan: unknown) => {
      const old = z
        .object({ points: z.array(routePoint.strict()).max(128), drawing: z.undefined().optional() })
        .passthrough()
        .safeParse(plan);
      if (!old.success) return selectable(installable(plan));
      const { points, drawing: _, ...rest } = old.data;
      return selectable(installable({ ...rest, drawing: sketchDrawing(points, 'sketch') }));
    }),
  };
}

/** Upgrades older documents in memory. The source file changes only when someone saves. */
function migrate(data: unknown): unknown {
  const version = (data as { schemaVersion?: unknown } | null)?.schemaVersion;
  if (version === 3) return measurePlans(data as { plans?: unknown });
  if (version !== 2) return data;
  // Format 2 has no plans. Dropping them here would hide a mislabeled file.
  if (Object.hasOwn(data as object, 'plans'))
    throw new Error('The show file is damaged: format 2 cannot contain prop plans.');
  return { ...(data as object), schemaVersion: SCHEMA_VERSION, plans: [] };
}

/** Parses and validates a Studio Next show.json. Throws an Error with a readable message. */
export function parseShow(json: string): Show {
  let data: unknown;
  try {
    data = JSON.parse(json);
  } catch {
    throw new Error('The show file is not valid JSON.');
  }
  const v = (data as { schemaVersion?: unknown } | null)?.schemaVersion;
  if (typeof v === 'number' && v > SCHEMA_VERSION) {
    throw new Error(`This show was made by a newer Studio (format ${v}). Update Studio to open it.`);
  }
  const r = showSchema.safeParse(migrate(data));
  if (!r.success) {
    if (
      r.error.issues.some(
        (i) =>
          (i.code === 'unrecognized_keys' || (i.code === 'invalid_union' && 'discriminator' in i)) &&
          i.path[0] === 'plans',
      )
    )
      throw new Error('This show has prop plan details from a newer Studio. Update Studio to open it.');
    const first = r.error.issues.slice(0, 3).map((i) => `${i.path.join('.') || 'show'}: ${i.message}`);
    throw new Error(`The show file is damaged: ${first.join('; ')}`);
  }
  return r.data as Show;
}

/**
 * Writes the oldest format that keeps everything. Format 2 builds discard fields
 * they do not know, so any plan, exact light position, dark light, custom effect, later look,
 * layer, blend, saved look, music map, cut recording or field note requires format 3, which those builds refuse.
 */
export function serializeShow(show: Show): string {
  const steps = [...show.clips, ...(show.sequences ?? []).flatMap((s) => s.steps)];
  const designed = steps.some(
    (s) => s.custom || s.layers || s.blend || s.segments?.some((p) => p.custom || p.later),
  );
  if (
    designed ||
    show.library?.length ||
    !mapIsEmpty(show.music) ||
    show.observations?.length ||
    show.plans.length ||
    show.audio?.segments?.some((p) => p.fromMs) ||
    show.profiles.some((p) => p.design?.lights || p.dark)
  )
    return JSON.stringify(show, null, 2);
  const { plans: _, music: __, observations: ___, ...rest } = show;
  return JSON.stringify({ ...rest, schemaVersion: 2 }, null, 2);
}
