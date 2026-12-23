import type { Clip, Hex, Id, LightRange, Show, LightKey } from './model';
import { KEY_BYTES, MAX_KEYS } from './animation';
import { CUE_SLOTS, MAX_PROP_ID } from './model';
import { CUSTOM } from './customEffect';
import { EFFECTS } from './effects';
import {
  LAYERED_FIRMWARE,
  LAYERED_FORMAT,
  LAYERED_MAX_EVENTS,
  encodeLayered,
  layeredLimit,
  toBase64,
  type LayeredClip,
} from './layered';
import { activeLayers } from './layers';
import { positionAt } from './drill';
import { looksIn, stripGroups } from './parts';
import { isSweepDirection, bandOf, bandColor, FIELD_WIPE_BANDS } from './spatial';
import { tempoMapOf, type TempoMap } from './tempo';
import { unresolvedPlan } from './plans';

/**
 * Compiles a Show into the flat event list that internal/showbin writes.
 *
 * Firmware plays the first event (in file order) that is active and targets a
 * prop. So the compiler emits events by priority:
 *   1. tracks from top (index 0) to bottom;
 *   2. within a track, later-starting clips first, so a later clip wins where
 *      clips on one track overlap. Ties go to the most recently added clip.
 * No OFF events are emitted for gaps; an uncovered prop is already off, which
 * lets lower tracks show through.
 *
 * Mute and solo are editing aids and do not affect the export.
 *
 * A show with a custom effect, a layer, a blend or anything else that an event
 * cannot say is written as format 7 instead. See layered.ts.
 */

/** Mirrors ReceiverMaxEvents in internal/showbin and MAX_EVENTS in firmware. */
export const RECEIVER_MAX_EVENTS = 512;
/** Number of position bands a Field Wipe is split into. Two events per band. */
export { FIELD_WIPE_BANDS } from './spatial';
export const HEADER_BYTES = 16 + 224 * 8;
export const EVENT_BYTES = 52;
export const keyCount = (events: WireEvent[]) => events.reduce((n, e) => n + (e.keys?.length ?? 0), 0);
export const RECEIVER_FORMAT = 5;
export const CUE_BYTES = 32;

export interface WireEvent {
  keys?: LightKey[];
  /** Stands for everything a format 7 clip draws. Its event only says when and where. */
  look?: string;
  range?: { offset: number; count: number };
  startMs: number;
  durationMs: number;
  effect: string;
  color: Hex;
  color2: Hex;
  speed: number;
  width: number;
  reverse: boolean;
  props: number[];
}

export interface WireProfile {
  props: number[];
  ledCount: number;
  ledType: number;
  colorOrder: number;
  brightnessCap: number;
}

/** JSON shape of showbin.Show. */
export interface WireShow {
  profiles: WireProfile[];
  events: WireEvent[];
  cues: [number | null, number | null, number | null, number | null];
  /** Format 7 without its header, props and cues, as base64. Its events are only an outline. */
  layered?: string;
}

export type Severity = 'error' | 'warning' | 'info';

export interface Diagnostic {
  severity: Severity;
  code: string;
  message: string;
  clipIds?: Id[];
  performerIds?: Id[];
}

export const formatOf = (wire: WireShow) => (wire.layered ? LAYERED_FORMAT : RECEIVER_FORMAT);
export const maxEventsOf = (wire: WireShow) => (wire.layered ? LAYERED_MAX_EVENTS : RECEIVER_MAX_EVENTS);

export interface CompileResult {
  wire: WireShow;
  keyCount: number;
  eventCount: number;
  byteSize: number;
  eventsPerClip: Record<Id, number>;
  diagnostics: Diagnostic[];
}

/** A valid, editable show may still have no playable events. Never change compiler diagnostics. */
export function exportReadiness(result: CompileResult) {
  const issues = result.diagnostics.slice();
  if (!result.eventCount) {
    issues.unshift({
      code: 'no-events',
      severity: 'error',
      message: 'No playable events. Add a clip to a track with assigned props.',
    });
  }
  return {
    canExport: !issues.some((d) => d.severity === 'error'),
    issues,
    events: result.eventCount,
    maxEvents: maxEventsOf(result.wire),
    bytes: result.byteSize,
    keys: result.keyCount,
    maxKeys: MAX_KEYS,
    format: formatOf(result.wire),
  };
}

const str = (v: unknown, d: string) => (typeof v === 'string' ? v : d);
const num = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) ? v : d);

export function scaleHex(hex: Hex, k: number): Hex {
  const n = parseInt(hex.slice(1), 16);
  const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((x) => Math.round(Math.max(0, Math.min(255, x * k))));
  return '#' + c.map((x) => x.toString(16).padStart(2, '0')).join('');
}

function span(tm: TempoMap, startBeat: number, endBeat: number): { startMs: number; durationMs: number } | null {
  const startMs = Math.round(tm.beatToMs(startBeat));
  const endMs = Math.round(tm.beatToMs(endBeat));
  return endMs > startMs ? { startMs, durationMs: endMs - startMs } : null;
}

function baseEvent(clip: Clip, props: number[]): Omit<WireEvent, 'startMs' | 'durationMs'> {
  return {
    ...(clip.keys ? { keys: clip.keys } : {}),
    effect: clip.effect,
    color: str(clip.params.color, '#ffffff'),
    color2: str(clip.params.color2, '#000000'),
    speed: num(clip.params.speed, 1),
    width: num(clip.params.width, 0),
    reverse: clip.params.reverse === true,
    props,
  };
}

/** Whether receivers would light any of these. A gap between clips is already off. */
function lightsAny(clip: Clip, dark: LightRange[]) {
  let from = 1;
  for (const part of clip.segments ?? [{ ...clip, leds: Infinity }]) {
    const to = from + part.leds - 1;
    const looks = 'later' in part && part.later ? [part, ...part.later] : [part];
    const black = looks.every(
      ({ effect, keys, params }) =>
        effect === 'solid' &&
        (keys ? keys.every((k) => !k.brightness || k.color === '#000000') : params.color === '#000000'),
    );
    if (!black && dark.some((r) => Math.max(r.from, r.to) >= from && Math.min(r.from, r.to) <= to)) return true;
    from = to + 1;
  }
  return false;
}

export function compileShow(show: Show): CompileResult {
  const tm = tempoMapOf(show.tempo);
  const diagnostics: Diagnostic[] = [];
  const eventsPerClip: Record<Id, number> = {};
  let events: WireEvent[] = [];
  /** Everything that lights a prop, in priority order, and why events are not enough for it. */
  const played: LayeredClip[] = [];
  const beyond = new Map<string, Set<Id>>();
  const need = (what: string, clip: Clip) => beyond.set(what, (beyond.get(what) ?? new Set()).add(clip.id));
  const performers = new Map(show.performers.map((p) => [p.id, p]));
  const profileIds = new Set(show.profiles.map((p) => p.id));

  // --- performer and prop checks
  const byProp = new Map<number, Id[]>();
  for (const p of show.performers) {
    if (p.propId == null) continue;
    byProp.set(p.propId, [...(byProp.get(p.propId) ?? []), p.id]);
  }
  if ([...byProp.keys()].some((id) => id > 20))
    diagnostics.push({
      severity: 'warning',
      code: 'firmware-id',
      message:
        'The standard receiver firmware selects IDs 1–20. This show uses higher IDs. Verify your firmware before uploading.',
      performerIds: show.performers.filter((p) => (p.propId ?? 0) > 20).map((p) => p.id),
    });
  for (const [prop, ids] of byProp) {
    if (ids.length > 1)
      diagnostics.push({
        severity: 'error',
        code: 'duplicate-prop',
        message: `Prop #${prop} is assigned to ${ids.map((id) => performers.get(id)?.label ?? id).join(' and ')}.`,
        performerIds: ids,
      });
  }
  const noProfile = show.performers.filter(
    (p) => p.propId != null && (p.profileId == null || !profileIds.has(p.profileId)),
  );
  if (noProfile.length) {
    diagnostics.push({
      severity: 'error',
      code: 'no-profile',
      message: `${noProfile.length} prop${noProfile.length > 1 ? 's have' : ' has'} no hardware profile (${noProfile.map((p) => p.label).join(', ')}). Receivers will assume 164 LEDs.`,
      performerIds: noProfile.map((p) => p.id),
    });
  }

  // --- events, by priority
  const propsOfGroup = (groupId: Id) => {
    const g = show.groups.find((x) => x.id === groupId);
    if (!g) return [] as { id: Id; prop: number }[];
    return g.performerIds.flatMap((id) => {
      const p = performers.get(id);
      return p && p.propId != null ? [{ id, prop: p.propId }] : [];
    });
  };

  for (const [lane, track] of show.tracks.entries()) {
    const targets = propsOfGroup(track.groupId);
    const clips = show.clips
      .filter((c) => c.trackId === track.id)
      .reverse()
      .sort((a, b) => b.start - a.start);
    for (const clip of clips) {
      const before = events.length;
      const def = Object.hasOwn(EFFECTS, clip.effect) ? EFFECTS[clip.effect] : undefined;
      const end = Math.min(clip.start + clip.length, show.lengthBeats);
      if (!def && !clip.segments) {
        diagnostics.push({
          severity: 'error',
          code: 'unknown-effect',
          message: `Clip uses an unknown effect "${clip.effect}" and was skipped.`,
          clipIds: [clip.id],
        });
        continue;
      }
      if (targets.length === 0) {
        diagnostics.push({
          severity: 'warning',
          code: 'no-props',
          message: `${def?.name ?? 'Segments'} on ${track.name} lights nobody: the track's group has no props.`,
          clipIds: [clip.id],
        });
        continue;
      }
      if (clip.start + clip.length > show.lengthBeats + 1e-9) {
        diagnostics.push({
          severity: 'warning',
          code: 'past-end',
          message: `${def?.name ?? 'Segments'} on ${track.name} runs past the end of the show and was cut off.`,
          clipIds: [clip.id],
        });
      }
      const props = targets.map((t) => t.prop).sort((a, b) => a - b);

      if (clip.segments) {
        const leds = clip.segments.reduce((n, p) => n + p.leds, 0);
        const mismatches = targets.filter(({ id }) => {
          const profile = performers.get(id)?.profileId;
          return show.profiles.find((p) => p.id === profile)?.ledCount !== leds;
        });
        if (mismatches.length) {
          diagnostics.push({
            severity: 'error',
            code: 'segment-size',
            clipIds: [clip.id],
            performerIds: mismatches.map((t) => t.id),
            message: `Segments on ${track.name} require ${leds} LEDs on every targeted prop. Check the track or hardware profiles.`,
          });
          continue;
        }
      }
      const dir = isSweepDirection(clip.params.direction) ? clip.params.direction : 'lr';
      const sweeps = clip.effect === 'fieldWipe' || clip.effect === 'prism';
      played.push({
        clip,
        lane,
        targets: targets.map((t) => ({
          prop: t.prop,
          profile: show.profiles.find((p) => p.id === performers.get(t.id)?.profileId),
          ...(sweeps && { band: bandOf(dir, positionAt(show, t.id, clip.start)) }),
        })),
      });
      const custom = looksIn(clip).some((p) => p.effect === CUSTOM);
      const layers = activeLayers(clip).length > 0;
      if (custom) need('custom effects', clip);
      if (layers) need('layers', clip);
      if (clip.blend) need('blends', clip);
      if (custom || layers || clip.blend) continue;
      for (const id of new Set(targets.map((t) => performers.get(t.id)?.profileId))) {
        const dark = show.profiles.find((p) => p.id === id)?.dark;
        if (id && dark?.length && lightsAny(clip, dark)) need('lights that stay dark', clip);
      }
      if (clip.segments) {
        const whole = { startMs: tm.beatToMs(clip.start), endMs: tm.beatToMs(end) };
        const { groups, clash } = stripGroups(clip, whole, tm);
        if (clash) need('parts that change at different times', clip);
        for (const { startMs, endMs, looks } of groups) {
          let offset = 0;
          clip.segments.forEach(({ leds }, i) => {
            events.push({
              startMs,
              durationMs: endMs - startMs,
              ...baseEvent({ ...clip, keys: undefined, ...looks[i]! }, props),
              range: { offset, count: leds },
            });
            offset += leds;
          });
        }
      } else if (def?.kind === 'native') {
        const s = span(tm, clip.start, end);
        if (s) events.push({ ...s, ...baseEvent(clip, props) });
      } else if (clip.effect === 'beatPulse') {
        const color = str(clip.params.color, '#ffffff');
        for (let b = clip.start; b < end - 1e-9 && events.length <= RECEIVER_MAX_EVENTS; b += 1) {
          const s = span(tm, b, Math.min(b + 0.27, end));
          if (!s) continue;
          const downbeat = Math.abs(tm.position(b).count - 1) < 1e-6;
          events.push({
            ...s,
            ...baseEvent(clip, props),
            effect: 'solid',
            color: downbeat ? color : scaleHex(color, 0.55),
          });
          // Explicit black between pulses prevents lower-priority tracks from bleeding through.
          const dark = span(tm, b + 0.27, Math.min(b + 1, end));
          if (dark) events.push({ ...dark, ...baseEvent(clip, props), effect: 'solid', color: '#000000' });
        }
      } else if (clip.effect === 'fieldWipe' || clip.effect === 'prism') {
        const bands = new Map<number, number[]>();
        for (const t of targets) {
          const k = bandOf(dir, positionAt(show, t.id, clip.start));
          bands.set(k, [...(bands.get(k) ?? []), t.prop]);
        }
        for (const [k, bandProps] of [...bands].sort((a, b) => a[0] - b[0])) {
          const cross = clip.start + ((k + 0.5) / FIELD_WIPE_BANDS) * (end - clip.start);
          const sortedProps = bandProps.sort((a, b) => a - b);
          if (clip.effect === 'prism') {
            const interval = span(tm, clip.start, end);
            const base = baseEvent(clip, sortedProps);
            if (interval)
              events.push({ ...interval, ...base, effect: 'solid', color: bandColor(base.color, base.color2, k) });
            continue;
          }
          const behind = span(tm, clip.start, cross);
          const front = span(tm, cross, end);
          if (behind)
            events.push({
              ...behind,
              ...baseEvent(clip, sortedProps),
              effect: 'solid',
              color: str(clip.params.color2, '#000000'),
            });
          if (front)
            events.push({
              ...front,
              ...baseEvent(clip, sortedProps),
              effect: 'solid',
              color: str(clip.params.color, '#ffffff'),
            });
        }
      }
      eventsPerClip[clip.id] = events.length - before;
    }
  }

  // --- same-track overlaps
  for (const track of show.tracks) {
    const clips = show.clips.filter((c) => c.trackId === track.id).sort((a, b) => a.start - b.start);
    for (let i = 0; i < clips.length; i++) {
      for (let j = i + 1; j < clips.length; j++) {
        const a = clips[i]!;
        const b = clips[j]!;
        if (b.start >= a.start + a.length - 1e-9) break;
        diagnostics.push({
          severity: 'warning',
          code: 'overlap',
          message: `${EFFECTS[a.effect]?.name ?? a.effect} and ${EFFECTS[b.effect]?.name ?? b.effect} overlap on ${track.name}. The later clip wins.`,
          clipIds: [a.id, b.id],
        });
      }
    }
  }

  // --- cues
  const cues = CUE_SLOTS.map((slot) => {
    const markId = show.cues[slot];
    const mark = markId ? show.marks.find((m) => m.id === markId) : undefined;
    return mark ? Math.round(tm.beatToMs(mark.beat)) : null;
  }) as WireShow['cues'];
  const unassigned = CUE_SLOTS.filter((_, i) => cues[i] == null);
  if (unassigned.length && unassigned.length < 4) {
    diagnostics.push({
      severity: 'info',
      code: 'cue-unassigned',
      message: `Remote cue ${unassigned.join(', ')} ${unassigned.length > 1 ? 'are' : 'is'} not assigned to a rehearsal mark.`,
    });
  }

  if (show.tracks.some((t) => t.mute || t.solo)) {
    diagnostics.push({
      severity: 'info',
      code: 'mute-exported',
      message: 'Muted and soloed tracks only affect the preview. Every track is exported.',
    });
  }
  if (show.marks.some((m) => m.beat >= show.lengthBeats))
    diagnostics.push({
      severity: 'warning',
      code: 'mark-past-end',
      message: 'A rehearsal marker is at or beyond the end of the show.',
    });
  if (show.performers.some((p) => p.propId == null))
    diagnostics.push({
      severity: 'warning',
      code: 'unpatched',
      message: 'Some performers have no prop ID and will not receive lighting.',
      performerIds: show.performers.filter((p) => p.propId == null).map((p) => p.id),
    });
  if (show.plans.length)
    diagnostics.push({
      severity: 'info',
      code: 'prop-plan',
      message:
        'Prop plans are not in show.bin. ' +
        show.plans
          .map((p) => {
            const missing = unresolvedPlan(p);
            return (
              p.name + (missing.length ? ' still needs: ' + missing.join(', ') : ' is ready for a profile') + '.'
            );
          })
          .join(' '),
    });
  // --- profiles
  const spareIds = show.legacyDefaultProfileId
    ? Array.from({ length: MAX_PROP_ID }, (_, i) => i + 1).filter((id) => !byProp.has(id))
    : [];
  const profiles: WireProfile[] = show.profiles
    .map((pr) => ({
      props: show.performers
        .filter((p) => p.profileId === pr.id && p.propId != null)
        .map((p) => p.propId!)
        .concat(pr.id === show.legacyDefaultProfileId ? spareIds : [])
        .sort((a, b) => a - b),
      ledCount: pr.ledCount,
      ledType: pr.ledType,
      colorOrder: pr.colorOrder,
      brightnessCap: pr.brightnessCap,
    }))
    .filter((p) => p.props.length > 0);

  const cueBytes = cues.some((c) => c != null) ? CUE_BYTES : 0;
  let keys = keyCount(events);
  let eventCount = events.length;
  let byteSize = HEADER_BYTES + events.length * EVENT_BYTES + keys * KEY_BYTES + cueBytes;
  let layered: string | undefined;
  if (beyond.size) {
    const props = new Map<Id, number[]>();
    for (const p of show.performers)
      if (p.propId != null && p.profileId) props.set(p.profileId, [...(props.get(p.profileId) ?? []), p.propId]);
    const file = encodeLayered(played, show.profiles, props, tm, show.lengthBeats);
    layered = toBase64(file.body);
    keys = file.keys;
    eventCount = file.events;
    byteSize = HEADER_BYTES + file.body.length + cueBytes;
    for (const id of Object.keys(eventsPerClip)) delete eventsPerClip[id];
    Object.assign(eventsPerClip, file.perClip);
    events = file.outline.map((e) => ({
      ...e,
      effect: 'solid',
      color: '#ffffff',
      color2: '#000000',
      speed: 1,
      width: 0,
      reverse: false,
    }));
    const what = [...beyond.keys()];
    diagnostics.push({
      severity: 'info',
      code: 'new-receivers',
      clipIds: [...new Set([...beyond.values()].flatMap((ids) => [...ids]))],
      message: `This show uses ${what.length > 1 ? what.slice(0, -1).join(', ') + ' and ' + what.at(-1) : what[0]}. Receivers need firmware ${LAYERED_FIRMWARE} or later. Receivers → Firmware installs it.`,
    });
    const limit = layeredLimit(file);
    if (limit) diagnostics.push({ severity: 'error', ...limit });
  } else {
    if (events.length > RECEIVER_MAX_EVENTS)
      diagnostics.push({
        severity: 'error',
        code: 'event-limit',
        message: `The show needs at least ${events.length} events. Receivers play at most ${RECEIVER_MAX_EVENTS}.`,
      });
    if (keys > MAX_KEYS)
      diagnostics.push({
        severity: 'error',
        code: 'key-limit',
        message: `Show uses ${keys} keyframes. Receivers support up to ${MAX_KEYS}.`,
      });
  }
  const order: Record<Severity, number> = { error: 0, warning: 1, info: 2 };
  diagnostics.sort((a, b) => order[a.severity] - order[b.severity]);

  return {
    wire: { profiles, events, cues, ...(layered && { layered }) },
    eventCount,
    keyCount: keys,
    byteSize,
    eventsPerClip,
    diagnostics,
  };
}
