import { z } from 'zod';
import { reviewAssignment } from './assignment';
import {
  MM,
  appendCorner,
  canvasFit,
  closeLine,
  formatLength,
  isSmooth,
  ledPositions,
  routeLength,
  setSectionCurve,
  setSectionLength,
} from './drawing';
import { newId } from './ids';
import { emptyInstallation, pieceSections } from './installation';
import { formatLights, withinStrip } from './layers';
import { retarget } from './library';
import {
  LENGTH_UNITS,
  type HardwareProfile,
  type Id,
  type PlanDrawing,
  type PlanInstallation,
  type PlanLine,
  type PlanPiece,
  type PropDesign,
  type PropPlan,
  type RoutePoint,
  type Show,
} from './model';
import { recheckSelections } from './motion';
import { partsByRun, planLights, planProfile, savePlan, stripLights, unresolvedPlan } from './plans';
import {
  PlanError,
  ability,
  attempt,
  clipOf,
  count,
  find,
  label,
  oneOf,
  part,
  ranges,
  ref,
  type Draft,
} from './planning';
import { resizeParts, routes } from './props';
import { routeDesign, traceRoute, type Knot } from './smooth';
import { COLOR_ORDERS, LED_TYPES, addProfile, deleteProfile, setProfile } from './roster';
import { planSchema, profileSchema } from './schema';
import { stripLength } from './segments';
import { targetProfile } from './sequenceStart';

/** What AI can suggest about props: what they are made of, what they look like and who carries one. */

// ------------------------------------------------------------ what a prop is made of

const strips = LED_TYPES.map((t) => t.label.replace(/ \(.*/, ''));
export const stripTypes = strips as [string, ...string[]];
export const stripName = (type: number) => strips[LED_TYPES.findIndex((t) => t.value === type)] ?? 'Unknown';
export const orderName = (order: number) => COLOR_ORDERS[order] ?? 'Unknown';
const stripType = z.enum(stripTypes);
const colorOrder = z.enum(COLOR_ORDERS);
const typeOf = (name: string) => LED_TYPES[strips.indexOf(name)]!.value;
const orderOf = (name: (typeof COLOR_ORDERS)[number]) => COLOR_ORDERS.indexOf(name);
const percent = z.number().min(0).max(100);
const cap = (value: number) => Math.round((value * 255) / 100);
const leds = z.number().int().min(1).max(4096);
const parts = z.array(part.strict()).min(1).max(512);
/** Across and up, in any unit. */
const dot = z.tuple([z.number().min(-100_000).max(100_000), z.number().min(-100_000).max(100_000)]);
const size = z.number().positive().max(100_000);
const turn = z.number().min(-360).max(360);

// ------------------------------------------------------------ drawing a shape

/** Which points a line runs smoothly through: all of them, or some by number. */
const smooth = z.union([z.boolean(), z.array(z.number().int().min(1).max(128)).max(128)]).default(false);
function smoothly({ points, smooth }: { points: [number, number][]; smooth: boolean | number[] }): Knot[] {
  if (Array.isArray(smooth) && smooth.some((n) => n > points.length))
    throw new PlanError('A line has ' + points.length + ' points, and smooth names a later one.');
  return points.map(([x, y], i) => ({
    x,
    y,
    ...((Array.isArray(smooth) ? smooth.includes(i + 1) : smooth) && { smooth: true }),
  }));
}
/** How the plan and shape actions name the smooth points of a line. */
export function smoothPoints(knots: readonly { smooth?: boolean }[]) {
  const list = knots.flatMap((k, i) => (k.smooth ? [i + 1] : []));
  return list.length ? { smooth: list.length === knots.length || list } : {};
}
const drawn = z
  .object({
    points: z.array(dot).min(2).max(128),
    closed: z.boolean().default(false),
    smooth,
    leds: leds.optional(),
  })
  .strict();
const arc = z
  .object({
    arc: z
      .object({
        x: z.number(),
        y: z.number(),
        width: size,
        height: size.optional(),
        from: turn.default(0),
        to: turn.default(360),
      })
      .strict()
      .refine((a) => a.from !== a.to, 'An arc needs two different angles'),
    leds: leds.optional(),
  })
  .strict();
const strokes = z
  .array(oneOf((v) => (v && typeof v === 'object' && 'arc' in v ? arc : drawn)))
  .min(1)
  .max(32);
const names = Object.keys(routes) as [keyof typeof routes, ...(keyof typeof routes)[]];
const route = z.enum(names);
const shape = oneOf((v): z.ZodType<z.output<typeof route> | z.output<typeof strokes>, z.ZodTypeDef, unknown> =>
  Array.isArray(v) ? strokes : route,
);
type Shape = z.output<typeof shape>;

function trace(stroke: z.output<typeof strokes>[number]): { line: RoutePoint[]; knots?: Knot[] } {
  if (!('arc' in stroke)) {
    const points = smoothly(stroke);
    const knots = stroke.closed ? [...points, { ...points[0]! }] : points;
    return knots.some((k) => k.smooth) ? { line: traceRoute(knots), knots } : { line: knots };
  }
  const { x, y, width, height = width, from, to } = stroke.arc;
  const n = Math.max(6, Math.ceil(Math.abs(to - from) / 5));
  const at = (i: number) => {
    const angle = ((from + ((to - from) * i) / n) * Math.PI) / 180;
    return { x: x + (Math.cos(angle) * width) / 2, y: y + (Math.sin(angle) * height) / 2 };
  };
  const points = Array.from({ length: n + 1 }, (_, i) => at(i));
  // A whole turn ends exactly where it began, which spaces its lights evenly around.
  if (Math.abs(to - from) === 360) points[n] = { ...points[0]! };
  return { line: points };
}
/** Shares lights out by length. Every stroke gets at least one. */
function share(lengths: number[], total: number) {
  if (total < lengths.length) throw new PlanError('That shape has more strokes than the prop has lights.');
  const sum = lengths.reduce((a, b) => a + b, 0);
  return resizeParts(
    lengths.map((n) => ({ name: '', leds: n / sum })),
    total,
  ).map((p) => p.leds);
}
const tidy = ({ x, y }: RoutePoint) => ({ x: +x.toFixed(2), y: +y.toFixed(2) });
const thin = (points: RoutePoint[], most: number) =>
  points.length <= most
    ? points
    : Array.from({ length: most }, (_, i) => points[Math.round((i * (points.length - 1)) / (most - 1))]!);
/** Puts every light along the strokes, in the order the strip reaches them. */
export function drawShape(given: Shape, total: number): Pick<PropDesign, 'points' | 'knots' | 'lights'> {
  if (typeof given === 'string') return { points: structuredClone(routes[given]) };
  const traced = given.map(trace);
  const lines = traced.map((t) => t.line);
  const lengths = lines.map((l) => routeLength(l).at(-1)!);
  if (lengths.some((n) => !(n > 0))) throw new PlanError('Every stroke of a shape needs a length.');
  const counted = given.filter((s) => s.leds !== undefined).length;
  if (counted && counted < given.length)
    throw new PlanError('Give leds for every stroke of a shape, or for none.');
  const counts = counted ? given.map((s) => s.leds!) : share(lengths, total);
  const sum = counts.reduce((a, b) => a + b, 0);
  if (sum !== total) throw new PlanError('The strokes have ' + sum + ' lights, but the prop has ' + total + '.');
  const fit = canvasFit(lines.flat());
  const points = thin(lines.flat(), 128).map(fit).map(tidy);
  if (lines.length === 1) {
    const { knots } = traced[0]!;
    // The few points stay editable in the prop designer.
    return knots && knots.length <= 128 ? routeDesign(knots.map((k) => ({ ...k, ...fit(k) }))) : { points };
  }
  return { points, lights: lines.flatMap((line, i) => ledPositions(line.map(fit), counts[i]!).map(tidy)) };
}
const describeShape = (given: Shape) =>
  typeof given === 'string' ? given + ' outline' : 'its own outline of ' + count(given.length, 'stroke');

// ------------------------------------------------------------ props

const hardware = {
  stripType: stripType.optional(),
  colorOrder: colorOrder.optional(),
  brightnessPercent: percent.optional(),
  dark: ranges.optional(),
  shape: shape.optional(),
  parts: parts.optional(),
};
const newProp = { name: label, leds, ...hardware };
export const propFields = z.object({ ...newProp, name: label.default('Prop') }).strict();
type Asked = z.output<z.ZodObject<typeof newProp>>;

const listParts = (all: PropDesign['parts']) => all.map((p) => p.name + ' (' + p.leds + ')').join(', ');
const sumOf = (all: { leds: number }[]) => all.reduce((n, p) => n + p.leds, 0);
function checkParts(all: PropDesign['parts'], total: number) {
  if (sumOf(all) !== total)
    throw new PlanError('The parts add up to ' + sumOf(all) + ' lights, but the prop has ' + total + '.');
}
function checkDark(dark: { from: number; to: number }[], total: number) {
  if (dark.some((r) => Math.max(r.from, r.to) > total))
    throw new PlanError('Dark lights must be within the ' + total + ' lights of the prop.');
}
function checkProp(profile: HardwareProfile) {
  const r = profileSchema.safeParse(profile);
  if (!r.success) throw new PlanError('That prop is not valid: ' + r.error.issues[0]!.message + '.');
}
const strip = (p: HardwareProfile) =>
  count(p.ledCount, 'light') + ' · ' + stripName(p.ledType) + ' · ' + orderName(p.colorOrder);
const limit = (value: number) => 'brightness limit ' + Math.round((value / 255) * 100) + '%';

/** The hardware somebody described. What they left out follows the same defaults as adding it by hand. */
export function buildProp(asked: Omit<Asked, 'name'>): Omit<HardwareProfile, 'id' | 'name'> {
  const { leds: total, dark, shape: outline } = asked;
  if (asked.parts) checkParts(asked.parts, total);
  if (dark) checkDark(dark, total);
  return {
    ledCount: total,
    ledType: asked.stripType === undefined ? 0 : typeOf(asked.stripType),
    colorOrder: asked.colorOrder === undefined ? 0 : orderOf(asked.colorOrder),
    brightnessCap: asked.brightnessPercent === undefined ? 255 : cap(asked.brightnessPercent),
    ...(dark?.length && { dark }),
    ...((outline || asked.parts) && {
      design: { ...drawShape(outline ?? 'Staff', total), parts: asked.parts ?? [{ name: 'Strip', leds: total }] },
    }),
  };
}
export function describeProp(p: HardwareProfile, asked: Omit<Asked, 'name'>): string[] {
  const guessed = [
    ...(asked.stripType === undefined ? ['strip type'] : []),
    ...(asked.colorOrder === undefined ? ['color order'] : []),
  ];
  return [
    'Prop “' +
      p.name +
      '” · ' +
      strip(p) +
      ' · ' +
      limit(p.brightnessCap) +
      (asked.shape ? ' · ' + describeShape(asked.shape) : '') +
      (asked.parts ? ' · ' + listParts(asked.parts) : '') +
      (p.dark ? ' · lights ' + formatLights(p.dark) + ' stay dark' : ''),
    ...(guessed.length
      ? ['The AI did not say the ' + guessed.join(' or ') + ' of “' + p.name + '”. Check it on the real prop']
      : []),
  ];
}

const unique = (all: { id: Id; name: string }[], name: string, own?: Id) => {
  if (all.some((x) => x.id !== own && x.name.trim().toLowerCase() === name.toLowerCase()))
    throw new PlanError('Choose a new prop name.', { code: 'name_taken' });
};
const wearers = {
  performers: z.array(ref).min(1).max(1024).optional(),
  group: ref.optional(),
};
const wearerRefs = { performers: 'person', group: 'group' } as const;
function people({ show }: Draft, { performers, group }: { performers?: string[]; group?: string }) {
  return [
    ...new Set([
      ...(performers ?? []).map((p) => find(show.performers, p).id),
      ...(group === undefined ? [] : find(show.groups, group).performerIds),
    ]),
  ];
}
/** What new hardware does to lighting that is already there. Studio says the same before somebody saves a prop. */
function consequences({ show }: Draft, before: Show): string[] {
  const { clips, saved } = reviewAssignment(before, show);
  const words = {
    size: 'no longer fits its lights',
    parts: 'names other parts',
    direction: 'now starts from the other end',
  };
  return [
    ...clips.map(
      (c) =>
        count(c.clipIds.length, 'clip') +
        ' on ' +
        (show.tracks.find((t) => t.id === c.trackId)?.name ?? 'a track') +
        ' · ' +
        words[c.kind],
    ),
    ...saved.map((s) => 'Saved sequence ' + s.name + ' is made for ' + s.leds + ' lights'),
  ];
}
function give(d: Draft, profile: HardwareProfile | null, ids: Id[]) {
  const { show } = d;
  const before = { ...show, performers: show.performers.map((p) => ({ ...p })) };
  setProfile(show, ids, profile?.id ?? null);
  d.say((profile ? 'Give ' + profile.name + ' to ' : 'Take the prop type from ') + count(ids.length, 'performer'));
  d.say(...consequences(d, before));
}

const prop = ability(
  'prop',
  { ...newProp, ...wearers },
  {
    refs: wearerRefs,
    makes: 'prop',
    about:
      '{"op":"prop","name":"Hoop","leds":120,"stripType":"WS2812B","colorOrder":"GRB","brightnessPercent":60,"dark":[{"from":1,"to":4}],"shape":[{"arc":{"x":0,"y":0,"width":36}}],"parts":[{"name":"Left","leds":60},{"name":"Right","leds":60}],"performers":["‹person›"]} adds a prop type. Only name and leds are required. performers or "group":"‹group›" gives it to people. stripType: ' +
      strips.join(', ') +
      '. colorOrder: ' +
      COLOR_ORDERS.join(', ') +
      '. Never guess leds, stripType, colorOrder or dark. Use what the user told you, or leave the optional ones out and say that they need checking. dark lists lights that stay off in every show.\nshape is one of ' +
      names.join(', ') +
      ', or a list of strokes as the audience sees the prop, in the order the strip runs through them. A stroke is {"points":[[0,0],[0,36],[12,48]],"closed":false} or {"arc":{"x":0,"y":0,"width":36,"height":20,"from":0,"to":180}}. "smooth":true runs one smooth line through all points, for shapes such as an S, a heart or a wing, and "smooth":[2,3] does it only at those points and keeps the others sharp. An S needs about seven smooth points. x grows to the right and y grows up, in any unit. Angles start at the right and turn counterclockwise, so "from":180,"to":0 runs over the top from left to right. Lights are spread by length unless every stroke has "leds". The strip can jump between strokes. parts name stretches of lights from the data input, and add up to leds.',
    run(d, a) {
      const { show } = d;
      unique(show.profiles, a.name);
      const profile = addProfile(show, newId('prop'), { ...buildProp(a), name: a.name });
      checkProp(profile);
      d.say(...describeProp(profile, a));
      const ids = people(d, a);
      if (ids.length) give(d, profile, ids);
    },
  },
);

const editProp = ability(
  'editProp',
  { prop: ref, name: label.optional(), leds: leds.optional(), ...hardware },
  {
    refs: { prop: 'prop' },
    renames: 'prop',
    about:
      '{"op":"editProp","prop":"‹prop›","leds":144,"brightnessPercent":50} changes a prop type for everyone who carries it. Give any of name, leds, stripType, colorOrder, brightnessPercent, dark, shape and parts, as in prop. "dark":[] lights them all again. With new leds and no parts, the parts keep their proportions. Split clips made for the old number of lights must then be fitted with fitParts, in the same draft.',
    run(d, a) {
      const { show } = d;
      const p = find(show.profiles, a.prop);
      const { prop: _, op: __, ...given } = a as typeof a & { op: string };
      if (!Object.values(given).some((v) => v !== undefined))
        throw new PlanError('Say what to change about the prop.');
      const before = { ...show, profiles: structuredClone(show.profiles) };
      const was = structuredClone(p);
      if (a.name !== undefined) {
        unique(show.profiles, a.name, p.id);
        p.name = a.name;
      }
      if (a.leds !== undefined) p.ledCount = a.leds;
      if (a.stripType !== undefined) p.ledType = typeOf(a.stripType);
      if (a.colorOrder !== undefined) p.colorOrder = orderOf(a.colorOrder);
      if (a.brightnessPercent !== undefined) p.brightnessCap = cap(a.brightnessPercent);
      const resized = p.ledCount !== was.ledCount;
      if (a.dark || (resized && p.dark)) {
        if (a.dark) checkDark(a.dark, p.ledCount);
        const dark = a.dark ?? withinStrip(p.dark!, p.ledCount);
        if (dark.length) p.dark = dark;
        else delete p.dark;
      }
      let spread = false;
      if (a.shape || a.parts || (resized && p.design)) {
        const { points = structuredClone(routes.Staff), knots, lights, parts: old } = p.design ?? {};
        if (a.parts) checkParts(a.parts, p.ledCount);
        spread = !a.shape && resized && !!lights;
        p.design = {
          ...(a.shape
            ? drawShape(a.shape, p.ledCount)
            : { points, ...(knots && { knots }), ...(lights && !resized && { lights }) }),
          parts:
            a.parts ??
            (old
              ? attempt('That prop has more parts than lights.', () => resizeParts(old, p.ledCount))
              : [{ name: 'Strip', leds: p.ledCount }]),
        };
      }
      checkProp(p);
      const dark = (v: HardwareProfile) =>
        v.dark ? 'lights ' + formatLights(v.dark) + ' stay dark' : 'no dark lights';
      const facts: [string, string][] = [
        [was.name, p.name],
        [strip(was), strip(p)],
        [limit(was.brightnessCap), limit(p.brightnessCap)],
        [dark(was), dark(p)],
      ];
      const users = show.performers.filter((x) => x.profileId === p.id).length;
      d.say(
        [
          'Change prop ' + was.name,
          ...facts.filter(([x, y]) => x !== y).map(([x, y]) => x + ' → ' + y),
          ...(a.shape ? [describeShape(a.shape)] : []),
          ...(p.design && (a.parts || resized) ? ['parts ' + listParts(p.design.parts)] : []),
          count(users, 'performer'),
        ].join(' · '),
      );
      if (spread)
        d.say('The lights of ' + p.name + ' are spread evenly along its outline again. Check where each one sits');
      d.say(...consequences(d, before));
    },
  },
);

const deleteProp = ability(
  'deleteProp',
  { prop: ref },
  {
    refs: { prop: 'prop' },
    about:
      '{"op":"deleteProp","prop":"‹prop›"} removes a prop type. Whoever carried it has none until you use giveProp.',
    run(d, a) {
      const p = find(d.show.profiles, a.prop);
      const users = d.show.performers.filter((x) => x.profileId === p.id).length;
      deleteProfile(d.show, p.id);
      d.say('Delete prop ' + p.name + (users ? ' · ' + count(users, 'performer') + ' left without one' : ''));
    },
  },
);

const giveProp = ability(
  'giveProp',
  { prop: ref.nullable(), ...wearers },
  {
    refs: { prop: 'prop', ...wearerRefs },
    about:
      '{"op":"giveProp","prop":"‹prop›","performers":["‹person›"]} says which prop type people carry. Use performers, or "group":"‹group›". "prop":null takes it away.',
    run(d, a) {
      const ids = people(d, a);
      if (!ids.length) throw new PlanError('Choose who gets the prop.');
      give(d, a.prop === null ? null : find(d.show.profiles, a.prop), ids);
    },
  },
);

const fitParts = ability(
  'fitParts',
  { clip: ref.optional(), track: ref.optional() },
  {
    refs: { clip: 'clip', track: 'track' },
    about:
      '{"op":"fitParts","track":"‹track›"} resizes split clips that were made for another number of lights, so they fit the props on their track. Layers and later looks move along. Use "clip":"‹clip›" for one clip, or neither for the whole show.',
    run(d, a) {
      const { show } = d;
      const track = a.track === undefined ? null : find(show.tracks, a.track);
      const only = a.clip === undefined ? null : clipOf(d, a.clip).clip;
      const fitted = new Map<string, number>();
      const lost: string[] = [];
      for (const clip of show.clips) {
        const on = show.tracks.find((t) => t.id === clip.trackId)!;
        if ((only && clip !== only) || (track && on !== track)) continue;
        const target = targetProfile(show, on.id);
        if (!clip.segments || !target || stripLength(clip.segments) === target.ledCount) continue;
        if (on.lock) throw new PlanError('Choose an unlocked track.', { code: 'locked_track' });
        const from = clip.segments;
        const own = target.design?.parts;
        // The parts of the prop when there are as many. Otherwise the clip keeps its own proportions.
        const to =
          own?.length === from.length
            ? own
            : attempt('A clip has more parts than its props have lights.', () =>
                resizeParts(
                  from.map(({ name, leds }) => ({ name, leds })),
                  target.ledCount,
                ),
              );
        const { steps, layers } = retarget(
          [clip],
          stripLength(from),
          { leds: target.ledCount, parts: to },
          to.map((_, i) => ({ from: i })),
          { lap: 'time', sizes: 'scale' },
        );
        const next = steps[0]!;
        clip.segments = next.segments;
        if (next.layers) clip.layers = next.layers;
        else delete clip.layers;
        lost.push(...layers.flatMap((l) => (l.after ? [] : [l.name])));
        fitted.set(on.name, (fitted.get(on.name) ?? 0) + 1);
        d.touch(clip.start);
      }
      if (!fitted.size) throw new PlanError('Every split clip there already fits its props.');
      for (const [name, n] of fitted) d.say('Fit ' + count(n, 'split clip') + ' on ' + name + ' to their props');
      if (lost.length) d.say('Remove layers with no lights left · ' + lost.join(', '));
    },
  },
);

// ------------------------------------------------------------ plans from measurements

const inUnit = z.number().min(-100_000).max(100_000);
const sectionKey = z.union([z.number().int().min(1).max(4096), label.max(32)]);
const line = z
  .object({
    points: z.array(dot).min(2).max(127),
    closed: z.boolean().default(false),
    smooth,
    sections: z
      .array(
        z
          .object({
            name: label.max(32).optional(),
            curve: z.number().min(-330).max(330).optional(),
            length: size.optional(),
          })
          .strict(),
      )
      .max(127)
      .default([]),
  })
  .strict();
const oval = z
  .object({
    name: label.max(32).optional(),
    oval: z
      .object({
        x: inUnit,
        y: inUnit,
        width: size,
        height: size.optional(),
        rotation: turn.default(0),
        start: turn.default(0),
        clockwise: z.boolean().default(false),
      })
      .strict(),
  })
  .strict();
const planFields = {
  unit: z.enum(LENGTH_UNITS).optional(),
  pieces: z
    .array(oneOf((v) => (v && typeof v === 'object' && 'oval' in v ? oval : line)))
    .min(1)
    .max(32)
    .optional(),
  runs: z
    .array(
      z
        .object({
          name: label.max(32).optional(),
          use: z.enum(['show', 'dark', 'wire']).default('show'),
          back: z.boolean().default(false),
          first: leds.nullable().default(null),
          leds: leds.nullable().default(null),
          spacing: size.nullable().default(null),
          start: z.number().min(0).max(100_000).default(0),
          end: z.number().min(0).max(100_000).default(0),
          path: z
            .array(z.object({ section: sectionKey, reverse: z.boolean().default(false) }).strict())
            .max(512)
            .default([]),
        })
        .strict(),
    )
    .max(64)
    .optional(),
  pins: z
    .array(
      z
        .object({
          light: leds,
          section: sectionKey,
          from: z.enum(['start', 'end']).default('start'),
          at: z.number().min(0).max(100_000),
        })
        .strict(),
    )
    .max(4096)
    .optional(),
  leds: leds.nullable().optional(),
  stripType: stripType.nullable().optional(),
  colorOrder: colorOrder.nullable().optional(),
  brightnessPercent: percent.optional(),
  parts: parts.optional(),
};
type PlanAsked = z.output<z.ZodObject<typeof planFields>>;
/** Every section in order, as runs count them. */
export const planSections = ({ pieces }: PlanDrawing) =>
  pieces.flatMap((p) =>
    p.kind === 'oval' ? [{ id: p.id, name: p.name }] : p.sections.map(({ id, name }) => ({ id, name })),
  );

function drawPieces(given: NonNullable<PlanAsked['pieces']>, mm: number): PlanPiece[] {
  let n = 0;
  const name = (own?: string) => {
    n++;
    return own ?? 'Section ' + n;
  };
  return given.map((piece): PlanPiece => {
    if ('oval' in piece) {
      const { x, y, width, height = width, ...rest } = piece.oval;
      return {
        kind: 'oval',
        id: newId('piece'),
        name: name(piece.name),
        x: x * mm,
        y: y * mm,
        width: width * mm,
        height: height * mm,
        ...rest,
      };
    }
    return attempt('That line cannot be drawn. Check its points, curves and lengths.', () => {
      let drawn: PlanLine = { kind: 'line', id: newId('piece'), closed: false, corners: [], sections: [] };
      for (const k of smoothly(piece)) drawn = appendCorner(drawn, { ...k, x: k.x * mm, y: k.y * mm }, 'new');
      if (piece.closed) drawn = closeLine(drawn, 'new');
      if (piece.sections.length > drawn.sections.length)
        throw new PlanError('A line has one section between each two points.');
      drawn = {
        ...drawn,
        sections: drawn.sections.map((s, i) => ({ ...s, name: name(piece.sections[i]?.name) })),
      };
      piece.sections.forEach((s, i) => {
        if (s.curve) drawn = setSectionCurve(drawn, i, s.curve);
      });
      // Lengths last. Each one holds while the next is set.
      piece.sections.forEach((s, i) => {
        if (s.length === undefined) return;
        if (isSmooth(drawn, i))
          throw new PlanError(
            'Section ' + (i + 1) + ' follows smooth points, so it cannot have a length. Move its points instead.',
          );
        drawn = setSectionLength(drawn, i, s.length * mm);
      });
      return drawn;
    });
  });
}
function install(asked: PlanAsked, drawing: PlanDrawing, old: PlanInstallation, mm: number): PlanInstallation {
  const sections = planSections(drawing);
  const id = (key: string | number) => {
    const found =
      typeof key === 'number'
        ? sections[key - 1]
        : sections.find((s) => s.name.toLowerCase() === key.toLowerCase());
    if (!found)
      throw new PlanError(
        'A run or light names a section that is not drawn. Sections count from 1 to ' + sections.length + '.',
      );
    return found.id;
  };
  return {
    runs:
      asked.runs?.map(({ name, spacing, start, end, path, ...run }, i) => ({
        id: newId('run'),
        name: name ?? 'Run ' + (i + 1),
        ...run,
        spacing: spacing === null ? null : spacing * mm,
        start: start * mm,
        end: end * mm,
        path: path.map(({ section, reverse }) => ({ section: id(section), reverse })),
      })) ?? old.runs,
    pins:
      asked.pins?.map(({ light, section, from, at }) => ({
        address: light,
        section: id(section),
        from,
        at: at * mm,
      })) ?? old.pins,
  };
}

const plan = ability(
  'plan',
  { plan: ref.optional(), name: label.optional(), ...planFields },
  {
    refs: { plan: 'plan' },
    makes: 'plan',
    about:
      '{"op":"plan","name":"Tall arch","unit":"in","pieces":[{"points":[[0,0],[0,60],[40,60],[40,0]],"sections":[{"name":"Left post","length":60},{"name":"Top","curve":-180},{"name":"Right post","length":60}]}],"runs":[{"name":"Front strip","use":"show","leds":null,"spacing":0.66,"path":[{"section":"Left post"},{"section":"Top"},{"section":"Right post"}]}],"leds":null,"stripType":null,"colorOrder":null} records a prop before it is wired, from measurements. Use it to work out how many lights fit and where each one lands. It lights nothing until propFromPlan.\npieces are lines, or {"name":"Hoop","oval":{"x":0,"y":0,"width":36,"height":36}}. A line has one section between each two points. "smooth":true on a line runs one smooth line through all its points, and "smooth":[2,3] only at those points. Give a section "length" only when the user measured it, and never beside a smooth point. curve is degrees turned along it, positive to the left as you travel. runs are strip or wire in signal order: use show, dark or wire. back true is mounted behind. leds is a count somebody made and spacing is center to center. first, start and end are optional, for the first address and the clear length at each end. path follows sections by name or number, with "reverse":true against the drawing. "pins":[{"light":24,"section":"Top","from":"start","at":3}] records a light somebody found. Leave out or use null for anything nobody has measured. Studio lists what is still unknown.\nTo change a plan add "plan":"‹plan›" and only the fields that change. pieces, runs, pins and parts each replace what was there.',
    run(d, a) {
      const { show } = d;
      const old = a.plan === undefined ? null : find(show.plans, a.plan);
      const name = a.name ?? old?.name;
      if (!name) throw new PlanError('Name the plan.');
      unique(show.plans, name, old?.id);
      const unit = a.unit ?? old?.drawing.unit ?? 'in';
      const mm = MM[unit];
      if (!old && !a.pieces) throw new PlanError('Draw the plan with pieces.');
      if (a.pieces && !a.runs && old?.installation.runs.length)
        throw new PlanError('Give runs too, because they follow the pieces that change.');
      const drawing: PlanDrawing = { unit, pieces: a.pieces ? drawPieces(a.pieces, mm) : old!.drawing.pieces };
      const drawnSections = new Set(drawing.pieces.flatMap(pieceSections));
      const kept = old?.installation ?? emptyInstallation();
      const installation = install(
        a,
        drawing,
        { ...kept, pins: kept.pins.filter((p) => drawnSections.has(p.section)) },
        mm,
      );
      const ledType =
        a.stripType === undefined ? (old?.ledType ?? null) : a.stripType === null ? null : typeOf(a.stripType);
      const order =
        a.colorOrder === undefined
          ? (old?.colorOrder ?? null)
          : a.colorOrder === null
            ? null
            : orderOf(a.colorOrder);
      const next: PropPlan = {
        id: old?.id ?? newId('plan'),
        name,
        drawing,
        installation,
        selections: old?.selections ?? [],
        ledCount: a.leds === undefined ? (old?.ledCount ?? null) : a.leds,
        ledType,
        colorOrder: order,
        brightnessCap: a.brightnessPercent === undefined ? (old?.brightnessCap ?? 255) : cap(a.brightnessPercent),
        parts: [],
      };
      const map = planLights(next);
      // Runs that somebody counted already say how many lights there are.
      if (next.ledCount === null && map.runs.length && map.total !== null && !map.estimated)
        next.ledCount = map.total;
      if (next.ledCount === null) {
        if (a.parts) throw new PlanError('Name the parts of a plan once its light count is known.');
      } else {
        const total = next.ledCount;
        if (a.parts) checkParts(a.parts, total);
        next.parts = [a.parts, old?.parts, partsByRun(map)].find((p) => p?.length && sumOf(p) === total) ?? [
          { name: 'Strip', leds: total },
        ];
      }
      if (old) {
        const lights = (p: PropPlan) => stripLights(p.drawing, planLights(p), p.ledCount);
        next.selections = recheckSelections(old.selections, lights(old), lights(next));
      }
      const checked = planSchema.safeParse(next);
      if (!checked.success)
        throw new PlanError('That plan is not valid: ' + checked.error.issues[0]!.message + '.');
      savePlan(show, next);
      const fits = map.runs.reduce((n, r) => n + (r.count ?? 0), 0);
      d.say(
        (old ? 'Change plan “' : 'Save plan “') +
          name +
          '” · ' +
          count(planSections(drawing).length, 'section') +
          ' · ' +
          (next.ledCount !== null
            ? count(next.ledCount, 'light')
            : fits
              ? 'about ' + count(fits, 'light') + ' by its spacing, not counted'
              : 'light count unknown'),
      );
      const measured = drawing.pieces.flatMap((p) =>
        p.kind === 'line' ? p.sections.filter((s) => s.locked) : [],
      );
      if (measured.length && a.pieces)
        d.say(
          'Measured lengths in ' +
            name +
            ' · ' +
            a.pieces
              .flatMap((p) => ('sections' in p ? p.sections : []))
              .flatMap((s) =>
                s.length === undefined ? [] : [(s.name ?? 'a section') + ' ' + formatLength(s.length * mm, unit)],
              )
              .join(', '),
        );
      const missing = unresolvedPlan(next);
      if (missing.length) d.say('Still unknown for ' + name + ' · ' + missing.join(', '));
      for (const issue of planLights(next).issues)
        if (issue.kind === 'conflict') d.say('Settle this in ' + name + ' · ' + issue.message);
    },
  },
);

const deletePlan = ability(
  'deletePlan',
  { plan: ref },
  {
    refs: { plan: 'plan' },
    about: '{"op":"deletePlan","plan":"‹plan›"} deletes a plan. Props made from it stay.',
    run(d, a) {
      const p = find(d.show.plans, a.plan);
      d.show.plans = d.show.plans.filter((x) => x.id !== p.id);
      d.say('Delete plan ' + p.name);
    },
  },
);

const propFromPlan = ability(
  'propFromPlan',
  { plan: ref, name: label.optional(), ...wearers },
  {
    refs: { plan: 'plan', ...wearerRefs },
    makes: 'prop',
    about:
      '{"op":"propFromPlan","plan":"‹plan›","name":"Tall arch","performers":["‹person›"]} makes a prop type from a plan, with every light where the plan puts it. It is refused while anything about the plan is unknown. name, performers and group are optional.',
    run(d, a) {
      const { show } = d;
      const from = find(show.plans, a.plan);
      const name = a.name ?? from.name;
      unique(show.profiles, name);
      const profile = attempt('That plan still has something unknown. Inspect plans to see what is missing.', () =>
        planProfile(from, newId('prop'), name),
      );
      checkProp(profile);
      show.profiles.push(profile);
      d.say(
        'Prop “' +
          name +
          '” from plan ' +
          from.name +
          ' · ' +
          strip(profile) +
          ' · ' +
          listParts(profile.design!.parts),
      );
      const ids = people(d, a);
      if (ids.length) give(d, profile, ids);
    },
  },
);

export const propAbilities = [prop, editProp, deleteProp, giveProp, fitParts, plan, deletePlan, propFromPlan];
