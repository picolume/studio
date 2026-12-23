import { lightingDifferences, showBinary } from './binary';
import { compileShow, exportReadiness, type WireShow } from './compile';
import { CUE_SLOTS, type AudioRef, type Observation, type Show } from './model';
import { exactTime } from './music';
import { tempoMapOf } from './tempo';

export const MAX_OBSERVATIONS = 200;
export const isLightingCode = (s: string) => /^[0-9a-f]{16}$/.test(s);
export const isDay = (s: string) => /^\d{4}-\d\d-\d\d$/.test(s) && !Number.isNaN(Date.parse(s));

/** What people saw, newest first, apart for this lighting file and for others. */
export function seenWith(show: Show, code: string | null) {
  const all = [...(show.observations ?? [])].reverse().sort((a, b) => b.on.localeCompare(a.on));
  return {
    here: all.filter((o) => o.lighting === code),
    other: all.filter((o) => o.lighting !== code),
    open: all.filter((o) => o.result === 'problem' && !o.solved),
  };
}

// ------------------------------------------------------- comparing versions

export interface VersionRow {
  what: string;
  /** Null when Studio could not tell. */
  same: boolean | null;
  detail: string;
}
type Keyed = { id: string }[];
const equal = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
/** Sorts keys, so two files that hold the same values compare as equal. */
const plain = (v: unknown): unknown =>
  Array.isArray(v)
    ? v.map(plain)
    : v && typeof v === 'object'
      ? Object.fromEntries(
          Object.entries(v)
            .filter(([, x]) => x !== undefined)
            .sort(([a], [b]) => (a < b ? -1 : 1))
            .map(([k, x]) => [k, plain(x)]),
        )
      : v;

function listChange(noun: string, now: Keyed = [], then: Keyed = []) {
  const before = new Map(then.map((x) => [x.id, x]));
  const added = now.filter((x) => !before.has(x.id)).length;
  const changed = now.filter((x) => before.has(x.id) && !equal(x, before.get(x.id))).length;
  const removed = then.length - (now.length - added);
  const parts = [added && `${added} added`, changed && `${changed} changed`, removed && `${removed} removed`];
  const text = parts.filter(Boolean).join(', ');
  return text ? `${noun}: ${text}` : '';
}

/** The stretch of the show in which two lighting files differ. */
function changedSpan(a: WireShow, b: WireShow) {
  const keys = (w: WireShow) => new Map(w.events.map((e) => [JSON.stringify(plain(e)), e]));
  const x = keys(a),
    y = keys(b);
  const odd = [...[...x].filter(([k]) => !y.has(k)), ...[...y].filter(([k]) => !x.has(k))].map(([, e]) => e);
  if (!odd.length) return '';
  const from = odd.reduce((ms, e) => Math.min(ms, e.startMs), Infinity),
    to = odd.reduce((ms, e) => Math.max(ms, e.startMs + e.durationMs), 0);
  return `between ${exactTime(from)} and ${exactTime(to)}`;
}

/** Every field of a show belongs to one row, so a change cannot go unmentioned. */
export const compared = {
  Timeline: ['clips', 'tracks', 'groups', 'sequences'],
  'Tempo and length': ['tempo', 'lengthBeats'],
  'Rehearsal marks and cues': ['marks', 'cues'],
  Formations: ['drill'],
  'People and props': ['performers', 'sections', 'profiles', 'legacyDefaultProfileId'],
  'Moments, phrases and notes': ['music'],
  'Saved effects and prop plans': ['library', 'plans'],
  Title: ['name', 'subtitle'],
} as const satisfies Record<string, readonly (keyof Show)[]>;

/** Contents of each music file in order, or null when they could not be read. */
export type MusicFiles = readonly string[] | null;

/**
 * Lists what differs between the open show and an earlier version. Counts and times are
 * how the open show departs from the earlier one.
 */
export function compareVersions(nowRaw: Show, thenRaw: Show, nowMusic: MusicFiles, thenMusic: MusicFiles) {
  const now = plain(nowRaw) as Show,
    then = plain(thenRaw) as Show;
  const rows: VersionRow[] = [];
  const add = (what: string, detail: string | false, same: boolean | null = !detail) =>
    rows.push({ what, same, detail: detail || 'Same' });

  const a = compileShow(nowRaw),
    b = compileShow(thenRaw);
  const aReady = exportReadiness(a).canExport,
    bReady = exportReadiness(b).canExport;
  if (aReady && bReady) {
    const different = lightingDifferences(a.wire, showBinary(b.wire));
    const lights = different.filter((d) => d !== 'remote cues');
    const where = changedSpan(a.wire, b.wire);
    add(
      'Receiver lighting',
      lights.length > 0 && (where ? 'Differs ' + where : 'Differs in ' + lights.join(', ')),
    );
  } else
    add(
      'Receiver lighting',
      `Not checked. ${aReady ? 'The earlier version' : bReady ? 'The open show' : 'Neither version'} ${aReady || bReady ? 'cannot be exported' : 'can be exported'}.`,
      null,
    );
  const cues = CUE_SLOTS.flatMap((slot, i) => {
    const x = a.wire.cues[i] ?? null,
      y = b.wire.cues[i] ?? null;
    const at = (ms: number | null) => (ms === null ? 'unassigned' : exactTime(ms));
    return x === y ? [] : [`${slot} is ${at(x)}, was ${at(y)}`];
  });
  add('Remote cue times', cues.join('. '));

  const sound = (s: Show) =>
    s.audio &&
    plain({
      ...s.audio,
      file: '',
      name: '',
      offsetMs: 0,
      segments: s.audio.segments?.map((p) => ({ ...p, file: '' })),
    });
  if (!now.audio || !then.audio)
    add('Recording', !!(now.audio || then.audio) && (now.audio ? 'Added since' : 'Not attached now'));
  else if (!nowMusic || !thenMusic) add('Recording', 'Not checked. Studio could not read both recordings.', null);
  else if (!equal(nowMusic, thenMusic)) add('Recording', 'A different recording');
  else if (!equal(sound(now), sound(then))) add('Recording', 'Same file, cut differently');
  else {
    const by = now.audio.offsetMs - then.audio.offsetMs;
    add(
      'Recording',
      by !== 0 &&
        `Same file, starting ${exactTime(Math.abs(by))} ${by > 0 ? 'further in' : 'earlier in the file'}`,
    );
  }

  const details: Partial<Record<keyof Show, string>> = {
    clips: listChange('clips', now.clips, then.clips),
    tracks: listChange('tracks', now.tracks, then.tracks),
    groups: listChange('groups', now.groups, then.groups),
    sequences: listChange('sequences', now.sequences, then.sequences),
    marks: listChange('marks', now.marks, then.marks),
    drill: listChange('sets', now.drill, then.drill),
    performers: listChange('people', now.performers, then.performers),
    sections: listChange('sections', now.sections, then.sections),
    profiles: listChange('prop types', now.profiles, then.profiles),
    library: listChange('saved effects', now.library, then.library),
    plans: listChange('plans', now.plans, then.plans),
    music: [
      listChange('moments', now.music?.moments, then.music?.moments),
      listChange('phrases', now.music?.phrases, then.music?.phrases),
    ]
      .filter(Boolean)
      .join('. '),
  };
  const end = (s: Show) => tempoMapOf(s.tempo).beatToMs(s.lengthBeats);
  for (const [what, fields] of Object.entries(compared)) {
    const changed = fields.filter((f) => !equal(now[f], then[f]));
    let detail = changed.flatMap((f) => (details[f] ? [details[f]] : [])).join('. ');
    if (what === 'Tempo and length' && changed.length)
      detail = `Ends at ${exactTime(end(now))}, was ${exactTime(end(then))}`;
    if (what === 'Title' && changed.length) detail = `“${now.name}”, was “${then.name}”`;
    // An order or a link can change without any item changing.
    add(what, changed.length > 0 && (detail || 'Order or links changed'));
  }
  return rows;
}

/** Each file of the soundtrack once, in the order it is first heard. */
export const musicFilesOf = (audio: AudioRef) => [...new Set(audio.segments?.map((p) => p.file) ?? [audio.file])];

/**
 * Makes the draft the earlier version again. What people saw is kept, because it was
 * seen whichever version is open. The recording itself is never replaced here.
 */
export function putBack(draft: Show, then: Show, sameMusic: boolean) {
  const { audio, observations } = draft;
  if (then.audio && !(audio && sameMusic))
    throw Error('That version has another recording. Use Open show and choose the file instead.');
  const seen = [...(observations ?? [])];
  for (const o of then.observations ?? []) if (!seen.some((x) => x.id === o.id)) seen.push(o);
  for (const key of Object.keys(draft) as (keyof Show)[]) delete draft[key];
  Object.assign(draft, structuredClone(then));
  // The files are the same, but this session stores them under its own names.
  draft.audio = null;
  if (then.audio && audio) {
    const names = musicFilesOf(audio),
      old = musicFilesOf(then.audio);
    const { segments: _, ...rest } = audio;
    draft.audio = {
      ...rest,
      offsetMs: then.audio.offsetMs,
      ...(then.audio.segments && {
        segments: then.audio.segments.map((p) => ({ ...p, file: names[old.indexOf(p.file)] ?? audio.file })),
      }),
    };
  }
  if (seen.length) draft.observations = seen.slice(-MAX_OBSERVATIONS);
  else delete draft.observations;
}

export const observationResults: Record<Observation['result'], string> = {
  good: 'Worked',
  problem: 'Problem',
};
