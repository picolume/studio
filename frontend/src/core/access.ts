import { abilities, refWords, tell } from './abilities';
import { peakRange, type Peaks } from './audio';
import type { CompileResult } from './compile';
import { exportReadiness } from './compile';
import { CUSTOM } from './customEffect';
import { readDesign } from './effectDesign';
import { moveDuration, sortedSets, transitionTiming } from './drill';
import { EFFECTS } from './effects';
import { inspectShow, type InspectionContext } from './inspection';
import { MM } from './drawing';
import { findLandmarks } from './landmarks';
import {
  CUE_SLOTS,
  type Clip,
  type CustomEffect,
  type HardwareProfile,
  type Id,
  type LightKey,
  type PropPlan,
  type SequenceStep,
  type Show,
} from './model';
import { momentRecordingMs, momentShowMs, needsCheck, phraseRoles } from './music';
import { isEffect, newest, type Reusable } from './myEffects';
import { planLights, unresolvedPlan } from './plans';
import { orderName, planSections, smoothPoints, stripName } from './propAbilities';
import { isBlackout, reviewShow } from './review';
import { totalBeats } from './sequences';
import { routeKnots } from './smooth';
import { tempoMapOf } from './tempo';

/**
 * Answers an AI app outside Studio. Every field is chosen here, so anything new in
 * the show stays private until somebody adds it. Items are called clip3 or person12
 * because saved IDs can come from an import and contain names.
 */
export interface Sharing {
  /** Show, performer, track, group, prop, mark and phrase names, and messages that quote them. */
  names: boolean;
  /** Where each performer stands. Distances of moves count as positions. */
  positions: boolean;
  /** It may suggest changes. Only a person can apply one. */
  drafts: boolean;
  /** It may play a waiting draft on this computer. */
  playback: boolean;
}
/** A saved effect the app may place. Its ref stays the same for the whole connection. */
export interface ListedEffect {
  ref: string;
  item: Reusable;
  /** Kept on this computer. Otherwise it is saved in the open show only. */
  mine: boolean;
}
/** Everything saved, once each. The copy kept on this computer stands for the one in the show. */
export function savedEffects(show: Show, mine: Reusable[], refOf: (id: Id) => string): ListedEffect[] {
  const kept = new Set(mine.map((s) => s.id));
  return [
    ...mine.map((item) => ({ ref: refOf(item.id), item, mine: true })),
    ...(show.library ?? [])
      .filter(isEffect)
      .filter((s) => !kept.has(s.id))
      .map((item) => ({ ref: refOf(item.id), item, mine: false })),
  ];
}
export interface AccessSnapshot {
  document: string;
  revision: number;
  dirty: boolean;
  /** Somebody is dragging. The answer describes the show before that drag. */
  dragging: boolean;
  show: Show;
  result: CompileResult;
  context: InspectionContext;
  /** Null while My effects cannot be read. */
  effects: ListedEffect[] | null;
  /** How loud the loaded music is. Null without music, or before it has loaded. */
  peaks?: Peaks | null;
}
export class AccessError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly next = '',
  ) {
    super(message);
  }
}

export const PAGE = 50;
const PAGE_SIZE = 200_000;
export const accessTopics = [
  'tracks',
  'clips',
  'groups',
  'performers',
  'props',
  'drill',
  'positions',
  'timing',
  'lit',
  'effects',
  'myEffects',
  'customEffects',
  'sections',
  'sequences',
  'palettes',
  'plans',
  'music',
  'actions',
] as const;
type Topic = (typeof accessTopics)[number];
type Item = { ref: string } & Record<string, unknown>;

/** What each check means, without quoting the project. */
export const plainIssues: Record<string, string> = {
  'no-events': 'Nothing in the show lights a prop.',
  'unknown-effect': 'A clip uses an effect this Studio does not know. It was skipped.',
  'no-props': 'A clip is on a track whose group has no props.',
  'past-end': 'A clip runs past the end of the show and is cut off.',
  'segment-size': 'A split strip clip has a different number of lights than some of its props.',
  'new-receivers': 'The show uses looks that need receiver firmware 0.4.0 or later.',
  overlap: 'Two clips on one track overlap. The later one wins.',
  'cue-unassigned': 'Not every remote cue has a rehearsal mark.',
  'mute-exported': 'Muted and soloed tracks only affect the preview. Every track is exported.',
  'event-limit': 'The show needs more events than a receiver can hold.',
  'key-limit': 'The show needs more keyframes than a receiver can hold.',
  'mark-past-end': 'A rehearsal mark is at or after the end of the show.',
  unpatched: 'Some performers have no prop ID and get no lighting.',
  'prop-plan': 'The project has prop plans, which are not part of the exported show.',
  'firmware-id': 'Some prop IDs are above 20, the highest the standard receiver can select.',
  'duplicate-prop': 'Two performers have the same prop ID.',
  'no-profile': 'Some props have no hardware profile.',
};

export const round = (n: number, places = 3) => +n.toFixed(places);
export const canShare = (choice: string) =>
  `The user can turn on ${choice} in PicoLume Studio under AI, Use your own AI app.`;
const say = (ok: boolean, name: string | undefined) => (ok && name ? { name } : {});

export function refs(show: Show) {
  const of = (kind: string, items: readonly { id: Id }[]) =>
    new Map(items.map((x, i) => [x.id, kind + (i + 1)] as const));
  return {
    track: of('track', show.tracks),
    clip: of('clip', show.clips),
    group: of('group', show.groups),
    person: of('person', show.performers),
    prop: of('prop', show.profiles),
    set: of('set', sortedSets(show.drill)),
    mark: of('mark', show.marks),
    section: of('section', show.sections),
    sequence: of('sequence', show.sequences ?? []),
    palette: of(
      'palette',
      (show.library ?? []).filter((s) => s.kind === 'palette'),
    ),
    plan: of('plan', show.plans),
    phrase: of('phrase', show.music?.phrases ?? []),
    moment: of('moment', show.music?.moments ?? []),
  };
}
type Refs = ReturnType<typeof refs>;

/** Only the controls an effect uses, and only values of the expected kind. */
function controls(effect: string, params: Record<string, unknown>) {
  const def = Object.hasOwn(EFFECTS, effect) ? EFFECTS[effect]! : undefined;
  const out: Record<string, unknown> = {};
  for (const key of def?.params ?? []) {
    const v = params[key];
    const known =
      key === 'color' || key === 'color2'
        ? /^#[0-9a-f]{6}$/i.test(String(v))
        : key === 'direction'
          ? ['lr', 'rl', 'fb', 'co'].includes(String(v))
          : key === 'reverse'
            ? typeof v === 'boolean'
            : Number.isFinite(v);
    if (known) out[key] = v;
  }
  return out;
}
function look(
  x: { effect: string; params: Clip['params']; keys?: LightKey[]; custom?: Clip['custom'] },
  names: boolean,
) {
  const def = Object.hasOwn(EFFECTS, x.effect) ? EFFECTS[x.effect]! : undefined;
  return {
    effect: def?.name ?? 'Unknown effect',
    ...(def ? { id: x.effect } : {}),
    ...(x.effect === CUSTOM ? say(names, x.custom?.name) : { controls: controls(x.effect, x.params) }),
    ...(x.keys ? { keys: x.keys.map((k) => ({ ...k })) } : {}),
  };
}
/** What a clip, a saved step or a saved effect plays. Parts, later looks and layers count from one, in this order. */
function plays(
  step: Pick<SequenceStep, 'effect' | 'params' | 'keys' | 'custom' | 'segments' | 'layers' | 'blend'>,
  names: boolean,
) {
  return {
    ...(step.segments
      ? {
          parts: step.segments.map((s) => ({
            leds: s.leds,
            ...say(names, s.name),
            ...look(s, names),
            ...(s.later?.length
              ? { later: s.later.map((l) => ({ at: l.at.value, unit: l.at.unit, ...look(l, names) })) }
              : {}),
          })),
        }
      : look(step, names)),
    ...(step.layers?.length
      ? {
          layers: step.layers.map((l) => ({
            ...say(names, l.name),
            ...(l.off ? { off: true } : {}),
            lights: l.lights.length ? l.lights.map(({ from, to }) => ({ from, to })) : 'all',
            mode: l.mode,
            amount: l.amount,
            start: l.at,
            length: l.for,
            unit: l.unit,
            ...look(l, names),
          })),
        }
      : {}),
    ...(step.blend
      ? {
          blend: {
            kind: step.blend.kind,
            length: step.blend.length.value,
            unit: step.blend.length.unit,
            hold: step.blend.hold,
          },
        }
      : {}),
  };
}

function clipItem(show: Show, r: Refs, clip: Clip, tm: ReturnType<typeof tempoMapOf>, names: boolean): Item {
  const end = Math.min(clip.start + clip.length, show.lengthBeats);
  return {
    ref: r.clip.get(clip.id)!,
    track: r.track.get(clip.trackId),
    startBeat: round(clip.start),
    lengthBeats: round(clip.length),
    startMs: Math.round(tm.beatToMs(clip.start)),
    endMs: Math.round(tm.beatToMs(end)),
    ...plays(clip, names),
    ...(isBlackout(clip) ? { blackout: true } : {}),
  };
}

/** A prop as the prop action takes it. Its outline is measured from the lower left, and has no physical size. */
export function propFacts(p: HardwareProfile, names: boolean) {
  return {
    leds: p.ledCount,
    stripType: stripName(p.ledType),
    colorOrder: orderName(p.colorOrder),
    brightnessPercent: Math.round((p.brightnessCap / 255) * 100),
    parts: p.design?.parts.map((x) => ({ leds: x.leds, ...say(names, x.name) })) ?? [],
    dark: p.dark?.map(({ from, to }) => ({ from, to })) ?? [],
    ...(p.design
      ? {
          outline: routeKnots(p.design).map(({ x, y }) => [round(x, 1), round(320 - y, 1)]),
          ...smoothPoints(routeKnots(p.design)),
          ...(p.design.lights
            ? { lightsPlaced: 'Each light has its own place, which the outline does not show.' }
            : {}),
        }
      : { outline: null }),
  };
}
/** A plan in the unit it was measured in, as the plan action takes it, with what Studio worked out. */
export function planFacts(plan: PropPlan, names: boolean) {
  const { drawing, installation } = plan;
  const mm = MM[drawing.unit];
  const of = (n: number) => round(n / mm, 3);
  const sections = new Map(planSections(drawing).map((s, i) => [s.id, i + 1]));
  const map = planLights(plan);
  return {
    unit: drawing.unit,
    pieces: drawing.pieces.map((p) =>
      p.kind === 'oval'
        ? {
            section: sections.get(p.id),
            ...say(names, p.name),
            oval: {
              x: of(p.x),
              y: of(p.y),
              width: of(p.width),
              height: of(p.height),
              rotation: p.rotation,
              start: p.start,
              clockwise: p.clockwise,
            },
          }
        : {
            points: p.corners.map((c) => [of(c.x), of(c.y)]),
            closed: p.closed,
            ...smoothPoints(p.corners),
            sections: p.sections.map((s) => ({
              section: sections.get(s.id),
              ...say(names, s.name),
              curve: s.curve,
              measured: s.locked,
            })),
          },
    ),
    runs: map.runs.map(({ run, first, last, count, estimated, length }) => ({
      ...say(names, run.name),
      use: run.use,
      back: run.back,
      first: run.first,
      leds: run.leds,
      spacing: run.spacing === null ? null : of(run.spacing),
      start: of(run.start),
      end: of(run.end),
      path: run.path.map((l) => ({ section: sections.get(l.section), reverse: l.reverse })),
      workedOut: {
        firstLight: first,
        lastLight: last,
        lights: count,
        counted: !estimated,
        pathLength: of(length),
      },
    })),
    pins: installation.pins.map((p) => ({
      light: p.address,
      section: sections.get(p.section),
      from: p.from,
      at: of(p.at),
    })),
    leds: plan.ledCount,
    stripType: plan.ledType === null ? null : stripName(plan.ledType),
    colorOrder: plan.colorOrder === null ? null : orderName(plan.colorOrder),
    brightnessPercent: Math.round((plan.brightnessCap / 255) * 100),
    parts: plan.parts.map((x) => ({ leds: x.leds, ...say(names, x.name) })),
    unknown: unresolvedPlan(plan),
    conflicts: names
      ? map.issues.filter((i) => i.kind === 'conflict').map((i) => i.message)
      : map.issues.filter((i) => i.kind === 'conflict').length,
  };
}

const MOST_LEVELS = 256;
const loudness = (peaks: Peaks, fromMs: number, toMs: number) => {
  const range = peakRange(peaks, fromMs, toMs);
  return range ? Math.round(100 * Math.max(-range[0], range[1])) : 0;
};
/** What can be measured about the music. Nobody here can hear what it is. */
function listen(show: Show, peaks: Peaks | null, from: number, to: number): Item[] {
  if (!show.audio) return [];
  if (!peaks) throw new AccessError('not_ready', 'The music has not loaded.', 'Try again in a few seconds.');
  const tm = tempoMapOf(show.tempo);
  const { offsetMs } = show.audio;
  const beatAt = (ms: number) => round(tm.msToBeat(ms - offsetMs));
  const end = Math.min(to, show.lengthBeats);
  const stride = Math.max(0.25, Math.ceil(((end - from) / MOST_LEVELS) * 4) / 4);
  const steps = Math.max(0, Math.ceil((end - from) / stride));
  return [
    {
      ref: 'recording',
      durationMs: Math.round(peaks.durationMs),
      beatOneMs: Math.round(offsetMs),
      endsAtBeat: beatAt(peaks.durationMs),
      showEndsAtBeat: show.lengthBeats,
    },
    {
      ref: 'levels',
      fromBeat: from,
      beatsPerLevel: stride,
      percent: Array.from({ length: steps }, (_, i) =>
        loudness(
          peaks,
          tm.beatToMs(from + i * stride) + offsetMs,
          tm.beatToMs(Math.min(end, from + (i + 1) * stride)) + offsetMs,
        ),
      ),
    },
    ...findLandmarks(peaks)
      .map((l, i) => ({
        ref: 'sound' + (i + 1),
        change: l.why,
        beat: beatAt(l.ms),
        recordingMs: Math.round(l.ms),
        decibels: round(l.strength, 1),
      }))
      .filter((l) => l.beat >= from && l.beat < to),
  ];
}

/** Every custom effect in a clip or a saved effect, with all of its controls and where it plays. */
function designs(step: SequenceStep, names: boolean, from: (id: Id) => string | undefined) {
  type Look = { effect: string; params: Clip['params']; custom?: CustomEffect; saved?: { id: Id } };
  const all: Record<string, unknown>[] = [];
  const add = (x: Look, where: object) => {
    if (!x.custom) return;
    const saved = x.saved && from(x.saved.id);
    all.push({ ...where, design: readDesign(x.custom, names), ...(saved ? { savedEffect: saved } : {}) });
  };
  if (step.segments)
    step.segments.forEach((p, i) => {
      const part = { part: i + 1, leds: p.leds };
      add(p, part);
      p.later?.forEach((l, n) => add(l, { ...part, laterLook: n + 1, startsAfter: { ...l.at } }));
    });
  else add(step, {});
  step.layers?.forEach((l, i) =>
    add(l, {
      layer: i + 1,
      ...(l.off ? { off: true } : {}),
      lights: l.lights.length ? l.lights.map(({ from, to }) => ({ from, to })) : 'all',
      mode: l.mode,
      amountPercent: l.amount,
      startsAfter: { value: l.at, unit: l.unit },
      lasts: l.for === null ? null : { value: l.for, unit: l.unit },
    }),
  );
  return all;
}

/** Why each performer's prop looks the way it does. Same order as the preview and the receivers. */
function litAt(show: Show, r: Refs, beat: number, names: boolean): Item[] {
  const seats = new Map(show.profiles.map((p) => [p.id, p]));
  const groups = new Map(show.groups.map((g) => [g.id, new Set(g.performerIds)]));
  const lanes = show.tracks.map((t) => ({
    group: groups.get(t.groupId),
    clips: show.clips
      .filter(
        (c) => c.trackId === t.id && c.start <= beat && beat < Math.min(c.start + c.length, show.lengthBeats),
      )
      .reverse()
      .sort((a, b) => b.start - a.start),
  }));
  const shared = new Set(
    show.performers.map((p) => p.propId).filter((id, i, all): id is number => id != null && all.indexOf(id) !== i),
  );
  return show.performers.map((p) => {
    const own = lanes.filter((l) => l.group?.has(p.id));
    const clips = own.flatMap((l) => l.clips);
    const [top, ...covered] = clips;
    const dark =
      p.propId == null
        ? 'No prop ID is assigned.'
        : !p.profileId || !seats.has(p.profileId)
          ? 'No hardware profile is assigned.'
          : !own.length
            ? 'No track lights this performer.'
            : !top
              ? 'No clip on its tracks plays here.'
              : isBlackout(top)
                ? 'The clip is a blackout.'
                : undefined;
    return {
      ref: r.person.get(p.id)!,
      ...say(names, p.label),
      propId: p.propId,
      ...(top ? { clip: r.clip.get(top.id) } : {}),
      ...(covered.length ? { covers: covered.map((c) => r.clip.get(c.id)) } : {}),
      ...(dark ? { dark } : {}),
      ...(p.propId != null && shared.has(p.propId) ? { conflict: 'Another performer has the same prop ID.' } : {}),
    };
  });
}

interface Query {
  topic: Topic;
  refs?: string[];
  beat?: number;
  from?: number;
  to?: number;
  cursor?: string;
}
function list(
  show: Show,
  q: Query,
  sharing: Sharing,
  effects: ListedEffect[] | null,
  peaks: Peaks | null,
): Item[] {
  const { names, positions } = sharing;
  const r = refs(show);
  const tm = tempoMapOf(show.tempo);
  const at = (beat: number) => ({ beat: round(beat), ms: Math.round(tm.beatToMs(beat)) });
  const { from = 0, to = Infinity } = q;
  const within = (start: number, end = start) =>
    end > start ? start < to && end > from : start >= from && start < to;
  const placed = (x: { ref: string | undefined }): x is Item => !!x.ref;
  const sets = sortedSets(show.drill);
  switch (q.topic) {
    case 'tracks':
      return show.tracks.map((t, i) => ({
        ref: r.track.get(t.id)!,
        ...say(names, t.name),
        order: i + 1,
        group: r.group.get(t.groupId),
        clips: show.clips.filter((c) => c.trackId === t.id).length,
        locked: t.lock,
        muted: t.mute,
        soloed: t.solo,
      }));
    case 'clips':
      return show.clips
        .filter((c) => within(c.start, c.start + c.length))
        .sort((a, b) => a.start - b.start)
        .map((c) => clipItem(show, r, c, tm, names));
    case 'groups':
      return show.groups.map((g) => ({
        ref: r.group.get(g.id)!,
        ...say(names, g.name),
        color: g.color,
        performers: g.performerIds.length,
        members: g.performerIds.flatMap((id) => r.person.get(id) ?? []),
        tracks: show.tracks.filter((t) => t.groupId === g.id).map((t) => r.track.get(t.id)),
      }));
    case 'performers':
      return show.performers.map((p) => ({
        ref: r.person.get(p.id)!,
        ...say(names, p.label),
        section: (p.sectionId && r.section.get(p.sectionId)) || null,
        propId: p.propId,
        prop: (p.profileId && r.prop.get(p.profileId)) || null,
        groups: show.groups.filter((g) => g.performerIds.includes(p.id)).map((g) => r.group.get(g.id)),
      }));
    case 'props':
      return show.profiles.map((p) => ({
        ref: r.prop.get(p.id)!,
        ...say(names, p.name),
        performers: show.performers.filter((x) => x.profileId === p.id).length,
        ...propFacts(p, names),
      }));
    case 'drill':
      return sets.flatMap((s, i) => {
        if (!within(s.beat)) return [];
        const before = sets[i - 1];
        const timing = before && transitionTiming(before, s, tm);
        const moves =
          before && positions
            ? show.performers
                .flatMap((p) => {
                  const a = before.positions[p.id],
                    b = s.positions[p.id];
                  return a && b
                    ? [{ ref: r.person.get(p.id), yards: round(Math.hypot(a.x - b.x, a.y - b.y), 2) }]
                    : [];
                })
                .sort((a, b) => b.yards - a.yards)
                .slice(0, 5)
            : undefined;
        return {
          ref: r.set.get(s.id)!,
          ...say(names, s.label),
          ...at(s.beat),
          moveCounts: before ? round(moveDuration(before, s)) : 0,
          moveSeconds: round(timing?.seconds ?? 0, 2),
          withoutPosition: show.performers.filter((p) => !s.positions[p.id]).length,
          ...(moves ? { longestMoves: moves } : {}),
        };
      });
    case 'positions': {
      const set = sets.find((s) => r.set.get(s.id) === q.refs?.[0]);
      if (!set)
        throw new AccessError('unknown_ref', 'Give the ref of one drill set.', 'Inspect drill to find it.');
      return show.performers.map((p) => {
        const spot = set.positions[p.id];
        return {
          ref: r.person.get(p.id)!,
          ...say(names, p.label),
          ...(spot ? { x: round(spot.x, 2), y: round(spot.y, 2) } : { missing: true }),
        };
      });
    }
    case 'timing': {
      const cue = new Map(CUE_SLOTS.map((slot) => [show.cues[slot], slot]));
      return [
        ...show.tempo.map((t, i) => ({
          ref: 'tempo' + (i + 1),
          kind: 'tempo',
          ...at(t.startBeat),
          bpm: t.bpm,
          beatsPerMeasure: t.beatsPerMeasure,
        })),
        ...show.marks.map((m) => ({
          ref: r.mark.get(m.id)!,
          kind: 'mark',
          ...say(names, m.label),
          ...at(m.beat),
          ...(cue.has(m.id) ? { cue: cue.get(m.id) } : {}),
        })),
        ...(show.music?.phrases ?? []).map((p, i) => ({
          ref: 'phrase' + (i + 1),
          kind: 'phrase',
          ...say(names, p.label),
          ...at(p.start),
          endBeat: round(p.end),
          ...(phraseRoles.some((x) => x === p.role) ? { role: p.role } : {}),
        })),
        ...(show.music?.moments ?? []).map((m, i) => ({
          ref: 'moment' + (i + 1),
          kind: m.kind,
          ...say(names, m.label),
          ...at(tm.msToBeat(momentShowMs(show, m))),
          recordingSeconds: round(momentRecordingMs(show, m) / 1000),
          keeps: m.keeps,
          checkedWithMusic: !!m.recording && !needsCheck(show.music!, m),
        })),
      ]
        .filter((x) => within(x.beat, 'endBeat' in x ? x.endBeat : x.beat))
        .sort((a, b) => a.beat - b.beat);
    }
    case 'lit':
      return litAt(show, r, q.beat!, names).filter(placed);
    case 'effects':
      return Object.values(EFFECTS).map((e) => ({
        ref: e.id,
        name: e.name,
        about: e.description,
        controls: e.params,
        ...(e.id === CUSTOM
          ? { needs: 'A design, as described in studio_propose, and receiver firmware 0.4.0 or later.' }
          : {}),
      }));
    case 'myEffects':
      if (!effects)
        throw new AccessError(
          'not_ready',
          'Studio cannot read My effects right now.',
          'Try again in a few seconds. If it keeps happening, ask the user to open Effects in Studio.',
        );
      return effects.map(({ ref, item, mine }) => {
        const v = newest(item);
        const step = 'step' in v ? v.step : { ...v.look, length: 0 };
        const own = designs(step, names, () => undefined);
        return {
          ref,
          ...say(names, item.name),
          savedIn: mine ? 'My effects on this computer' : 'this show',
          kind: item.kind === 'effect' ? 'one effect' : 'parts or layers',
          leds: v.leds,
          ...('step' in v ? { lengthBeats: v.step.length } : {}),
          ...plays(step, names),
          ...(own.length ? { designs: own } : {}),
        };
      });
    case 'customEffects': {
      const from = new Map(effects?.map((e) => [e.item.id, e.ref]));
      return show.clips
        .filter((c) => within(c.start, c.start + c.length))
        .sort((a, b) => a.start - b.start)
        .flatMap((c) => {
          const own = designs(c, names, (id) => from.get(id));
          if (!own.length) return [];
          return [
            {
              ref: r.clip.get(c.id)!,
              track: r.track.get(c.trackId),
              startBeat: round(c.start),
              lengthBeats: round(c.length),
              designs: own,
            },
          ];
        });
    }
    case 'sections':
      return show.sections.map((s) => ({
        ref: r.section.get(s.id)!,
        ...say(names, s.name),
        color: s.color,
        performers: show.performers.filter((p) => p.sectionId === s.id).map((p) => r.person.get(p.id)),
      }));
    case 'sequences':
      return (show.sequences ?? []).map((s) => ({
        ref: r.sequence.get(s.id)!,
        ...say(names, s.name),
        lengthBeats: round(totalBeats(s.steps)),
        steps: s.steps.map((step) => ({ length: step.length, ...plays(step, names) })),
      }));
    case 'palettes':
      return (show.library ?? []).flatMap((s) =>
        s.kind === 'palette'
          ? [
              {
                ref: r.palette.get(s.id)!,
                ...say(names, s.name),
                colors: s.versions.at(-1)!.colors.map(({ color, name }) => ({ color, ...say(names, name) })),
                versions: s.versions.length,
              },
            ]
          : [],
      );
    case 'plans':
      return show.plans.map((p) => ({ ref: r.plan.get(p.id)!, ...say(names, p.name), ...planFacts(p, names) }));
    case 'music':
      return listen(show, peaks, from, to);
    case 'actions':
      return abilities.map((t) => ({ ref: t.op, about: tell(t, refWords) }));
  }
}

/** The full count, and as many as fit on one page. */
export const some = <T>(all: T[]) => ({ total: all.length, first: all.slice(0, PAGE) });
const bad = (message: string) => new AccessError('bad_request', message);
function parse(tool: string, raw: unknown): Record<string, unknown> {
  const args = raw ?? {};
  if (typeof args !== 'object' || Array.isArray(args)) throw bad('Arguments must be an object.');
  const allowed =
    tool === 'studio_overview'
      ? []
      : tool === 'studio_check_show'
        ? ['document', 'revision']
        : ['document', 'revision', 'topic', 'refs', 'beat', 'from', 'to', 'cursor'];
  const extra = Object.keys(args).find((k) => !allowed.includes(k));
  if (extra !== undefined) throw bad('That tool takes only: ' + (allowed.join(', ') || 'no arguments') + '.');
  return args as Record<string, unknown>;
}
function query(a: Record<string, unknown>): Query {
  const topic = accessTopics.find((t) => t === a.topic);
  if (!topic) throw bad('Choose a topic: ' + accessTopics.join(', ') + '.');
  for (const key of ['beat', 'from', 'to'] as const)
    if (a[key] !== undefined && !(typeof a[key] === 'number' && Number.isFinite(a[key]) && a[key] >= 0))
      throw bad(key + ' must be a beat, counted from 0.');
  if (
    a.refs !== undefined &&
    !(Array.isArray(a.refs) && a.refs.length <= 100 && a.refs.every((x) => typeof x === 'string'))
  )
    throw bad('refs must be a list of up to 100 refs.');
  if (a.cursor !== undefined && typeof a.cursor !== 'string') throw bad('cursor must be text.');
  if (topic === 'lit' && a.beat === undefined) throw bad('lit needs a beat.');
  if (topic !== 'lit' && a.beat !== undefined) throw bad('Only lit takes a beat. Use from and to instead.');
  if (
    !['clips', 'drill', 'timing', 'customEffects', 'music'].includes(topic) &&
    (a.from !== undefined || a.to !== undefined)
  )
    throw bad('Only clips, customEffects, drill, timing and music take from and to.');
  return { ...(a as unknown as Query), topic };
}
/** Ties a cursor to its question, so a page cannot continue a different list. */
function cursorKey(q: Query, revision: number, sharing: Sharing, items: Item[]) {
  const text = JSON.stringify([
    q.topic,
    q.refs,
    q.beat,
    q.from,
    q.to,
    revision,
    sharing.names,
    sharing.positions,
    // My effects can change without a new revision.
    ...(q.topic === 'myEffects' ? items.map((x) => x.ref) : []),
  ]);
  let h = 0;
  for (let i = 0; i < text.length; i++) h = (Math.imul(h, 31) + text.charCodeAt(i)) >>> 0;
  return h.toString(36);
}

/** Reads one committed snapshot. Never seeks, selects, saves, plays or contacts anything. */
export function answerAccess(tool: string, raw: unknown, sharing: Sharing, snapshot: AccessSnapshot) {
  const args = parse(tool, raw);
  const { document, revision, show, result } = snapshot;
  const { names, positions } = sharing;
  const base = { document, revision };
  if (tool === 'studio_overview') {
    const every = { ...show, tracks: show.tracks.map((t) => ({ ...t, mute: false, solo: false })) };
    const report = inspectShow(show, result, snapshot.context, 'summary');
    return {
      ...base,
      unsavedChanges: snapshot.dirty,
      ...(snapshot.dragging ? { note: 'Somebody is dragging something. This is the show before that.' } : {}),
      ...say(names, show.name),
      lengthBeats: show.lengthBeats,
      durationMs: report.durationMs,
      counts: {
        performers: report.performers,
        props: report.props,
        withoutPropId: report.unassigned,
        groups: report.groups,
        tracks: report.tracks,
        clips: report.clips,
        drillSets: show.drill.length,
        hardwareProfiles: show.profiles.length,
        propPlans: show.plans.length,
        sections: show.sections.length,
        savedSequences: show.sequences?.length ?? 0,
        marks: show.marks.length,
        phrases: show.music?.phrases.length ?? 0,
        moments: show.music?.moments.length ?? 0,
      },
      music: !!show.audio,
      cues: CUE_SLOTS.map((cue, i) => {
        const timeMs = result.wire.cues[i] ?? null;
        const mark = show.marks.find((m) => m.id === show.cues[cue]);
        return {
          cue,
          timeMs,
          ...say(names, mark?.label),
          // Every track counts, as it will on the props.
          lighting: timeMs == null ? [] : inspectShow(every, result, { ...snapshot.context, cue }).focus?.effects,
        };
      }),
      playheadMs: Math.round(report.playheadMs),
      selected: { clips: report.selection.clipCount, performers: report.selection.performerCount },
      canExport: report.readiness.canExport,
      suggestions: {
        allowed: sharing.drafts,
        previews: sharing.drafts && sharing.playback,
        note: sharing.drafts
          ? 'Use studio_propose. Only a person can apply a draft, and only a person can save.'
          : canShare('Suggest changes'),
      },
      notShared: [
        ...(names ? [] : ['names and labels. ' + canShare('Names')]),
        ...(positions ? [] : ['positions and distances. ' + canShare('Positions')]),
        'notes, phrase descriptions and field notes',
        'the recording and its file name',
        'file locations, other projects and AI keys',
      ],
      realProps: 'Unknown. Studio does not report here what is loaded on any receiver or what anybody saw.',
    };
  }
  if (typeof args.document !== 'string' || typeof args.revision !== 'number')
    throw new AccessError('bad_request', 'Give document and revision.', 'Call studio_overview first.');
  if (args.document !== document || args.revision !== revision)
    throw new AccessError('stale_revision', 'The show changed since then.', 'Call studio_overview again.');
  if (tool === 'studio_check_show') {
    const r = refs(show);
    const check = exportReadiness(result);
    const review = reviewShow(show, result);
    const spans = new Map<string, { startMs: number; endMs: number; performers: number }>();
    const unlit = review.passages.flatMap((p) => p.unlit);
    for (const u of unlit) {
      const key = u.startMs + '-' + u.endMs;
      const same = spans.get(key);
      if (same) same.performers += u.seat.performers.length;
      else
        spans.set(key, {
          startMs: Math.round(u.startMs),
          endMs: Math.round(u.endMs),
          performers: u.seat.performers.length,
        });
    }
    const gaps = [...spans.values()].sort((a, b) => a.startMs - b.startMs);
    return {
      ...base,
      canExport: check.canExport,
      issues: some(
        check.issues.map((d) => ({
          severity: d.severity,
          code: d.code,
          message: names ? d.message : (plainIssues[d.code] ?? 'Open Export in Studio to read this.'),
          ...(d.clipIds ? { clips: some(d.clipIds.flatMap((id) => r.clip.get(id) ?? [])) } : {}),
          ...(d.performerIds ? { performers: some(d.performerIds.flatMap((id) => r.person.get(id) ?? [])) } : {}),
        })),
      ),
      limits: {
        events: { used: check.events, most: check.maxEvents },
        keyframes: { used: check.keys, most: check.maxKeys },
        bytes: check.bytes,
      },
      unlit: { ...some(gaps), note: 'Nothing is programmed here. It may be on purpose.' },
      neverLit: {
        withoutProp: review.noProp.length,
        withoutTrack: review.noTrack.length,
      },
      lightsEndMs: Math.round(review.ending.lightsMs),
      showEndsMs: Math.round(review.ending.showMs),
      notChecked: [
        'Whether any receiver has this lighting. Use Props in Studio.',
        'Radio range, batteries, brightness outdoors and how the props really look.',
        'Whether the drill is safe to march.',
      ],
    };
  }
  if (tool !== 'studio_inspect') throw bad('Studio does not have that tool.');
  const q = query(args);
  if (q.topic === 'positions' && !positions)
    throw new AccessError('not_shared', 'The user has not shared positions.', canShare('Positions'));
  let items = list(show, q, sharing, snapshot.effects, snapshot.peaks ?? null);
  if (q.refs && q.topic !== 'positions') {
    const known = new Set(items.map((x) => x.ref));
    const missing = q.refs.filter((x) => !known.has(x));
    if (missing.length)
      throw new AccessError(
        'unknown_ref',
        missing.length + ' of those refs are not in ' + q.topic + (q.from || q.to ? ' in that range' : '') + '.',
        'Inspect ' + q.topic + ' without refs.',
      );
    const wanted = new Set(q.refs);
    items = items.filter((x) => wanted.has(x.ref));
  }
  const key = cursorKey(q, revision, sharing, items);
  let start = 0;
  if (q.cursor !== undefined) {
    const [n, k] = q.cursor.split('.');
    start = Number(n);
    if (k !== key || !Number.isInteger(start) || start <= 0 || start >= items.length)
      throw new AccessError(
        'bad_cursor',
        'That page belongs to another question.',
        'Start again without a cursor.',
      );
  }
  const page = items.slice(start, start + PAGE);
  // Custom effects can be large. A page always has at least one item and stays well inside one reply.
  let size = 0;
  const fits = page.findIndex((x, i) => (size += JSON.stringify(x).length) > PAGE_SIZE && i > 0);
  if (fits > 0) page.length = fits;
  const next = start + page.length;
  return {
    ...base,
    topic: q.topic,
    ...(names ? {} : { names: 'Not shared. ' + canShare('Names') }),
    total: items.length,
    first: page.length ? start + 1 : 0,
    last: next,
    items: page,
    ...(next < items.length ? { nextCursor: next + '.' + key } : {}),
  };
}
