import type { CompileResult } from './compile';
import { CUE_SLOTS, type CueSlot, type Show } from './model';
import { exactTime } from './music';
import { activeClip, buildFrameContext } from './render';
import { clipLooks, passagesOf } from './review';
import { tempoMapOf } from './tempo';

/**
 * What the PicoLume remote and receivers do when a button is pressed, following
 * picolume_remote.ino and picolume_receiver.ino. `npm run check:receiver` compares
 * this with the sketches themselves. It says nothing about radio range or reaction time.
 */
export type Button = CueSlot | 'play' | 'stop';
export interface RemoteState {
  clockMs: number;
  playing: boolean;
  /** The last cue pressed. The display keeps naming it until Stop. */
  cue: CueSlot | null;
  /** When any button last counted. */
  pressedAt: number;
}
export const idleRemote: RemoteState = { clockMs: 0, playing: false, cue: null, pressedAt: -Infinity };

/** Every button waits this long after any other. */
const DEBOUNCE_MS = 200;
/** Receivers hear the clock about ten times a second. */
const UPDATE_MS = 100;

export type CueTimes = readonly (number | null)[];

export function press(r: RemoteState, button: Button, now: number, cues: CueTimes): RemoteState {
  if (now - r.pressedAt <= DEBOUNCE_MS) return r;
  const next = { ...r, pressedAt: now };
  if (button === 'stop') return { ...next, clockMs: 0, playing: false, cue: null };
  if (button === 'play') return { ...next, playing: !r.playing };
  const time = cues[CUE_SLOTS.indexOf(button)];
  // An empty slot does nothing, but still holds off the other buttons.
  return time == null ? next : { ...next, clockMs: time, playing: true, cue: button };
}
export const advance = (r: RemoteState, ms: number): RemoteState =>
  r.playing ? { ...r, clockMs: r.clockMs + ms } : r;

/** The two lines on the remote. It counts in seconds, without minutes. */
export function remoteDisplay(r: RemoteState): [string, string] {
  const tenths = Math.floor(r.clockMs / 100);
  return [
    r.playing ? (r.cue ? `CUE ${r.cue} PLAY` : 'PLAYING') : r.clockMs === 0 ? 'STOPPED' : 'PAUSED',
    `${String(Math.floor(tenths / 10)).padStart(2, '0')}.${tenths % 10} s`,
  ];
}

export interface PropState {
  showMs: number;
  playing: boolean;
}
/** A prop that hears an update takes the remote's clock. Otherwise it counts on by itself. */
export const hear = (r: RemoteState): PropState => ({ showMs: r.clockMs, playing: r.playing });
/** Paused and stopped props are dark. So is one whose last clip is over. */
export const isLit = (p: PropState, endMs: number) => p.playing && (endMs <= 0 || p.showMs <= endMs);

// ------------------------------------------------------------- whole runs

export interface Run {
  /** Where the band is when the run begins, in show time. */
  from: number;
  /** How far the lights are ahead of the band by then. */
  lead: number;
  presses: { at: number; button: Button }[];
  /** While the band plays this stretch, one prop hears nothing. */
  deaf?: readonly [number, number];
}
/** Follows a run. All times are where the band is. */
export function follow(run: Run, cues: CueTimes) {
  const states = [
    {
      at: run.from,
      state: { ...idleRemote, clockMs: Math.max(0, run.from + run.lead), playing: true } as RemoteState,
    },
  ];
  const remoteAt = (t: number) => {
    const { at, state } = states.filter((s) => s.at <= t).at(-1) ?? states[0]!;
    return advance(state, Math.max(0, t - at));
  };
  for (const p of run.presses) states.push({ at: p.at, state: press(remoteAt(p.at), p.button, p.at, cues) });
  const propAt = (t: number, deaf = false): PropState => {
    let heard = run.from + Math.floor((t - run.from) / UPDATE_MS) * UPDATE_MS;
    if (deaf && run.deaf && heard >= run.deaf[0] && heard < run.deaf[1])
      heard = run.from + Math.ceil((run.deaf[0] - run.from) / UPDATE_MS - 1) * UPDATE_MS;
    const { showMs, playing } = hear(remoteAt(heard));
    return { showMs: playing ? showMs + t - heard : showMs, playing };
  };
  return { remoteAt, propAt };
}

// -------------------------------------------------------------- scenarios

export interface Scenario extends Run {
  id: string;
  title: string;
  setup: string;
  /** Moments worth reading, with what happens there. */
  rows: { at: number; what: string; deaf?: true }[];
  advice: string;
}

/** What can happen around one cue. `byMs` is how early, late or far off things are. */
export function scenarios(cues: CueTimes, endMs: number, slot: CueSlot, byMs = 2000): Scenario[] {
  const cue = cues[CUE_SLOTS.indexOf(slot)];
  if (cue == null) return [];
  const by = byMs / 1000 + ' s';
  // Nothing before the start of the show can be early or missed.
  const inside = cue >= 10000;
  const from = Math.max(0, cue - 10000);
  const others = CUE_SLOTS.flatMap((s, i) => (s !== slot && cues[i] != null ? [{ s, ms: cues[i]! }] : []));
  const other =
    others.filter((o) => o.ms > cue).sort((a, b) => a.ms - b.ms)[0] ?? others.sort((a, b) => b.ms - a.ms)[0];
  const list: (Scenario | false)[] = [
    {
      id: 'none',
      title: 'Start once and touch nothing',
      setup: 'The lights started with the band.',
      from,
      lead: 0,
      presses: [],
      rows: [
        { at: cue, what: `The band reaches ${slot}. Nobody presses anything.` },
        { at: endMs + 1000, what: 'The last clip is over.' },
      ],
      advice:
        'The whole show plays from one press. The remote keeps counting after the lights end, so press Stop.',
    },
    inside && {
      id: 'missed',
      title: `Miss ${slot} when the lights are behind`,
      setup: `Start was pressed ${by} late, so the lights are ${by} behind.`,
      from,
      lead: -byMs,
      presses: [],
      rows: [
        { at: cue, what: `The band reaches ${slot}. Nobody presses it.` },
        { at: cue + byMs, what: `The lights reach ${slot} by themselves.` },
      ],
      advice: `Nothing is skipped, but the lights stay ${by} behind. Press the next cue on its moment.`,
    },
    inside && {
      id: 'behind',
      title: `Press ${slot} when the lights are behind`,
      setup: `Start was pressed ${by} late, so the lights are ${by} behind.`,
      from,
      lead: -byMs,
      presses: [{ at: cue, button: slot }],
      rows: [{ at: cue, what: `Press ${slot} on its moment.` }],
      advice: `The lights skip ${by} and are together with the band again.`,
    },
    inside && {
      id: 'ahead',
      title: `Press ${slot} when the lights are ahead`,
      setup: `The band is slower than the recording, so the lights are ${by} ahead.`,
      from,
      lead: byMs,
      presses: [{ at: cue, button: slot }],
      rows: [
        { at: cue - byMs, what: `The lights reach ${slot} too soon.` },
        { at: cue, what: `Press ${slot} on its moment.` },
      ],
      advice: `The props have shown ${by} of this already. They go back and start it again, together with the band.`,
    },
    inside && {
      id: 'early',
      title: `Press ${slot} too early`,
      setup: 'The lights are together with the band.',
      from,
      lead: 0,
      presses: [
        { at: cue - byMs, button: slot },
        { at: cue, button: slot },
      ],
      rows: [
        { at: cue - byMs, what: `Press ${slot} ${by} too soon.` },
        { at: cue, what: `Press ${slot} again on its moment.` },
      ],
      advice: 'The audience sees the change early. A second press on the moment puts the lights right.',
    },
    {
      id: 'twice',
      title: `Press ${slot} twice`,
      setup: 'The lights are together with the band.',
      from,
      lead: 0,
      presses: [
        { at: cue, button: slot },
        { at: cue + 1000, button: slot },
      ],
      rows: [
        { at: cue, what: `Press ${slot} on its moment.` },
        { at: cue + 1000, what: `Press ${slot} again a second later.` },
      ],
      advice:
        'The second press starts the cue again and leaves the lights a second behind. A double press within a fifth of a second counts once.',
    },
    !!other && {
      id: 'wrong',
      title: `Press ${other.s} instead of ${slot}`,
      setup: 'The lights are together with the band.',
      from,
      lead: 0,
      presses: [
        { at: cue, button: other.s },
        { at: cue + 3000, button: slot },
      ],
      rows: [
        { at: cue, what: `Press ${other.s} by mistake.` },
        { at: cue + 3000, what: `Press ${slot} 3 s later.` },
      ],
      advice: `Pressing ${slot} brings the right lights back, 3 s behind the band. The next cue on its moment puts them right.`,
    },
    {
      id: 'stop',
      title: 'Press Stop during the show',
      setup: 'The lights are together with the band.',
      from,
      lead: 0,
      presses: [
        { at: cue + 5000, button: 'stop' },
        { at: cue + 8000, button: 'play' },
        { at: cue + 10000, button: slot },
      ],
      rows: [
        { at: cue + 5000, what: 'Press Stop.' },
        { at: cue + 8000, what: 'Press Play/Pause.' },
        { at: cue + 10000, what: `Press ${slot}.` },
      ],
      advice:
        'Stop is the way to turn every prop dark. Play/Pause then starts the show from the beginning. To rejoin, wait for the next cue and press that.',
    },
    {
      id: 'pause',
      title: 'Press Play/Pause by mistake',
      setup: 'The lights are together with the band.',
      from,
      lead: 0,
      presses: [
        { at: cue + 5000, button: 'play' },
        { at: cue + 8000, button: 'play' },
      ],
      rows: [
        { at: cue + 5000, what: 'Press Play/Pause.' },
        { at: cue + 8000, what: 'Press it again 3 s later.' },
      ],
      advice:
        'Every prop is dark while paused, then carries on 3 s behind the band. Press the next cue on its moment.',
    },
    inside && {
      id: 'lost',
      title: `One prop loses the remote around ${slot}`,
      setup: `The lights are ${by} behind. One prop hears nothing from 5 s before ${slot} until 10 s after it.`,
      from,
      lead: -byMs,
      deaf: [cue - 5000, cue + 10000],
      presses: [{ at: cue, button: slot }],
      rows: [
        { at: cue, what: `Press ${slot} on its moment.` },
        { at: cue, what: 'The prop that hears nothing.', deaf: true },
        { at: cue + 10000, what: 'That prop hears the remote again.', deaf: true },
      ],
      advice: 'The prop plays on by itself, uncorrected. It joins the others in the middle of the current look.',
    },
    {
      id: 'lostStop',
      title: 'One prop misses Stop',
      setup: `The lights are together with the band. One prop hears nothing from 1 s to 20 s after ${slot}.`,
      from,
      lead: 0,
      deaf: [cue + 1000, cue + 20000],
      presses: [{ at: cue + 5000, button: 'stop' }],
      rows: [
        { at: cue + 5000, what: 'Press Stop.' },
        { at: cue + 5000, what: 'The prop that hears nothing.', deaf: true },
        { at: cue + 20000, what: 'That prop hears the remote again.', deaf: true },
      ],
      advice: 'It stays lit until it hears the remote or its own show ends. Keep the remote on and move closer.',
    },
    {
      id: 'end',
      title: `Press ${slot} after the show`,
      setup: 'The lights are together with the band and nearly over.',
      from: Math.max(0, endMs - 5000),
      lead: 0,
      presses: [{ at: endMs + 5000, button: slot }],
      rows: [
        { at: endMs + 1000, what: 'The last clip is over.' },
        { at: endMs + 5000, what: `Press ${slot}.` },
      ],
      advice:
        'Any cue starts the lights again from its own time. Press Stop after the show and put the remote away.',
    },
  ];
  return list.filter((s) => s !== false);
}

/** How far the lights are from the band, in words. */
export function leadText(ms: number) {
  if (Math.abs(ms) < 50) return 'Together';
  const s = +(Math.abs(ms) / 1000).toFixed(1);
  return `${s < 60 ? s + ' s' : exactTime(Math.round(s) * 1000).replace(/\.0+$/, '')} ${ms > 0 ? 'ahead' : 'behind'}`;
}

/** Names what the props show at one time, or null when no prop is lit. */
export function lookNamer(show: Show) {
  const tm = tempoMapOf(show.tempo);
  const passages = passagesOf(show);
  return (ms: number): string | null => {
    const frame = buildFrameContext(show, tm, ms);
    const clips = new Set(show.performers.filter((p) => p.propId != null).map((p) => activeClip(frame, p.id)));
    const looks = [...new Set([...clips].flatMap((c) => (c ? [clipLooks(c)] : [])))];
    if (!looks.length) return null;
    const beat = tm.msToBeat(ms) + 1e-6;
    const passage = passages.filter((p) => beat >= p.start && beat < p.end).at(-1);
    return (passage ? passage.label + ' · ' : '') + looks.join(' / ');
  };
}

export interface ScenarioRow {
  at: number;
  what: string;
  /** The remote before and after. Null for a row about a prop that cannot hear it. */
  display: { before: [string, string]; after: [string, string] } | null;
  showMs: number;
  lit: boolean;
  looks: string;
  /** Lights ahead of the band, while they are lit. */
  lead: number | null;
}
export function playScenario(s: Scenario, cues: CueTimes, endMs: number, name: ReturnType<typeof lookNamer>) {
  const { remoteAt, propAt } = follow(s, cues);
  return s.rows.map(({ at, what, deaf }): ScenarioRow => {
    // By now the next update has reached every prop in range.
    const prop = propAt(at + UPDATE_MS, deaf);
    const lit = isLit(prop, endMs);
    const showMs = Math.max(0, prop.playing ? prop.showMs - UPDATE_MS : prop.showMs);
    return {
      at,
      what,
      display: deaf ? null : { before: remoteDisplay(remoteAt(at - 1)), after: remoteDisplay(remoteAt(at)) },
      showMs,
      lit,
      looks: (lit && name(showMs)) || 'Dark',
      lead: lit ? showMs - at : null,
    };
  });
}

/** When the last clip ends for any prop. Zero without lighting. */
export const lightingEnd = (result: CompileResult) =>
  result.wire.events.reduce((ms, e) => Math.max(ms, e.startMs + e.durationMs), 0);

/** The rules an operator needs, as printed on the run sheet. */
export const remoteRules = [
  'One press starts the show. After that nothing has to be pressed. If you miss a cue, the lights carry on.',
  'A cue button jumps to its time and plays from there. It does this every time, so press it once, on the moment you hear.',
  'If the lights drift from the band, wait for the next cue and press it on its moment.',
  'Play/Pause turns every prop dark. Pressing it again carries on from the same place, which is now behind the band.',
  'Stop turns every prop dark and goes back to the beginning. To rejoin the band, press a cue, not Play/Pause.',
  'A prop that loses the remote plays on by itself and does not hear Stop. It follows again when it hears the remote.',
  'The remote keeps counting after the last light. Press Stop when the show is over.',
];
/** The remote counts in seconds. */
export const remoteSeconds = (ms: number) => remoteDisplay({ ...idleRemote, clockMs: ms })[1];
