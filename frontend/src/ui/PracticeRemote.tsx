import { useEffect, useMemo, useRef, useState } from 'react';
import { Play, Square } from 'lucide-react';
import { CUE_SLOTS, type CueSlot } from '../core/model';
import { exactTime } from '../core/music';
import {
  advance,
  hear,
  idleRemote,
  isLit,
  leadText,
  lightingEnd,
  lookNamer,
  playScenario,
  press,
  remoteDisplay,
  scenarios,
  type Button,
  type PropState,
  type RemoteState,
} from '../core/remote';
import { tempoMapOf } from '../core/tempo';
import { startClock, type Clock } from '../state/audio';
import { setPlaying } from '../state/commands';
import { compiled, useEditor } from '../state/store';
import { Num } from './kit';
import { PropLights } from './PropLights';
import { dialog } from './session';
import './remote.css';

const names: Record<Button, string> = { A: 'A', B: 'B', C: 'C', D: 'D', play: 'Play/Pause', stop: 'Stop' };

function useRemoteShow() {
  const show = useEditor((s) => s.committedShow);
  return useMemo(() => {
    const result = compiled(show);
    const { cues } = result.wire;
    return {
      show,
      cues,
      end: lightingEnd(result),
      name: lookNamer(show),
      slots: CUE_SLOTS.filter((_, i) => cues[i] != null),
      label: (slot: CueSlot) => show.marks.find((m) => m.id === show.cues[slot])?.label ?? '',
      timeOf: (slot: CueSlot) => cues[CUE_SLOTS.indexOf(slot)]!,
    };
  }, [show]);
}
type RemoteShow = ReturnType<typeof useRemoteShow>;

function WhatIf({ of }: { of: RemoteShow }) {
  const { cues, end, slots, timeOf } = of;
  const [slot, setSlot] = useState<CueSlot>(slots.find((s) => timeOf(s) >= 10000) ?? slots[0]!);
  const [by, setBy] = useState(2);
  const [wanted, choose] = useState('behind');
  const list = scenarios(cues, end, slots.includes(slot) ? slot : slots[0]!, by * 1000);
  const scenario = list.find((s) => s.id === wanted) ?? list[0]!;
  return (
    <div className="whatIf">
      <div>
        <div className="inline">
          <label>
            Cue
            <select value={slot} onChange={(e) => setSlot(e.target.value as CueSlot)}>
              {slots.map((s) => (
                <option key={s} value={s}>
                  {s} · {of.label(s)}
                </option>
              ))}
            </select>
          </label>
          <label>
            Off by
            <Num label="Off by" value={by} min={0.5} max={8} step={0.5} unit="s" onValue={setBy} />
          </label>
        </div>
        <ul>
          {list.map((s) => (
            <li key={s.id}>
              <button
                className={s === scenario ? 'active' : ''}
                aria-pressed={s === scenario}
                onClick={() => choose(s.id)}
              >
                {s.title}
              </button>
            </li>
          ))}
        </ul>
      </div>
      <div aria-live="polite">
        <h3>{scenario.title}</h3>
        <p>{scenario.setup}</p>
        <table>
          <thead>
            <tr>
              <th>Band is at</th>
              <th>What happens</th>
              <th>Remote shows</th>
              <th>Props show</th>
              <th>Lights and band</th>
            </tr>
          </thead>
          <tbody>
            {playScenario(scenario, cues, end, of.name).map((r, i) => (
              <tr key={i}>
                <td>{exactTime(r.at)}</td>
                <td>{r.what}</td>
                <td>
                  {r.display && (
                    <>
                      <small>{r.display.before.join(' · ')}</small>
                      <b>{r.display.after.join(' · ')}</b>
                    </>
                  )}
                </td>
                <td>{r.looks}</td>
                <td className={r.lead !== null && Math.abs(r.lead) >= 50 ? 'warning' : ''}>
                  {r.lead === null ? '' : leadText(r.lead)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <p>
          <b>{scenario.advice}</b>
        </p>
      </div>
    </div>
  );
}

interface Live {
  band: number;
  remote: RemoteState;
  near: PropState;
  far: PropState;
}
function TryIt({ of }: { of: RemoteShow }) {
  const { show, cues, end, slots, name, timeOf } = of;
  const length = tempoMapOf(show.tempo).beatToMs(show.lengthBeats);
  const [from, setFrom] = useState<CueSlot | 'start'>(slots.find((s) => timeOf(s) >= 10000) ?? 'start');
  const [lead, setLead] = useState(-2);
  const [deaf, setDeaf] = useState(false);
  const [live, setLive] = useState<Live | null>(null);
  const [log, setLog] = useState<string[]>([]);
  const performer = show.performers.findIndex((p) => p.propId != null && p.profileId);
  // The clock keeps running between paints, so the newest state lives outside React.
  const now = useRef<Live | null>(null);
  const clock = useRef<Clock | null>(null);
  const cut = useRef(deaf);
  cut.current = deaf;

  function stop() {
    clock.current?.stop();
    clock.current = null;
    now.current = null;
    setLive(null);
  }
  useEffect(() => stop, [show]);
  /** Brings everything to where the band is, as the sketches would. */
  function step(update: boolean) {
    const s = now.current;
    if (!s || !clock.current) return null;
    const band = clock.current.now();
    const passed = band - s.band;
    const remote = advance(s.remote, passed);
    const count = (p: PropState) => (p.playing ? { ...p, showMs: p.showMs + passed } : p);
    now.current = {
      band,
      remote,
      near: update ? hear(remote) : count(s.near),
      far: update && !cut.current ? hear(remote) : count(s.far),
    };
    return now.current;
  }
  useEffect(() => {
    if (!live) return;
    // A tenth of a second is also how often the remote sends its clock.
    const timer = setInterval(() => {
      const s = step(true);
      if (s && s.band >= length) stop();
      else setLive(s);
    }, 100);
    return () => clearInterval(timer);
  }, [!live, length]);

  function begin() {
    setPlaying(false);
    const at = from === 'start' ? 0 : Math.max(0, timeOf(from) - 10000);
    const remote: RemoteState =
      from === 'start' ? idleRemote : { ...idleRemote, playing: true, clockMs: Math.max(0, at + lead * 1000) };
    clock.current = startClock(at);
    now.current = { band: at, remote, near: hear(remote), far: hear(remote) };
    setLog([]);
    setLive(now.current);
  }
  function push(button: Button) {
    const s = step(false);
    if (!s) return;
    const remote = press(s.remote, button, s.band, cues);
    const line = exactTime(s.band) + ' · ' + names[button];
    let result = 'The lights went dark.';
    if (remote === s.remote) result = 'Too soon after the last press, so it did not count.';
    else if (remote.playing) {
      const moved = remote.clockMs - s.remote.clockMs;
      const now = leadText(remote.clockMs - s.band).toLowerCase();
      result = !s.remote.playing
        ? `The lights started. They are ${now === 'together' ? 'together with the band' : now}.`
        : Math.abs(moved) < 1
          ? 'Nothing changed.'
          : `The lights jumped ${+(Math.abs(moved) / 1000).toFixed(1)} s ${moved > 0 ? 'forward' : 'back'}. They are ${now === 'together' ? 'together with the band' : now}.`;
    }
    now.current = { ...s, remote, near: hear(remote), far: cut.current ? s.far : hear(remote) };
    setLive(now.current);
    setLog((l) => [line + '. ' + result, ...l].slice(0, 30));
  }
  const showing = (p: PropState) => (isLit(p, end) ? (name(p.showMs) ?? 'Dark') : 'Dark');
  const drift = live && live.remote.playing ? live.remote.clockMs - live.band : null;
  return (
    <div className="tryIt">
      <div className="inline">
        <label>
          Begin
          <select value={from} disabled={!!live} onChange={(e) => setFrom(e.target.value as CueSlot | 'start')}>
            <option value="start">At the start, nothing pressed yet</option>
            {slots
              .filter((s) => timeOf(s) >= 1000)
              .map((s) => (
                <option key={s} value={s}>
                  10 s before {s} · {of.label(s)}
                </option>
              ))}
          </select>
        </label>
        <label>
          Lights are
          <select
            value={from === 'start' ? 0 : lead}
            disabled={!!live || from === 'start'}
            onChange={(e) => setLead(+e.target.value)}
          >
            <option value={-2}>2 s behind the band</option>
            <option value={0}>together with the band</option>
            <option value={2}>2 s ahead of the band</option>
          </select>
        </label>
        <button className="primary" onClick={live ? stop : begin}>
          {live ? <Square /> : <Play />}
          {live ? 'End practice' : 'Begin'}
        </button>
      </div>
      <div className="remoteBench">
        <div className="remoteBox" role="group" aria-label="Remote">
          <pre aria-label="Remote display">{(live ? remoteDisplay(live.remote) : ['', '']).join('\n') || ' '}</pre>
          <div className="remoteCues">
            {CUE_SLOTS.map((s) => (
              <button
                key={s}
                disabled={!live}
                title={of.label(s) || 'Not used in this show'}
                onPointerDown={() => push(s)}
                onKeyDown={(e) => !e.repeat && (e.key === 'Enter' || e.key === ' ') && push(s)}
              >
                {s}
              </button>
            ))}
          </div>
          <div className="remoteCues two">
            {(['play', 'stop'] as const).map((b) => (
              <button
                key={b}
                disabled={!live}
                onPointerDown={() => push(b)}
                onKeyDown={(e) => !e.repeat && (e.key === 'Enter' || e.key === ' ') && push(b)}
              >
                {names[b]}
              </button>
            ))}
          </div>
        </div>
        <div className="bandAt">
          <h4>The band</h4>
          <b>{live ? exactTime(live.band).replace(/\d\d$/, '') : '–'}</b>
          <p>{live ? (name(live.band) ?? 'Dark') : 'Press Begin. You hear the recording if one is attached.'}</p>
          <p className={drift !== null && Math.abs(drift) >= 300 ? 'warning' : ''}>
            {live && (drift === null ? 'The lights are not running.' : 'Lights: ' + leadText(drift).toLowerCase())}
          </p>
        </div>
        <ol className="pressLog" aria-live="polite">
          {log.map((l, i) => (
            <li key={log.length - i}>{l}</li>
          ))}
        </ol>
      </div>
      {performer >= 0 && (
        <div className="practiceProps">
          <figure>
            <PropLights
              show={show}
              performer={performer}
              ms={live && isLit(live.near, end) ? live.near.showMs : null}
              label="Prop that hears the remote"
            />
            <figcaption>
              <b>Hears the remote</b> {live && showing(live.near)}
            </figcaption>
          </figure>
          <figure>
            <PropLights
              show={show}
              performer={performer}
              ms={live && isLit(live.far, end) ? live.far.showMs : null}
              label="Prop that can lose the remote"
            />
            <figcaption>
              <label className="inline">
                <input type="checkbox" checked={deaf} onChange={(e) => setDeaf(e.target.checked)} />
                <b>Cannot hear the remote</b>
              </label>{' '}
              {live && showing(live.far)}
            </figcaption>
          </figure>
        </div>
      )}
    </div>
  );
}

export function PracticeRemote() {
  const of = useRemoteShow();
  const [live, setLive] = useState(false);
  if (!of.slots.length || !of.end)
    return (
      <>
        <p>
          {of.end
            ? 'No remote button is assigned yet. Choose a rehearsal mark for A, B, C or D in Show settings.'
            : 'This show has no lighting that receivers can play yet.'}
        </p>
        <button className="soft" onClick={() => dialog(of.end ? 'project' : 'export')}>
          {of.end ? 'Show settings' : 'See why'}
        </button>
      </>
    );
  return (
    <div className="practice">
      <p>
        This follows the PicoLume remote and receiver programs. No radio is used and no prop changes. Radio range
        and your own reaction time are only known from a rehearsal.
      </p>
      <div className="inline" role="group" aria-label="Practice view">
        <button className={live ? '' : 'active'} aria-pressed={!live} onClick={() => setLive(false)}>
          What happens if…
        </button>
        <button className={live ? 'active' : ''} aria-pressed={live} onClick={() => setLive(true)}>
          Try the buttons
        </button>
      </div>
      {live ? <TryIt of={of} /> : <WhatIf of={of} />}
    </div>
  );
}
