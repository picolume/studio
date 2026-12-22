import { customChanges, effectName, lightColor } from './customEffect';
import { clockMs, retimeLayers } from './layers';
import { lookOf, sameLook, type Look } from './looks';
import type { Clip, EffectClock, Id, PartChange, Show, StripSegment } from './model';
import { exactTime, momentShowMs, offsetOf } from './music';
import { MAX_CHANGES, clipSpan, partPhases, type Phase } from './parts';
import { buildFrameContext, litPerformers, propScene } from './render';
import { tempoMapOf, type TempoMap } from './tempo';

/** Edits to when one part changes, which never touch the other parts. All times are in the show. */

/** Every look keeps at least this long. It is also the shortest clock an effect can have. */
export const MIN_LOOK_MS = 50;
const MIN_CLIP_BEATS = 0.125;
const near = (a: number, b: number) => Math.abs(a - b) < 1;
const tidy = (n: number) => Math.round(n * 1e6) / 1e6;
const seconds = (ms: number) => +(ms / 1000).toFixed(3) + ' s';

export interface PartRef {
  clipId: Id;
  /** Part names are unique within a clip. */
  part: string;
}
export interface PhaseRef extends PartRef {
  /** As in Phase. 0 is the look the part starts the clip with. */
  index: number;
}
export interface Lane {
  part: string;
  blocks: (Phase & { ref: PhaseRef; leds: number })[];
}

function locate(show: Show, { clipId, part: name }: PartRef, tm: TempoMap) {
  const clip = show.clips.find((c) => c.id === clipId);
  const part = clip?.segments?.find((p) => p.name === name);
  if (!clip || !part) throw Error('That part is no longer in the show.');
  if (show.tracks.find((t) => t.id === clip.trackId)?.lock) throw Error('Unlock the track first.');
  return { clip, part, phases: partPhases(part, clip, clipSpan(clip, tm), tm) };
}
export const passageClips = (show: Show, trackId: Id, from: number, to: number) => {
  const tm = tempoMapOf(show.tempo);
  return show.clips
    .filter((c) => {
      const s = clipSpan(c, tm);
      return c.trackId === trackId && s.startMs < to && s.endMs > from;
    })
    .sort((a, b) => a.start - b.start);
};
/** One row for each part name, in the order the parts are wired. */
export function passageLanes(show: Show, trackId: Id, from: number, to: number): Lane[] {
  const tm = tempoMapOf(show.tempo);
  const lanes = new Map<string, Lane>();
  for (const clip of passageClips(show, trackId, from, to))
    for (const part of clip.segments ?? []) {
      let lane = lanes.get(part.name);
      if (!lane) lanes.set(part.name, (lane = { part: part.name, blocks: [] }));
      for (const phase of partPhases(part, clip, clipSpan(clip, tm), tm))
        lane.blocks.push({
          ...phase,
          leds: part.leds,
          ref: { clipId: clip.id, part: part.name, index: phase.index },
        });
    }
  return [...lanes.values()];
}
export function phaseOf(show: Show, ref: PhaseRef) {
  const tm = tempoMapOf(show.tempo);
  const clip = show.clips.find((c) => c.id === ref.clipId);
  const part = clip?.segments?.find((p) => p.name === ref.part);
  if (!clip || !part) return null;
  const phases = partPhases(part, clip, clipSpan(clip, tm), tm);
  const at = phases.findIndex((p) => p.index === ref.index);
  return at < 0 ? null : { clip, part, phases, at, phase: phases[at]! };
}
/** Parts of the clip doing the same thing at the same time, such as two sides of one leg. */
export function twins(show: Show, ref: PhaseRef): PhaseRef[] {
  const found = phaseOf(show, ref);
  if (!found) return [];
  const tm = tempoMapOf(show.tempo);
  const { clip, phase } = found;
  return clip.segments!.flatMap((part) => {
    if (part.name === ref.part) return [];
    const twin = partPhases(part, clip, clipSpan(clip, tm), tm).find(
      (p) =>
        near(p.startMs, phase.startMs) &&
        near(p.endMs, phase.endMs) &&
        effectName(p.look) === effectName(phase.look) &&
        lightColor(p.look) === lightColor(phase.look),
    );
    return twin ? [{ clipId: clip.id, part: part.name, index: twin.index }] : [];
  });
}

// ------------------------------------------------------------ looks that finish on time

/** What happens once, ending just as the look does. */
export function finishing({ custom }: Look, startMs: number, endMs: number, tm: TempoMap) {
  const start = tm.msToBeat(startMs);
  const once = (clock: EffectClock | null | undefined) =>
    !!clock && near(clockMs(clock, start, tm), endMs - startMs);
  return {
    motion: once(custom?.motion?.clock),
    color: custom?.color.along === 'time' && !custom.color.loop && once(custom.color.clock),
  };
}
function refit(look: Look, from: [number, number], to: [number, number], tm: TempoMap) {
  const { custom } = look;
  const done = finishing(look, ...from, tm);
  if (!custom || !(done.motion || done.color)) return;
  const clock = ({ unit }: EffectClock): EffectClock => ({
    unit,
    value: tidy(unit === 'counts' ? tm.msToBeat(to[1]) - tm.msToBeat(to[0]) : (to[1] - to[0]) / 1000),
  });
  look.custom = {
    ...custom,
    ...(done.motion && { motion: { ...custom.motion!, clock: clock(custom.motion!.clock) } }),
    ...(done.color && { color: { ...custom.color, clock: clock(custom.color.clock!) } }),
  };
}
/** The look inside a draft that a phase plays. */
const own = (part: StripSegment, index: number): Look => (index ? part.later![index - 1]! : part);

// ------------------------------------------------------------ editing a draft

const place = (at: EffectClock, clip: Clip, ms: number, tm: TempoMap): EffectClock => ({
  unit: at.unit,
  value: tidy(at.unit === 'counts' ? tm.msToBeat(ms) - clip.start : (ms - tm.beatToMs(clip.start)) / 1000),
});
/** Moves the start of a later look for each part. What finished at that moment still does, unless told otherwise. */
export function moveChange(draft: Show, refs: PhaseRef[], ms: number, finish = true) {
  const tm = tempoMapOf(draft.tempo);
  const offset = offsetOf(draft);
  for (const ref of refs) {
    const { clip, part, phases } = locate(draft, ref, tm);
    const i = phases.findIndex((p) => p.index === ref.index);
    if (i < 1) throw Error('That look starts with its clip.');
    const before = phases[i - 1]!,
      after = phases[i]!;
    const [low, high] = [before.startMs + MIN_LOOK_MS, after.endMs - MIN_LOOK_MS];
    if (!(ms >= low - 1e-6 && ms <= high + 1e-6))
      throw Error(
        part.name +
          ' can change here between ' +
          exactTime(low + offset) +
          ' and ' +
          exactTime(high + offset) +
          '.',
      );
    if (finish) {
      refit(own(part, before.index), [before.startMs, before.endMs], [before.startMs, ms], tm);
      refit(own(part, after.index), [after.startMs, after.endMs], [ms, after.endMs], tm);
    }
    const change = part.later![ref.index - 1]!;
    change.at = place(change.at, clip, ms, tm);
  }
}
/** Starts another look partway through the one that is playing. */
export function addChange(draft: Show, refs: PartRef[], ms: number, unit: EffectClock['unit'], look?: Look) {
  const tm = tempoMapOf(draft.tempo);
  for (const ref of refs) {
    const { clip, part, phases } = locate(draft, ref, tm);
    const now = phases.find((p) => ms >= p.startMs && ms < p.endMs);
    if (!now) throw Error('Move the playhead inside this passage.');
    if (ms - now.startMs < MIN_LOOK_MS - 1e-6 || now.endMs - ms < MIN_LOOK_MS - 1e-6)
      throw Error(part.name + ' already changes here. Leave at least ' + MIN_LOOK_MS / 1000 + ' s between looks.');
    if ((part.later?.length ?? 0) >= MAX_CHANGES)
      throw Error(part.name + ' already changes ' + MAX_CHANGES + ' times in this clip.');
    const next: PartChange = {
      at: place({ value: 0, unit }, clip, ms, tm),
      ...structuredClone(lookOf(look ?? { effect: 'solid', params: { color: lightColor(now.look, '#ffffff') } })),
    };
    (part.later ??= []).push(next);
  }
}
/** The look before it carries on. Without one, the next look starts with the clip. */
export function removeLook(draft: Show, refs: PhaseRef[]) {
  const tm = tempoMapOf(draft.tempo);
  for (const ref of refs) {
    const { part, phases } = locate(draft, ref, tm);
    if (phases.length < 2) throw Error('A part needs at least one look. Use Solid black to keep it dark.');
    const gone = ref.index || phases[1]!.index;
    if (!ref.index) setLook(part, part.later![gone - 1]!);
    part.later!.splice(gone - 1, 1);
    if (!part.later!.length) delete part.later;
  }
}
function setLook(target: Look, next: Look) {
  const look = lookOf(next);
  target.effect = look.effect;
  target.params = look.params;
  for (const key of ['keys', 'custom', 'saved'] as const)
    if (look[key]) Object.assign(target, { [key]: look[key] });
    else delete target[key];
}
export function changeLookOf(draft: Show, ref: PhaseRef, next: Look) {
  setLook(own(locate(draft, ref, tempoMapOf(draft.tempo)).part, ref.index), next);
}
/** Changes what a boundary keeps when the tempo changes, without moving it. */
export function keepChange(draft: Show, refs: PhaseRef[], unit: EffectClock['unit']) {
  const tm = tempoMapOf(draft.tempo);
  for (const ref of refs) {
    const { clip, part } = locate(draft, ref, tm);
    const change = part.later?.[ref.index - 1];
    if (change && change.at.unit !== unit)
      change.at = place(
        { value: 0, unit },
        clip,
        clipSpan(clip, tm).startMs + clockMs(change.at, clip.start, tm),
        tm,
      );
  }
}

/** The fixed moment at a time, if there is one. */
export const fixedAt = (show: Show, ms: number) =>
  show.music?.moments.find((m) => m.keeps === 'time' && near(momentShowMs(show, m), ms));

/** Moves the edge between two passages on one track, or an open end. Part changes keep their own times. */
export function moveEdge(draft: Show, trackId: Id, from: number, to: number, finish = true) {
  const tm = tempoMapOf(draft.tempo);
  const offset = offsetOf(draft);
  if (draft.tracks.find((t) => t.id === trackId)?.lock) throw Error('Unlock the track first.');
  const hit = fixedAt(draft, from);
  if (hit)
    throw Error(hit.label + ' is fixed at ' + exactTime(from + offset) + '. Move the hit in Soundtrack first.');
  const beat = tm.msToBeat(to);
  if (to < 0 || beat > draft.lengthBeats + 1e-9) throw Error('Choose a time inside the show.');
  const mine = draft.clips.filter((c) => c.trackId === trackId);
  const moving = mine.flatMap((c) => {
    const { startMs, endMs } = clipSpan(c, tm);
    return near(startMs, from) ? [{ c, left: true }] : near(endMs, from) ? [{ c, left: false }] : [];
  });
  for (const { c, left } of moving) {
    const old = clipSpan(c, tm);
    const end = c.start + c.length;
    if ((left ? end - beat : beat - c.start) < MIN_CLIP_BEATS)
      throw Error('A passage has to last at least ' + MIN_CLIP_BEATS + ' beats.');
    for (const part of c.segments ?? []) {
      const phases = partPhases(part, c, old, tm);
      const edge = left ? phases[0]! : phases.at(-1)!;
      if (phases.length > 1 && (left ? edge.endMs - to : to - edge.startMs) < MIN_LOOK_MS)
        throw Error(
          part.name +
            ' changes at ' +
            exactTime((left ? edge.endMs : edge.startMs) + offset) +
            '. Move that first.',
        );
      if (finish)
        refit(own(part, edge.index), [edge.startMs, edge.endMs], left ? [to, edge.endMs] : [edge.startMs, to], tm);
    }
    if (left) {
      const { layers, segments } = retimeLayers(c, c.start, beat, tm);
      if (layers) c.layers = layers;
      if (segments) c.segments = segments;
      c.start = beat;
      c.length = end - beat;
    } else c.length = beat - c.start;
  }
  const others = mine.filter((c) => !moving.some((m) => m.c === c));
  for (const { c } of moving)
    if (others.some((o) => o.start < c.start + c.length - 1e-6 && o.start + o.length > c.start + 1e-6))
      throw Error('That would run into another clip on this track.');
}

// ------------------------------------------------------------ what a draft changes

const list = (names: string[]) =>
  names.length < 2 ? (names[0] ?? '') : names.slice(0, -1).join(', ') + ' and ' + names.at(-1);

/** The consequences in words, including ones that are easy to miss. */
export function timingChanges(before: Show, after: Show): string[] {
  const tm = tempoMapOf(after.tempo),
    offset = offsetOf(after);
  const at = (ms: number) => exactTime(ms + offset);
  // Parts that change the same way share one line.
  const said = new Map<string, string[]>();
  const say = (text: string, part: string) => said.set(text, [...(said.get(text) ?? []), part]);
  const edges = new Map<string, string>();
  const old = new Map(before.clips.map((c) => [c.id, c]));
  for (const clip of after.clips) {
    const was = old.get(clip.id);
    if (!was || was === clip) continue;
    const a = clipSpan(was, tm),
      b = clipSpan(clip, tm);
    for (const [x, y] of [
      [a.startMs, b.startMs],
      [a.endMs, b.endMs],
    ] as const)
      if (!near(x, y)) edges.set(x + ':' + y, 'The passage edge at ' + at(x) + ' moves to ' + at(y) + '.');
    const fade = clip.blend ? b.startMs + clockMs(clip.blend.length, clip.start, tm) : null;
    for (const part of clip.segments ?? []) {
      const twin = was.segments?.find((p) => p.name === part.name);
      if (!twin || JSON.stringify(twin) === JSON.stringify(part)) continue;
      const x = partPhases(twin, was, a, tm),
        y = partPhases(part, clip, b, tm);
      if (x.length !== y.length) {
        say(
          ' now ' +
            (y.length === 1 ? 'keeps one look' : 'has ' + y.length + ' looks') +
            ' from ' +
            at(b.startMs) +
            ': ' +
            y.map((p) => effectName(p.look) + (p === y[0] ? '' : ' at ' + at(p.startMs))).join(', ') +
            '.',
          part.name,
        );
        continue;
      }
      y.forEach((next, i) => {
        const prev = x[i]!;
        const name = effectName(next.look);
        if (i < y.length - 1 && !near(prev.endMs, next.endMs)) {
          say(
            ' · ' +
              name +
              ' now ends at ' +
              at(next.endMs) +
              ' instead of ' +
              at(prev.endMs) +
              ', then ' +
              effectName(y[i + 1]!.look) +
              ' plays.',
            part.name,
          );
          for (const [ms, text] of [
            [prev.endMs, ' no longer changes on '],
            [next.endMs, ' now changes on '],
          ] as const) {
            const hit = fixedAt(after, ms);
            if (hit) say(text + hit.label + '.', part.name);
          }
          if (fade !== null && Math.min(prev.endMs, next.endMs) < fade) {
            const left = Math.max(0, fade - next.endMs);
            say(
              left
                ? ' · the blend into this passage lasts until ' +
                    at(fade) +
                    ', so its last ' +
                    seconds(left) +
                    ' now shows ' +
                    effectName(y[i + 1]!.look) +
                    ' instead of ' +
                    name +
                    '.'
                : ' · the whole blend into this passage now shows ' + name + '.',
              part.name,
            );
          }
        }
        if (sameLook(prev.look, next.look)) return;
        const facts =
          prev.look.custom && next.look.custom ? customChanges(prev.look.custom, next.look.custom) : [];
        say(
          ' · ' +
            (facts.length ? name + ': ' + facts.join(', ') : effectName(prev.look) + ' becomes ' + name) +
            '.',
          part.name,
        );
      });
    }
  }
  const plural = (text: string) =>
    text
      .replace(
        /^ now (keeps|has|changes) /,
        (_, verb: string) => ' now ' + ({ keeps: 'keep', has: 'have' }[verb] ?? 'change') + ' ',
      )
      .replace(/^ no longer changes /, ' no longer change ');
  return [
    ...edges.values(),
    ...[...said].map(([text, parts]) => list(parts) + (parts.length > 1 ? plural(text) : text)),
  ];
}

export interface LightCheck {
  /** Between checks. */
  stepMs: number;
  /** Parts whose lights differ, and when. */
  changed: { part: string; from: number; to: number }[];
  /** Parts that match at every check. */
  same: string[];
  from: number;
  to: number;
}
/** Draws both versions and compares every light, so what stayed the same is checked rather than assumed. */
export function compareLights(before: Show, after: Show, trackId: Id, most = 1500): LightCheck | null {
  const tm = tempoMapOf(after.tempo);
  const old = new Map(before.clips.map((c) => [c.id, c]));
  const touched = after.clips.filter((c) => old.get(c.id) !== c);
  const group = after.tracks.find((t) => t.id === trackId)?.groupId;
  const person = group && litPerformers(after, group)[0];
  if (!touched.length || !person) return null;
  const spans = touched.flatMap((c) => [
    clipSpan(c, tm),
    ...(old.has(c.id) ? [clipSpan(old.get(c.id)!, tm)] : []),
  ]);
  const from = Math.min(...spans.map((s) => s.startMs));
  let to = Math.max(...spans.map((s) => s.endMs));
  // A blend into the next passage still shows this one.
  for (const c of after.clips)
    if (c.blend && c.trackId === trackId) {
      const { startMs } = clipSpan(c, tm);
      if (startMs >= from && startMs <= to + 1) to = Math.max(to, startMs + clockMs(c.blend.length, c.start, tm));
    }
  const stepMs = Math.max(20, Math.ceil((to - from) / most / 10) * 10);
  const index = after.performers.indexOf(person);
  const parts = touched.find((c) => c.segments)?.segments ?? [];
  const names = parts.flatMap((p) => Array<string>(p.leds).fill(p.name));
  const found = new Map<string, { from: number; to: number }>();
  const [x, y] = [buildFrameContext(before, tm, from), buildFrameContext(after, tm, from)];
  for (let ms = from; ms < to; ms += stepMs) {
    x.tMs = y.tMs = ms;
    const a = propScene(x, index)!,
      b = propScene(y, index)!;
    for (let led = 0; led < a.count; led++) {
      const p = a.color(led),
        q = b.color(led);
      if (Math.abs(p[0] - q[0]) + Math.abs(p[1] - q[1]) + Math.abs(p[2] - q[2]) < 0.01) continue;
      const name = names[led] ?? 'Other lights';
      const seen = found.get(name);
      if (seen) seen.to = ms + stepMs;
      else found.set(name, { from: ms, to: ms + stepMs });
    }
  }
  return {
    stepMs,
    changed: [...found].map(([part, span]) => ({ part, from: span.from, to: Math.min(to, span.to) })),
    same: [...new Set(names)].filter((n) => !found.has(n)),
    from,
    to,
  };
}

/** Reads 4:37.9, 277.9 or 1:04:37.9 as milliseconds. Null when it is not a time. */
export function parseTime(text: string): number | null {
  if (!/^\s*(\d+:){0,2}\d+(\.\d*)?\s*$/.test(text)) return null;
  const parts = text.trim().split(':').map(Number);
  if (parts.slice(1).some((n) => n >= 60)) return null;
  return Math.round(parts.reduce((sum, n) => sum * 60 + n, 0) * 1000);
}
