import { sortedSets, moveDuration } from './drill';
import { newId } from './ids';
import { laterPiece } from './layers';
import type {
  Beat,
  Clip,
  CueSlot,
  DrillSet,
  EffectClock,
  LightLayer,
  Moment,
  SequenceStep,
  Show,
  TempoSegment,
} from './model';
import { exactTime, offsetOf } from './music';
import { looksIn } from './parts';
import { addSilence, cutOut, piecesEnd, piecesOf } from './recordingCuts';
import { MAX_MIX_MS } from './soundtrack';
import { TempoMap } from './tempo';

/**
 * Opens up time in a show, or takes a stretch out, with everything after it moving together:
 * clips, markers and their cues, drill sets, tempo changes, the music map and the recording.
 *
 * A beat where two things meet belongs to both sides. What begins there goes with the music
 * that follows. What ends or arrives there stays with the music before it.
 */
export type TimeEdit = {
  /** Cut or pause the recording as well. Otherwise it stays as it is and what follows moves against it. */
  music: 'match' | 'leave';
} & (
  | { kind: 'insert'; at: Beat; length: Beat; /** Clips that play across the point. */ across: 'hold' | 'dark' }
  | { kind: 'remove'; from: Beat; to: Beat }
);

export interface TimeChange {
  show: Show;
  /** What happens, in words. */
  does: string[];
  /** What somebody should look at before or after. */
  care: string[];
  /** Beats before and after, for a loop or the playhead. */
  move: (beat: Beat) => Beat;
}

export const MAX_BEATS = 99999;
const E = 1e-6;
/** A hit this close to the join is on it. */
const ON_JOIN_MS = 1;
const tidy = (n: number) => Math.round(n * 1e6) / 1e6;
const many = (n: number, what: string) => n + ' ' + what + (n === 1 ? '' : 's');
const list = (items: string[]) =>
  items.length < 2 ? (items[0] ?? '') : items.slice(0, -1).join(', ') + ' and ' + items.at(-1);
/** Names a few and counts the rest. */
const named = (names: string[]) =>
  list(names.length > 5 ? [...names.slice(0, 4), names.length - 4 + ' more'] : names);
const seconds = (ms: number) => +(ms / 1000).toFixed(2) + ' s';

export function placeName(tm: TempoMap, beat: Beat): string {
  const { measure, count } = tm.position(beat);
  return 'measure ' + measure + (Math.abs(count - 1) < 1e-3 ? '' : ', count ' + +count.toFixed(2));
}

/** Tracks that keep a time change out: locked, with clips it would move or cut. */
export function lockedTracks(show: Show, edit: TimeEdit) {
  const point = edit.kind === 'insert' ? edit.at : edit.from;
  return show.tracks.filter(
    (t) => t.lock && show.clips.some((c) => c.trackId === t.id && c.start + c.length > point + E),
  );
}

/**
 * The tempo map around a join. `from` is where the rest of the show began and `to` is where it
 * begins now. New time takes the tempo that leads up to it. Later measures keep their downbeats,
 * so an odd number of counts makes one short measure instead of moving every barline after it.
 */
function joinTempo(tempo: TempoSegment[], at: Beat, from: Beat, to: Beat, end: Beat) {
  const sorted = [...tempo].sort((a, b) => a.startBeat - b.startBeat);
  const next = sorted.filter((s) => s.startBeat <= from + E).at(-1)!;
  const rest = sorted
    .filter((s) => s.startBeat > from + E)
    .map((s) => ({ ...s, startBeat: tidy(s.startBeat + to - from) }));
  // Something has to lead up to time that is added at the very start.
  const lead = sorted.filter((s) => s.startBeat < at - E || (to > from && s.startBeat < E));
  const short: number[] = [];
  const put = (startBeat: Beat, bpm: number, beatsPerMeasure: number) => {
    while (lead.length && lead.at(-1)!.startBeat > startBeat - E) lead.pop();
    lead.push({ startBeat: tidy(startBeat), bpm, beatsPerMeasure });
  };
  const measure = (startBeat: Beat, bpm: number, counts: number) => {
    const whole = Math.round(counts);
    if (whole < 1 || Math.abs(counts - whole) > E) return;
    put(startBeat, bpm, whole);
    short.push(whole);
  };
  const into = (beat: Beat, s: TempoSegment) => {
    const n = (beat - s.startBeat) % s.beatsPerMeasure;
    return n < E || s.beatsPerMeasure - n < E ? 0 : n;
  };
  const wanted = into(from, next);
  // The first downbeat after the join.
  const down = Math.min(to + (wanted ? next.beatsPerMeasure - wanted : 0), rest[0]?.startBeat ?? Infinity);
  const last = lead.at(-1);
  if (!last || last.bpm !== next.bpm) {
    const odd = last ? into(to, last) : 0;
    if (odd) measure(to - odd, last!.bpm, odd);
    put(to, next.bpm, next.beatsPerMeasure);
    if (down > to + E && down < end - E) {
      measure(to, next.bpm, down - to);
      if (!rest[0] || down < rest[0].startBeat - E) put(down, next.bpm, next.beatsPerMeasure);
    }
  } else if (last.beatsPerMeasure !== next.beatsPerMeasure || Math.abs(into(to, last) - wanted) > E) {
    const odd = into(down, last);
    if (down < end - E) {
      if (odd) measure(down - odd, last.bpm, odd);
      if (!rest[0] || down < rest[0].startBeat - E) put(down, next.bpm, next.beatsPerMeasure);
    }
  } else if (to > from && next !== last && next.startBeat > from - E) lead.push({ ...next, startBeat: to });
  return { tempo: [...lead, ...rest], short };
}

/** Where a beat goes. `begins` is for something that starts there. */
type Where = (beat: Beat, begins: boolean) => Beat;

/** Moves later looks and layers of a clip that plays across the change. */
function retimeInside<T extends Clip>(
  clip: T,
  where: Where,
  gone: (b: Beat) => boolean,
  old: TempoMap,
  now: TempoMap,
) {
  const start = clip.start,
    next = where(start, true);
  const beatAt = (value: number, unit: EffectClock['unit']) =>
    unit === 'counts' ? start + value : old.msToBeat(old.beatToMs(start) + value * 1000);
  const back = (beat: Beat, unit: EffectClock['unit']) =>
    tidy(unit === 'counts' ? beat - next : (now.beatToMs(beat) - now.beatToMs(next)) / 1000);
  const out = { ...clip };
  if (clip.segments?.some((p) => p.later))
    out.segments = clip.segments.map((part) => {
      if (!part.later) return part;
      const later = part.later
        .map((change) => ({ change, beat: beatAt(change.at.value, change.at.unit) }))
        .sort((a, b) => a.beat - b.beat)
        // Of the looks that began in the part that is gone, only the last still shows.
        .filter(
          ({ beat }, i, all) =>
            !gone(beat) ||
            !all[i + 1] ||
            !(gone(all[i + 1]!.beat) || where(all[i + 1]!.beat, true) - where(beat, true) < E),
        )
        .map(({ change, beat }) => {
          const to = where(beat, true);
          if (Math.abs(to - next - (beat - start)) < E) return change;
          return { ...change, at: { value: Math.max(0.001, back(to, change.at.unit)), unit: change.at.unit } };
        });
      return { ...part, later };
    });
  if (clip.layers)
    out.layers = clip.layers.flatMap((layer): LightLayer[] => {
      if (!layer.at && layer.for === null) return [layer];
      const from = beatAt(layer.at, layer.unit),
        at = back(where(from, true), layer.unit);
      if (layer.for === null) return [{ ...layer, at }];
      const to = beatAt(layer.at + layer.for, layer.unit),
        length = tidy(back(where(to, false), layer.unit) - at);
      return length < 0.001 ? [] : [{ ...layer, at, for: length }];
    });
  return out;
}

const followsShow = (step: SequenceStep) =>
  [...looksIn(step), ...(step.layers ?? [])].some((l) => l.custom?.follows === 'show');

/** The whole change, worked out before anything is applied. Throws in plain words when it cannot be done. */
export function changeTime(show: Show, edit: TimeEdit, musicMs: number | null): TimeChange {
  const old = new TempoMap(show.tempo);
  const insert = edit.kind === 'insert';
  const at = insert ? edit.at : edit.from,
    by = insert ? edit.length : edit.to - edit.from,
    until = at + by;
  if (!(by > E)) throw Error(insert ? 'Choose how much time to add.' : 'Choose an end after the start.');
  if (at < 0 || at > show.lengthBeats + E || (!insert && until > show.lengthBeats + E))
    throw Error('Choose a place inside the show.');
  const lengthBeats = tidy(show.lengthBeats + (insert ? by : -by));
  if (lengthBeats < 1) throw Error('That would leave nothing of the show.');
  if (lengthBeats > MAX_BEATS) throw Error('A show can have at most ' + MAX_BEATS + ' counts.');

  const where: Where = insert
    ? (b, begins) => ((begins ? b >= at - E : b > at + E) ? tidy(b + by) : b)
    : (b) => (b <= at + E ? b : b >= until - E ? tidy(b - by) : at);
  /** Inside the part that is taken out. */
  const gone = (b: Beat, begins = true) =>
    !insert && (begins ? b >= at - E && b < until - E : b > at + E && b <= until + E);

  const does: string[] = [],
    care: string[] = [];
  const point = placeName(old, at);

  // ---------------------------------------------------------- tempo
  const { tempo, short } = joinTempo(show.tempo, at, insert ? at : until, insert ? until : at, lengthBeats);
  const now = new TempoMap(tempo);
  const ms = insert ? now.beatToMs(until) - now.beatToMs(at) : old.beatToMs(until) - old.beatToMs(at);

  // ---------------------------------------------------------- clips
  let moved = 0,
    across = 0,
    cut = 0,
    deleted = 0,
    drifting = 0;
  const clips = show.clips.flatMap((c): Clip[] => {
    const end = c.start + c.length;
    if (end <= at + E) return [c];
    if (c.start >= (insert ? at : until) - E) {
      moved++;
      if (followsShow(c)) drifting++;
      return [{ ...c, start: where(c.start, true) }];
    }
    if (insert) {
      across++;
      if (edit.across === 'hold')
        return [{ ...retimeInside(c, where, gone, old, now), length: tidy(c.length + by) }];
      return [
        { ...c, length: tidy(at - c.start) },
        { ...laterPiece(c, at, old), id: newId('clip'), start: until },
      ];
    }
    if (c.start >= at - E && end <= until + E) {
      deleted++;
      return [];
    }
    cut++;
    if (end <= until + E) return [{ ...c, length: tidy(at - c.start) }];
    if (c.start >= at - E) return [{ ...laterPiece(c, until, old), start: at, length: tidy(end - until) }];
    return [{ ...retimeInside(c, where, gone, old, now), length: tidy(c.length - by) }];
  });

  // ---------------------------------------------------------- markers and cues
  const lost = show.marks.filter((m) => gone(m.beat));
  const marks = show.marks.filter((m) => !lost.includes(m)).map((m) => ({ ...m, beat: where(m.beat, true) }));
  const cues = { ...show.cues };
  const empty: string[] = [];
  for (const slot of Object.keys(cues) as CueSlot[])
    if (lost.some((m) => m.id === cues[slot])) {
      empty.push(slot);
      cues[slot] = null;
    }

  // ---------------------------------------------------------- drill
  const sets = sortedSets(show.drill);
  let away = sets.filter((s) => gone(s.beat, false));
  // Somebody has to stand somewhere at the start: where they were when the rest picks up.
  let opening: DrillSet | undefined;
  if (!insert && (at < E || !sets.some((s) => s.beat <= at + E))) {
    const upTo = sets.filter((s) => s.beat <= until + E);
    opening = upTo.at(-1);
    away = upTo.slice(0, -1);
  }
  const kept = sets.filter((s) => !away.includes(s));
  const fewer: string[] = [];
  const drill = kept.map((set, i): DrillSet => {
    const beat = set === opening ? at : where(set.beat, false);
    const place = sets.indexOf(set);
    if (!place || !i) return beat === set.beat ? set : { ...set, beat };
    const had = moveDuration(sets[place - 1]!, set);
    const before = kept[i - 1]!,
      room = beat - (before === opening ? at : where(before.beat, false));
    // Every move keeps its counts while there is room for them.
    const moveCounts =
      Math.abs(room - (set.beat - sets[place - 1]!.beat)) < E ? set.moveCounts : tidy(Math.min(had, room));
    if (moveCounts < had - E)
      fewer.push(
        'Set ' + set.label + ' gets ' + +moveCounts.toFixed(2) + ' counts to move instead of ' + +had.toFixed(2),
      );
    return { ...set, beat, moveCounts };
  });

  // ---------------------------------------------------------- recording
  const offset = offsetOf(show);
  const x = old.beatToMs(at) + offset,
    y = x + ms;
  const hasAudio = !!show.audio;
  const timed = show.music?.moments.some((m) => m.keeps === 'time') ?? false;
  const match = edit.music === 'match' && (hasAudio || timed);
  let audio = show.audio,
    /** Recording time that was added or taken out, and how much of it is beat one moving instead. */
    slides = 0;
  /** Where a moment of the recording goes, or null when it is gone. */
  let recorded = (r: number, _begins: boolean): number | null => r;
  if (match && insert) {
    if (x <= 0) slides = -ms;
    else {
      recorded = (r, begins) => ((begins ? r >= x - ON_JOIN_MS : r > x + ON_JOIN_MS) ? r + ms : r);
      if (audio) {
        if (musicMs === null) throw Error('The music has to finish loading before it can change.');
        const pieces = piecesOf(audio, musicMs);
        if (x < piecesEnd(pieces) - 1) audio = { ...audio, segments: addSilence(pieces, x, ms) };
      }
    }
  } else if (match && !insert) {
    const from = Math.max(0, x);
    if (y <= 0) slides = ms;
    else {
      slides = ms - (y - from);
      recorded = (r, begins) =>
        (begins ? r < from - ON_JOIN_MS : r <= from + ON_JOIN_MS)
          ? r
          : (begins ? r < y - ON_JOIN_MS : r <= y + ON_JOIN_MS)
            ? null
            : Math.max(0, r - (y - from));
      if (audio) {
        if (musicMs === null) throw Error('The music has to finish loading before it can change.');
        const pieces = piecesOf(audio, musicMs);
        if (from < piecesEnd(pieces) - 1) {
          const segments = cutOut(pieces, from, y);
          if (!segments.length)
            throw Error(
              'That would take out all of the music. Leave the recording as it is, or remove the music first.',
            );
          audio = { ...audio, segments };
        }
      }
    }
  }
  const spliced = audio !== show.audio;
  if (spliced && piecesEnd(audio!.segments!) > MAX_MIX_MS)
    throw Error('Studio can only cut a recording of up to 20 minutes. Leave the recording as it is.');
  if (slides && audio) audio = { ...audio, offsetMs: audio.offsetMs + slides };

  // ---------------------------------------------------------- music map
  let music = show.music;
  let lostMoments: Moment[] = [];
  let lostPhrases: string[] = [];
  if (music) {
    const moments = music.moments.flatMap((m): Moment[] => {
      const begins = m.kind === 'hit' || m.kind === 'start';
      if (m.keeps === 'time') {
        const to = recorded(m.at, begins);
        return to === null ? [] : [{ ...m, at: to }];
      }
      return gone(m.at, begins) ? [] : [{ ...m, at: where(m.at, begins) }];
    });
    lostMoments = music.moments.filter((m) => !moments.some((k) => k.id === m.id));
    const phrases = music.phrases
      .map((p) => ({ ...p, start: where(p.start, true), end: where(p.end, false) }))
      .filter((p) => p.end - p.start > E);
    lostPhrases = music.phrases.filter((p) => !phrases.some((k) => k.id === p.id)).map((p) => p.label);
    music = {
      ...music,
      moments,
      phrases,
      rejected: music.rejected.flatMap((r) => {
        const to = recorded(r.at, true);
        return to === null ? [] : [{ ...r, at: to }];
      }),
      ...(slides && !show.audio && { offsetMs: offset + slides }),
    };
  }

  // ---------------------------------------------------------- in words
  const with_ = [
    moved && many(moved, 'clip'),
    marks.length && many(show.marks.filter((m) => m.beat >= (insert ? at : until) - E).length, 'marker'),
    many(kept.filter((s) => s !== opening && s.beat > (insert ? at : until) + E).length, 'drill set'),
    many(show.tempo.filter((s) => s.startBeat > (insert ? at : until) + E).length, 'tempo change'),
    many((music?.phrases ?? []).filter((p) => p.start >= (insert ? until : at) - E).length, 'phrase'),
  ].filter((t): t is string => !!t && !t.startsWith('0 '));
  if (with_.length)
    does.push(
      list(with_) +
        ' from ' +
        placeName(old, insert ? at : until) +
        ' on ' +
        (with_.length === 1 && with_[0]!.startsWith('1 ') ? 'comes ' : 'come ') +
        seconds(ms) +
        (insert ? ' later.' : ' earlier.'),
    );
  if (across)
    does.push(
      insert && edit.across === 'hold'
        ? many(across, 'clip') +
            (across === 1 ? ' that plays' : ' that play') +
            ' across ' +
            point +
            (across === 1 ? ' gets' : ' get') +
            ' longer, so the lights stay on.'
        : many(across, 'clip') +
            (across === 1 ? ' stops' : ' stop') +
            ' at ' +
            point +
            ' and ' +
            (across === 1 ? 'goes' : 'go') +
            ' on after the new time.',
    );
  if (deleted || cut)
    does.push(
      list([
        ...(deleted ? [many(deleted, 'clip') + (deleted === 1 ? ' is' : ' are') + ' deleted'] : []),
        ...(cut ? [many(cut, 'clip') + (cut === 1 ? ' gets' : ' get') + ' shorter'] : []),
      ]) + '.',
    );
  if (insert && kept.some((s) => s.beat > at + E)) {
    const waiting = kept.filter((s) => s.beat <= at + E).at(-1);
    const next = kept.find((s) => s.beat > at + E)!;
    const from = sets[sets.indexOf(next) - 1];
    if (waiting) does.push('Everybody waits in set ' + waiting.label + ' for the new time.');
    if (from && next.beat - moveDuration(from, next) < at - E)
      care.push(
        'The move into set ' +
          next.label +
          ' was under way at ' +
          point +
          '. It keeps its counts and starts ' +
          seconds(ms) +
          ' later. To keep it as it is, add the time between two moves.',
      );
  }
  if (away.length) {
    const next = kept.find((s) => s !== opening && s.beat > until + E),
      last = opening ?? kept.filter((s) => s.beat <= at + E).at(-1);
    care.push(
      (away.length === 1 ? 'Drill set ' : 'Drill sets ') +
        named(away.map((s) => s.label)) +
        (away.length === 1 ? ' is' : ' are') +
        ' deleted. ' +
        (opening
          ? 'Everybody starts in set ' + opening.label + '.'
          : next
            ? 'Everybody goes from set ' + last!.label + ' straight to set ' + next.label + '.'
            : 'Everybody ends in set ' + last!.label + '.'),
    );
  }
  if (fewer.length) care.push(named(fewer) + '. Check that people can cover the distance.');
  if (lost.length) {
    const text =
      (lost.length === 1 ? 'Marker ' : 'Markers ') +
      named(lost.map((m) => m.label)) +
      (lost.length === 1 ? ' is' : ' are') +
      ' deleted.';
    if (empty.length)
      care.push(
        text +
          ' ' +
          (empty.length === 1 ? 'Cue ' : 'Cues ') +
          list(empty) +
          ' on the remote will need a new marker.',
      );
    else does.push(text);
  }
  if (lostMoments.length || lostPhrases.length)
    does.push(
      named([...lostMoments.map((m) => m.label), ...lostPhrases]) +
        (lostMoments.length + lostPhrases.length === 1 ? ' leaves' : ' leave') +
        ' the music map.',
    );
  if (short.length)
    does.push(
      (short.length === 1 ? 'One measure' : 'Two measures') +
        ' at the join will have ' +
        list(short.map(String)) +
        (short.length === 1 && short[0] === 1 ? ' count' : ' counts') +
        ', so later measures still begin on the same notes.',
    );
  if (drifting)
    does.push(
      many(drifting, 'clip') +
        ' that follow' +
        (drifting === 1 ? 's' : '') +
        ' the clock of the whole show will be at another point of ' +
        (drifting === 1 ? 'its' : 'their') +
        ' motion.',
    );
  if (hasAudio) {
    if (!match) {
      if (musicMs === null || x < musicMs)
        care.push(
          'The recording stays as it is, so from ' +
            point +
            ' on the show runs ' +
            seconds(ms) +
            (insert ? ' behind' : ' ahead of') +
            ' it.',
        );
    } else if (spliced)
      does.push(
        insert
          ? 'The music stops at ' +
              exactTime(old.beatToMs(at)) +
              ', is silent for ' +
              seconds(ms) +
              ' and goes on.'
          : 'The music is cut in the same place. Listen to the join, because not every cut sounds right.',
      );
    else if (slides)
      does.push(
        insert ? 'The music starts ' + seconds(ms) + ' later.' : 'The music starts ' + seconds(ms) + ' sooner.',
      );
    else does.push('The music has already ended there, so it does not change.');
  }
  if (!match && timed) {
    const hits = show.music!.moments.filter((m) => m.keeps === 'time' && m.at >= x - ON_JOIN_MS).length;
    if (hits)
      care.push(
        many(hits, 'fixed hit') +
          ' after ' +
          point +
          (hits === 1 ? ' stays' : ' stay') +
          ' with the recording and no longer ' +
          (hits === 1 ? 'lines' : 'line') +
          ' up with the lights.',
      );
  }
  does.push(
    'The show ends at ' +
      exactTime(now.beatToMs(lengthBeats)) +
      ' instead of ' +
      exactTime(old.beatToMs(show.lengthBeats)) +
      '.',
  );

  return {
    show: { ...show, lengthBeats, tempo, clips, marks, cues, drill, audio, ...(music && { music }) },
    does,
    care,
    move: (b) => where(b, true),
  };
}
