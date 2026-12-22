import type { CompileResult } from './compile';
import { effectName } from './customEffect';
import { drillStateAt, moveDuration, positionAt, sortedSets } from './drill';
import { activeLayers } from './layers';
import { CUE_SLOTS, type Beat, type Clip, type DrillSet, type Id, type Phrase, type Show } from './model';
import { momentShowMs, offsetOf } from './music';
import { looksIn } from './parts';
import { bandOf, FIELD_WIPE_BANDS, isSweepDirection } from './spatial';
import { tempoMapOf } from './tempo';

/**
 * Goes through a show passage by passage: what every prop shows, what an overlay
 * hides, who a field effect reaches and which formations arrive. It describes the
 * exported show, so hidden and soloed tracks count like any other.
 */
export interface Passage extends Omit<Phrase, 'id'> {
  /** Null for a stretch that belongs to no phrase. */
  phrase: Id | null;
  key: string;
}
/** Phrases in order, with the stretches between them. Without phrases, rehearsal marks divide the show. */
export function passagesOf(show: Show): Passage[] {
  const phrases = [...(show.music?.phrases ?? [])].sort((a, b) => a.start - b.start || a.end - b.end);
  const out: Passage[] = [];
  const open = (label: string, start: Beat, end: Beat) => {
    if (end - start > 1e-6) out.push({ phrase: null, key: 'at' + start, label, start, end });
  };
  if (!phrases.length) {
    const marks = show.marks.filter((m) => m.beat < show.lengthBeats).sort((a, b) => a.beat - b.beat);
    open(marks.length ? 'Before ' + marks[0]!.label : 'Whole show', 0, marks[0]?.beat ?? show.lengthBeats);
    marks.forEach((m, i) => open(m.label, m.beat, marks[i + 1]?.beat ?? show.lengthBeats));
    return out;
  }
  let reached = 0;
  for (const { id, ...phrase } of phrases) {
    open('Not in a phrase', reached, Math.min(phrase.start, show.lengthBeats));
    out.push({ ...phrase, phrase: id, key: id });
    reached = Math.max(reached, phrase.end);
  }
  open('Not in a phrase', reached, show.lengthBeats);
  return out;
}

// ------------------------------------------------------------ who shows what

interface Time {
  startMs: number;
  endMs: number;
}
/** Props lit by exactly the same tracks always show the same clip. */
export interface Seat {
  key: string;
  name: string;
  performers: Id[];
  tracks: Id[];
}
export interface Stretch extends Time {
  clip: Clip | null;
}
export interface Hidden extends Time {
  clip: Clip;
  by: Clip;
  seat: Seat;
}

const blackKeys = (look: ReturnType<typeof looksIn>[number]) =>
  look.effect === 'solid' &&
  (look.keys
    ? look.keys.every((k) => !k.brightness || k.color === '#000000')
    : String(look.params.color).toLowerCase() === '#000000');
/** Somebody asked for darkness, which is different from nobody asking for light. */
export const isBlackout = (clip: Clip) => !activeLayers(clip).length && looksIn(clip).every(blackKeys);
/** The effects in a clip, in words. */
export function clipLooks(clip: Clip): string {
  if (isBlackout(clip)) return 'Blackout';
  const names = [
    ...new Set(
      looksIn(clip)
        .filter((l) => !blackKeys(l))
        .map(effectName),
    ),
  ];
  names.push(...activeLayers(clip).map((l) => l.name));
  if (!names.length) return 'Blackout';
  return names.length < 2 ? names[0]! : names.slice(0, -1).join(', ') + ' and ' + names.at(-1);
}

export function seatsOf(show: Show): Seat[] {
  const groups = show.groups.map((g) => ({ name: g.name, ids: new Set(g.performerIds) }));
  const seats = new Map<string, Seat>();
  for (const p of show.performers) {
    if (p.propId == null || !p.profileId) continue;
    const tracks = show.tracks.filter((t) =>
      show.groups.find((g) => g.id === t.groupId)?.performerIds.includes(p.id),
    );
    const key = tracks.map((t) => t.id).join('|');
    const seat = seats.get(key);
    if (seat) seat.performers.push(p.id);
    else seats.set(key, { key, name: '', performers: [p.id], tracks: tracks.map((t) => t.id) });
  }
  const all = [...seats.values()].reduce((n, s) => n + s.performers.length, 0);
  for (const seat of seats.values()) {
    const own = seat.performers;
    const exact = groups.find((g) => g.ids.size === own.length && own.every((id) => g.ids.has(id)));
    seat.name = own.length === all ? 'All props' : (exact?.name ?? describePeople(show, own));
  }
  return [...seats.values()];
}
/** A short list of people, by drill label. */
export function describePeople(show: Show, ids: readonly Id[], most = 6): string {
  const chosen = new Set(ids);
  const labels = show.performers.filter((p) => chosen.has(p.id)).map((p) => p.label);
  return labels.length > most
    ? labels.slice(0, most - 1).join(', ') + ' and ' + (labels.length - most + 1) + ' more'
    : labels.join(', ');
}

type Timeline = ReturnType<typeof timeline>;
function timeline(show: Show, seats: Seat[]) {
  const tm = tempoMapOf(show.tempo);
  const lengthMs = tm.beatToMs(show.lengthBeats);
  const timing = new Map(
    show.clips.map((c) => [
      c.id,
      { startMs: tm.beatToMs(c.start), endMs: Math.min(lengthMs, tm.beatToMs(c.start + c.length)) },
    ]),
  );
  return new Map(
    seats.map((seat) => {
      const lanes = seat.tracks.map((id) => show.clips.filter((c) => c.trackId === id));
      const clips = lanes.flat();
      const times = [
        ...new Set([0, lengthMs, ...clips.flatMap((c) => Object.values(timing.get(c.id)!) as number[])]),
      ]
        .filter((t) => t >= 0 && t <= lengthMs)
        .sort((a, b) => a - b);
      const stretches: Stretch[] = [];
      const hidden: Hidden[] = [];
      for (let i = 1; i < times.length; i++) {
        const [startMs, endMs] = [times[i - 1]!, times[i]!];
        if (endMs - startMs < 0.5) continue;
        const playing = (c: Clip) => timing.get(c.id)!.startMs <= startMs && timing.get(c.id)!.endMs >= endMs;
        // The same rule as the preview and the receivers: top track, then the later clip.
        const order = lanes.flatMap((lane) =>
          lane
            .filter(playing)
            .reverse()
            .sort((a, b) => b.start - a.start),
        );
        const clip = order[0] ?? null;
        const last = stretches.at(-1);
        if (last && last.clip === clip) last.endMs = endMs;
        else stretches.push({ startMs, endMs, clip });
        for (const lower of order.slice(1)) {
          const open = hidden.find((h) => h.clip === lower && h.by === clip && h.endMs === startMs);
          if (open) open.endMs = endMs;
          else hidden.push({ clip: lower, by: clip!, seat, startMs, endMs });
        }
      }
      return [seat, { stretches, hidden }] as const;
    }),
  );
}

// ------------------------------------------------------------ field effects

export interface Arrival {
  /** 0 is where the effect starts. */
  band: number;
  /** When a wipe reaches this part of the field. A prism has every color from its start. */
  ms: number;
  performers: Id[];
}
export interface FieldReach extends Time {
  clip: Clip;
  arrivals: Arrival[];
  /** Another clip covers these props when the effect reaches them. */
  hidden: { performer: Id; by: Clip }[];
  /** No drill set places them, so the effect uses their spot in the default line. */
  unplaced: Id[];
  /** Standing in another part of the field by the time a wipe passes. */
  moving: Id[];
  /** In the group, without a prop. */
  noProp: Id[];
}
export function fieldReach(show: Show, clip: Clip, lit?: Timeline): FieldReach | null {
  if (clip.effect !== 'fieldWipe' && clip.effect !== 'prism') return null;
  const tm = tempoMapOf(show.tempo);
  const end = Math.min(clip.start + clip.length, show.lengthBeats);
  const direction = isSweepDirection(clip.params.direction) ? clip.params.direction : 'lr';
  const track = show.tracks.find((t) => t.id === clip.trackId);
  const members = new Set(show.groups.find((g) => g.id === track?.groupId)?.performerIds);
  const people = show.performers.filter((p) => members.has(p.id));
  lit ??= timeline(show, seatsOf(show));
  const seats = [...lit.keys()];
  const sets = sortedSets(show.drill);
  const { setIndex } = drillStateAt(show.drill, clip.start);
  const reach: FieldReach = {
    clip,
    startMs: tm.beatToMs(clip.start),
    endMs: tm.beatToMs(end),
    arrivals: [],
    hidden: [],
    unplaced: people.filter((p) => !sets[setIndex]?.positions[p.id]).map((p) => p.id),
    moving: [],
    noProp: people.filter((p) => p.propId == null || !p.profileId).map((p) => p.id),
  };
  const bands = new Map<number, Id[]>();
  for (const p of people) {
    if (reach.noProp.includes(p.id)) continue;
    const band = bandOf(direction, positionAt(show, p.id, clip.start));
    bands.set(band, [...(bands.get(band) ?? []), p.id]);
    const wipe = clip.effect === 'fieldWipe';
    const beat = wipe ? clip.start + ((band + 0.5) / FIELD_WIPE_BANDS) * (end - clip.start) : clip.start;
    if (bandOf(direction, positionAt(show, p.id, wipe ? beat : end)) !== band) reach.moving.push(p.id);
    const seat = seats.find((s) => s.performers.includes(p.id))!;
    const ms = tm.beatToMs(beat);
    const shown = lit.get(seat)!.stretches.find((s) => s.startMs <= ms + 1e-6 && s.endMs > ms + 1e-6)?.clip;
    if (shown && shown !== clip) reach.hidden.push({ performer: p.id, by: shown });
  }
  reach.arrivals = [...bands]
    .sort((a, b) => a[0] - b[0])
    .map(([band, performers]) => ({
      band,
      performers,
      ms: tm.beatToMs(
        clip.effect === 'prism' ? clip.start : clip.start + ((band + 0.5) / FIELD_WIPE_BANDS) * (end - clip.start),
      ),
    }));
  return reach;
}

// ------------------------------------------------------------ formations

/** Closer than this at an arrival is worth a look. */
export const CLOSE_YARDS = 1;
export interface FormationCheck {
  set: DrillSet;
  ms: number;
  /** Null for the first set. */
  longest: { performer: Id; yards: number; counts: number; seconds: number } | null;
  missing: Id[];
  close: { performers: [Id, Id]; yards: number }[];
}
function checkFormation(show: Show, sets: DrillSet[], index: number): FormationCheck {
  const tm = tempoMapOf(show.tempo);
  const set = sets[index]!,
    previous = sets[index - 1];
  const placed = show.performers.flatMap((p) => {
    const at = set.positions[p.id];
    return at ? [{ id: p.id, ...at }] : [];
  });
  const close: FormationCheck['close'] = [];
  placed.forEach((a, i) => {
    for (const b of placed.slice(i + 1)) {
      const yards = Math.hypot(a.x - b.x, a.y - b.y);
      if (yards < CLOSE_YARDS) close.push({ performers: [a.id, b.id], yards });
    }
  });
  let longest: FormationCheck['longest'] = null;
  if (previous) {
    const counts = moveDuration(previous, set);
    const seconds = (tm.beatToMs(set.beat) - tm.beatToMs(set.beat - counts)) / 1000;
    for (const p of placed) {
      const from = previous.positions[p.id];
      const yards = from ? Math.hypot(p.x - from.x, p.y - from.y) : 0;
      if (yards > (longest?.yards ?? 0.05)) longest = { performer: p.id, yards, counts, seconds };
    }
  }
  return {
    set,
    ms: tm.beatToMs(set.beat),
    longest,
    close: close.sort((a, b) => a.yards - b.yards),
    missing: show.performers.filter((p) => !set.positions[p.id]).map((p) => p.id),
  };
}

// ------------------------------------------------------------ the whole review

export interface PassageReview extends Time {
  passage: Passage;
  shows: { seat: Seat; stretches: Stretch[] }[];
  /** Props with nothing on any of their tracks. A blackout is not one of these. */
  unlit: (Time & { seat: Seat })[];
  hidden: Hidden[];
  reaches: FieldReach[];
  formations: FormationCheck[];
  cues: { slot: string; label: string; ms: number }[];
  moments: { label: string; ms: number }[];
  /** Clips here that receivers cannot play as they are. */
  blocked: Clip[];
}
export interface ShowReview {
  passages: PassageReview[];
  counted: boolean;
  /** Performers nothing in the show can light. */
  noProp: Id[];
  noTrack: Id[];
  ending: {
    /** Null when Studio does not know how long the recording is. */
    musicMs: number | null;
    /** When the last light goes out for good. */
    lightsMs: number;
    showMs: number;
  };
}

const overlap = (a: Time, b: Time): Time | null => {
  const [startMs, endMs] = [Math.max(a.startMs, b.startMs), Math.min(a.endMs, b.endMs)];
  return endMs - startMs > 0.5 ? { startMs, endMs } : null;
};
const within = <T extends Time>(items: T[], span: Time): T[] =>
  items.flatMap((item) => {
    const part = overlap(item, span);
    return part ? [{ ...item, ...part }] : [];
  });

export function reviewShow(show: Show, result: CompileResult): ShowReview {
  const tm = tempoMapOf(show.tempo);
  const seats = seatsOf(show);
  const lit = timeline(show, seats);
  const sets = sortedSets(show.drill);
  const formations = sets.map((_, i) => checkFormation(show, sets, i));
  const reaches = show.clips.flatMap((c) => fieldReach(show, c, lit) ?? []);
  const blocked = new Set(
    result.diagnostics.filter((d) => d.severity === 'error').flatMap((d) => d.clipIds ?? []),
  );
  const showMs = tm.beatToMs(show.lengthBeats);
  const cues = CUE_SLOTS.flatMap((slot) => {
    const mark = show.marks.find((m) => m.id === show.cues[slot]);
    return mark ? [{ slot, label: mark.label, ms: tm.beatToMs(mark.beat) }] : [];
  });
  const moments = (show.music?.moments ?? [])
    .map((m) => ({ label: m.label, ms: momentShowMs(show, m) }))
    .sort((a, b) => a.ms - b.ms);
  const passages = passagesOf(show).map((passage): PassageReview => {
    const startMs = tm.beatToMs(passage.start);
    const span = { startMs, endMs: Math.max(startMs, Math.min(showMs, tm.beatToMs(passage.end))) };
    const here = (ms: number) => ms >= span.startMs - 1e-6 && ms < span.endMs - 1e-6;
    const shows = seats.map((seat) => ({ seat, stretches: within(lit.get(seat)!.stretches, span) }));
    return {
      passage,
      ...span,
      shows,
      unlit: shows.flatMap(({ seat, stretches }) =>
        stretches.filter((s) => !s.clip).map(({ startMs, endMs }) => ({ seat, startMs, endMs })),
      ),
      hidden: seats.flatMap((seat) => within(lit.get(seat)!.hidden, span)).sort((a, b) => a.startMs - b.startMs),
      reaches: reaches.filter((r) => here(r.startMs)),
      formations: formations.filter((f) => here(f.ms)),
      cues: cues.filter((c) => here(c.ms)),
      moments: moments.filter((m) => here(m.ms)),
      blocked: show.clips.filter(
        (c) =>
          blocked.has(c.id) &&
          overlap(span, { startMs: tm.beatToMs(c.start), endMs: tm.beatToMs(c.start + c.length) }),
      ),
    };
  });
  const lights = seats.flatMap((seat) =>
    lit
      .get(seat)!
      .stretches.filter((s) => s.clip && !isBlackout(s.clip))
      .map((s) => s.endMs),
  );
  const heard = show.music?.recording?.durationMs;
  const tracked = new Set(
    show.tracks.flatMap((t) => show.groups.find((g) => g.id === t.groupId)?.performerIds ?? []),
  );
  return {
    passages,
    counted: !!show.music?.phrases.length,
    noProp: show.performers.filter((p) => p.propId == null || !p.profileId).map((p) => p.id),
    noTrack: show.performers.filter((p) => p.propId != null && p.profileId && !tracked.has(p.id)).map((p) => p.id),
    ending: {
      musicMs: heard === undefined ? null : heard - offsetOf(show),
      lightsMs: Math.max(0, ...lights),
      showMs,
    },
  };
}

/** What somebody should look at before calling a passage finished. Kept apart from what is simply true of it. */
export function openPoints(r: PassageReview) {
  return {
    unlit: r.unlit.length > 0,
    hidden: r.hidden.length > 0,
    field: r.reaches.some((v) => v.hidden.length || v.unplaced.length || v.moving.length || v.noProp.length),
    formation: r.formations.some((f) => f.missing.length || f.close.length),
    blocked: r.blocked.length > 0,
    differs: !!r.passage.differs && !r.passage.agreed,
  };
}
