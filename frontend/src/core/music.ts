import { clockMs } from './layers';
import type { Clip, Id, Moment, MusicMap, PartChange, Phrase, Recording, Show } from './model';
import { TempoMap, tempoMapOf } from './tempo';

/**
 * Where things fall in the recording. A fixed moment is stored in recording time
 * and a counted one in beats, so each keeps what it was meant to keep when the
 * tempo or the first beat changes.
 */

export const MAX_MOMENTS = 500;
export const MAX_PHRASES = 200;
export const MAX_REJECTED = 500;
/** Edges closer than this to a hit are on it. Compiled events are whole milliseconds. */
const ON_HIT_MS = 1;
/** The shortest clip the timeline lets somebody make. */
const MIN_LENGTH = 0.125;

export const momentKinds = { hit: 'Hit', start: 'Start', release: 'Release', end: 'End' } as const;
export const phraseRoles = ['Intro', 'Build', 'Drive', 'Hold', 'Quiet', 'Silence', 'Return', 'Ending'] as const;

export function exactTime(ms: number): string {
  const whole = Math.round(Math.abs(ms));
  return (
    (ms < 0 && whole ? '−' : '') +
    Math.floor(whole / 60000) +
    ':' +
    ((whole % 60000) / 1000).toFixed(3).padStart(6, '0')
  );
}
const seconds = (ms: number) => +(Math.abs(ms) / 1000).toFixed(3) + ' s';

/** Recording time at show time 0. Kept with the map while no music is attached. */
export const offsetOf = (show: Pick<Show, 'audio' | 'music'>) => show.audio?.offsetMs ?? show.music?.offsetMs ?? 0;
interface Clock {
  tm: TempoMap;
  offset: number;
}
export const clockOf = (show: Pick<Show, 'tempo' | 'audio' | 'music'>): Clock => ({
  // Not the memoized map: a draft's tempo array can change after this is read.
  tm: new TempoMap(show.tempo),
  offset: offsetOf(show),
});
const momentMs = (m: Moment, clock: Clock) => (m.keeps === 'time' ? m.at - clock.offset : clock.tm.beatToMs(m.at));

/** Show time, which is before zero for a sound ahead of beat one. */
export const momentShowMs = (show: Show, m: Moment) =>
  momentMs(m, { tm: tempoMapOf(show.tempo), offset: offsetOf(show) });
export const momentRecordingMs = (show: Show, m: Moment) => momentShowMs(show, m) + offsetOf(show);
export const momentBeat = (show: Show, m: Moment) =>
  m.keeps === 'count' ? m.at : tempoMapOf(show.tempo).msToBeat(momentShowMs(show, m));

/** Beats somebody can land on exactly, besides the grid. */
export const hitBeats = (show: Show) =>
  (show.music?.moments ?? [])
    .filter((m) => momentShowMs(show, m) >= 0)
    .map((m) => momentBeat(show, m))
    .filter((b) => b <= show.lengthBeats);

// ------------------------------------------------------------ editing

export const mapIsEmpty = (map: MusicMap | undefined) =>
  !map || !(map.moments.length || map.phrases.length || map.rejected.length || map.recording);

/** The map to edit. Its first entry records which performance it was made from. */
export function mapFor(draft: Show, recording: Recording | null): MusicMap {
  draft.music ??= { moments: [], phrases: [], rejected: [] };
  if (!draft.music.recording && recording) draft.music.recording = { ...recording };
  return draft.music;
}
export function addMoment(draft: Show, recording: Recording | null, moment: Moment) {
  const map = mapFor(draft, recording);
  if (map.moments.length >= MAX_MOMENTS) throw Error('This show already has ' + MAX_MOMENTS + ' moments.');
  map.moments.push({ ...moment, ...(recording && { recording: recording.id }) });
}
export function addPhrase(draft: Show, recording: Recording | null, phrase: Phrase) {
  const map = mapFor(draft, recording);
  if (map.phrases.length >= MAX_PHRASES) throw Error('This show already has ' + MAX_PHRASES + ' phrases.');
  map.phrases.push(phrase);
  map.phrases.sort((a, b) => a.start - b.start);
}
/** Changes what a moment keeps without moving it. */
export function keepMoment(draft: Show, id: Id, keeps: Moment['keeps']) {
  const m = draft.music?.moments.find((m) => m.id === id);
  if (!m || m.keeps === keeps) return;
  m.at = keeps === 'time' ? momentRecordingMs(draft, m) : momentBeat(draft, m);
  m.keeps = keeps;
}

// ------------------------------------------------------------ which recording

/** Set when the loaded music is not the recording this map was made from. */
export function recordingChange(map: MusicMap | undefined, loaded: Recording | null) {
  if (!loaded || mapIsEmpty(map) || map!.recording?.id === loaded.id) return null;
  return {
    from: map!.recording ?? null,
    longerMs: map!.recording ? loaded.durationMs - map!.recording.durationMs : 0,
  };
}
/** A copy of the same performance keeps every answer. A different one asks for each again. */
export function useRecording(draft: Show, loaded: Recording, samePerformance: boolean) {
  const map = draft.music;
  if (!map) return;
  if (samePerformance) for (const item of [...map.moments, ...map.rejected]) item.recording = loaded.id;
  map.recording = { ...loaded };
}
export const needsCheck = (map: MusicMap, m: Moment) => m.recording !== map.recording?.id;

// ------------------------------------------------------------ changing the tempo or first beat

/** The tempo that puts a beat at a show time, by changing only the section that leads up to it. */
export function tempoToReach(show: Show, beat: number, ms: number): { index: number; bpm: number } {
  let index = -1;
  show.tempo.forEach((s, i) => {
    if (s.startBeat < beat - 1e-9 && (index < 0 || s.startBeat > show.tempo[index]!.startBeat)) index = i;
  });
  if (index < 0) throw Error('Choose a count after beat one. Use Beat one to move the start.');
  const { startBeat } = show.tempo[index]!;
  const took = ms - tempoMapOf(show.tempo).beatToMs(startBeat);
  const bpm = ((beat - startBeat) * 60000) / took;
  if (!(took > 0 && bpm >= 20 && bpm <= 400))
    throw Error('That count cannot land here at 20 to 400 BPM. Check the measure and count.');
  return { index, bpm };
}

type Pinned = { change: PartChange; part: string; label: string; to: number };
/** Part changes inside a clip that sit on a fixed hit. */
function partsOnHits(c: Clip, tm: TempoMap, on: (beat: number) => { label: string; to: number } | undefined) {
  return (c.segments ?? []).flatMap((p) =>
    (p.later ?? []).flatMap((change): Pinned[] => {
      const ms = tm.beatToMs(c.start) + clockMs(change.at, c.start, tm);
      const hit = ms < tm.beatToMs(c.start + c.length) && on(tm.msToBeat(ms));
      return hit ? [{ change, part: p.name, label: hit.label, to: hit.to }] : [];
    }),
  );
}
function movePinned(c: Clip, pinned: Pinned[], tm: TempoMap, problems: string[]) {
  for (const { change, part, label, to } of pinned) {
    const start = tm.beatToMs(c.start);
    if (to < start + 1 || to >= tm.beatToMs(c.start + c.length))
      problems.push(part + ' changed on ' + label + ', which is now outside its clip.');
    else
      change.at = {
        unit: change.at.unit,
        value: change.at.unit === 'counts' ? tm.msToBeat(to) - c.start : (to - start) / 1000,
      };
  }
}

/**
 * Moves what was on a fixed hit so it is still on it. Call after the tempo or first
 * beat has changed, with the clock from before. Returns what could not move, in words.
 */
export function holdHits(draft: Show, before: Clock): string[] {
  const after = clockOf(draft);
  const problems: string[] = [];
  const hits = (draft.music?.moments ?? [])
    .filter((m) => m.keeps === 'time')
    .map((m) => ({ label: m.label, from: momentMs(m, before), to: momentMs(m, after) }))
    .filter((h) => h.from >= 0)
    .map((h) => ({ ...h, beat: after.tm.msToBeat(h.to) }));
  const on = (beat: number) => {
    const ms = before.tm.beatToMs(beat);
    return hits.find((h) => Math.abs(h.from - ms) < ON_HIT_MS);
  };
  const fits = (h: (typeof hits)[number]) => h.to >= 0 && h.beat <= draft.lengthBeats;
  const moved = new Map<Id, [number, number]>();
  for (const c of draft.clips) {
    const pinned = partsOnHits(c, before.tm, on);
    const s = on(c.start),
      e = on(c.start + c.length),
      hit = s ?? e;
    if (!hit && !pinned.length) continue;
    const track = draft.tracks.find((t) => t.id === c.trackId);
    const start = s ? s.beat : c.start,
      end = e ? e.beat : c.start + c.length;
    const what = 'A clip on ' + (track?.name ?? 'a track');
    if (Math.abs(start - c.start) < 1e-9 && Math.abs(end - c.start - c.length) < 1e-9) {
      if (!track?.lock) movePinned(c, pinned, after.tm, problems);
      else if (pinned.length)
        problems.push('Part changes on ' + track.name + ' cannot stay on a hit because the track is locked.');
      continue;
    }
    if ([s, e].some((h) => h && !fits(h)))
      problems.push(what + ' was on ' + hit!.label + ', which is outside the show.');
    else if (track?.lock) problems.push(what + ' cannot stay on ' + hit!.label + ' because the track is locked.');
    else if (end - start < MIN_LENGTH)
      problems.push(what + ' would have no length if it stayed on ' + hit!.label + '. It follows its counts.');
    else {
      moved.set(c.id, [c.start, c.start + c.length]);
      c.start = start;
      c.length = end - start;
      movePinned(c, pinned, after.tm, problems);
    }
  }
  const reported = new Set<string>();
  const overlaps = (a: [number, number], b: [number, number]) => a[0] < b[1] - 1e-6 && b[0] < a[1] - 1e-6;
  const now = (c: Clip): [number, number] => [c.start, c.start + c.length];
  for (const a of draft.clips) {
    if (!moved.has(a.id)) continue;
    for (const b of draft.clips) {
      const pair = [a.id, b.id].sort().join();
      if (a === b || a.trackId !== b.trackId || reported.has(pair) || !overlaps(now(a), now(b))) continue;
      if (overlaps(moved.get(a.id)!, moved.get(b.id) ?? now(b))) continue;
      reported.add(pair);
      problems.push(
        'Two clips now overlap on ' +
          draft.tracks.find((t) => t.id === a.trackId)?.name +
          ' near ' +
          exactTime(after.tm.beatToMs(Math.max(a.start, b.start))) +
          '.',
      );
    }
  }
  for (const m of draft.marks) {
    const hit = on(m.beat);
    if (hit && fits(hit) && hit.beat < draft.lengthBeats) m.beat = hit.beat;
  }
  return problems;
}

type Side = 'before' | 'start' | 'inside' | 'end' | 'after';
const near = (a: number, b: number) => Math.abs(a - b) < ON_HIT_MS;
function sideOf(ms: number, start: number, end: number): Side {
  if (near(ms, start)) return 'start';
  if (near(ms, end)) return 'end';
  return ms < start ? 'before' : ms > end ? 'after' : 'inside';
}
const drift = (ms: number) => seconds(ms) + (ms > 0 ? ' after it' : ' before it');

export interface TimingReview {
  needed: boolean;
  moments: { moment: Moment; from: number; to: number; beat: [number, number] }[];
  phrases: { phrase: Phrase; from: [number, number]; to: [number, number] }[];
  /** Clip edges that stay on a fixed hit. */
  held: number;
  /** Clips whose time changes because they follow their counts. */
  shifted: { clips: number; sets: number; mostMs: number };
  cues: { slot: string; label: string; from: number; to: number }[];
  end: [number, number];
  conflicts: string[];
}

/** Compares the show before and after a timing change. Times are in the show, not the recording. */
export function reviewTiming(before: Show, after: Show, problems: string[] = []): TimingReview {
  const a = clockOf(before),
    b = clockOf(after);
  const map = after.music;
  const moments = (map?.moments ?? []).map((moment) => {
    const from = momentMs(moment, a),
      to = momentMs(moment, b);
    return { moment, from, to, beat: [a.tm.msToBeat(from), b.tm.msToBeat(to)] as [number, number] };
  });
  const phrases = (map?.phrases ?? []).map((phrase) => ({
    phrase,
    from: [a.tm.beatToMs(phrase.start), a.tm.beatToMs(phrase.end)] as [number, number],
    to: [b.tm.beatToMs(phrase.start), b.tm.beatToMs(phrase.end)] as [number, number],
  }));
  const end: [number, number] = [a.tm.beatToMs(before.lengthBeats), b.tm.beatToMs(after.lengthBeats)];
  const conflicts: string[] = [];
  const fixed = moments.filter((m) => m.moment.keeps === 'time');
  for (const hit of fixed) {
    const name = hit.moment.label + ' stays at ' + exactTime(hit.moment.at) + ' in the recording.';
    const was = hit.from >= 0 && hit.from <= end[0] + ON_HIT_MS,
      is = hit.to >= 0 && hit.to <= end[1] + ON_HIT_MS;
    if (was && !is) {
      conflicts.push(name + ' The show now ' + (hit.to < 0 ? 'starts after it.' : 'ends before it.'));
      continue;
    }
    for (const p of phrases) {
      const old = sideOf(hit.from, ...p.from),
        next = sideOf(hit.to, ...p.to);
      if (old === next) continue;
      const verb = {
        start: 'started on it',
        end: 'ended on it',
        inside: 'contained it',
        before: 'came after it',
        after: 'ended before it',
      }[old];
      const edge = old === 'start' || next === 'before' || next === 'start' ? 0 : 1;
      const gap = p.to[edge] - hit.to;
      const result =
        next === 'inside' && (old === 'before' || old === 'after')
          ? 'contains it'
          : (edge ? 'ends ' : 'starts ') + (near(gap, 0) ? 'on it' : drift(gap));
      conflicts.push(name + ' ' + p.phrase.label + ' ' + verb + ' and now ' + result + '.');
    }
    for (const other of moments)
      if (other.moment.keeps === 'count' && near(other.from, hit.from) && !near(other.to, hit.to))
        conflicts.push(
          name + ' ' + other.moment.label + ' was with it and now comes ' + drift(other.to - hit.to) + '.',
        );
    for (const set of after.drill) {
      const old = a.tm.beatToMs(set.beat),
        next = b.tm.beatToMs(set.beat);
      if (near(old, hit.from) && !near(next, hit.to))
        conflicts.push(
          name + ' Set ' + set.label + ' arrived on it and now arrives ' + drift(next - hit.to) + '.',
        );
    }
  }
  const music = map?.recording && map.recording.durationMs;
  if (music) {
    const over = music - b.offset - end[1];
    if (over > ON_HIT_MS && over > music - a.offset - end[0] + ON_HIT_MS)
      conflicts.push('The music now runs ' + seconds(over) + ' past the end of the show.');
  }
  const old = new Map(before.clips.map((c) => [c.id, c]));
  let held = 0,
    clips = 0,
    sets = 0,
    mostMs = 0;
  // Against the recording, so a new first beat counts as a move for anything on its count.
  const change = (x: number, y: number) => b.tm.beatToMs(y) + b.offset - a.tm.beatToMs(x) - a.offset;
  for (const c of after.clips) {
    const o = old.get(c.id);
    if (!o) continue;
    const edges = [change(o.start, c.start), change(o.start + o.length, c.start + c.length)];
    const was = [a.tm.beatToMs(o.start), a.tm.beatToMs(o.start + o.length)];
    held += edges.filter((e, i) => near(e, 0) && fixed.some((h) => near(h.from, was[i]!))).length;
    if (edges.some((e) => !near(e, 0))) clips++;
    for (const e of edges) if (Math.abs(e) > Math.abs(mostMs)) mostMs = e;
  }
  for (const set of after.drill) if (!near(change(set.beat, set.beat), 0)) sets++;
  const cues = Object.entries(after.cues).flatMap(([slot, id]) => {
    const x = before.marks.find((m) => m.id === id),
      y = after.marks.find((m) => m.id === id);
    return x && y ? [{ slot, label: y.label, from: a.tm.beatToMs(x.beat), to: b.tm.beatToMs(y.beat) }] : [];
  });
  const changed =
    a.offset !== b.offset ||
    !near(...end) ||
    [
      ...moments.map((m) => m.to - m.from),
      ...phrases.flatMap((p) => [p.to[0] - p.from[0], p.to[1] - p.from[1]]),
    ].some((d) => !near(d, 0)) ||
    moments.some((m) => Math.abs(m.beat[0] - m.beat[1]) > 1e-6);
  return {
    needed: changed && !!(moments.length || phrases.length),
    moments,
    phrases,
    held,
    shifted: { clips, sets, mostMs },
    cues,
    end,
    conflicts: [...conflicts, ...problems],
  };
}
