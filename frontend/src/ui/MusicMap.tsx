import { useMemo, useRef, useState } from 'react';
import { Check, Crosshair, Flag, Headphones, Music, Pause, Play, Plus, Timer, Trash2, X } from 'lucide-react';
import { bpmFromTaps } from '../core/audio';
import { newId } from '../core/ids';
import { findLandmarks, landmarkNames, nearestSound, openLandmarks, type Landmark } from '../core/landmarks';
import type { Moment, Phrase, Show } from '../core/model';
import {
  MAX_REJECTED,
  addMoment,
  addPhrase,
  exactTime,
  keepMoment,
  mapFor,
  momentBeat,
  momentKinds,
  momentRecordingMs,
  momentShowMs,
  needsCheck,
  offsetOf,
  phraseRoles,
  recordingChange,
  tempoToReach,
  useRecording as adoptRecording,
} from '../core/music';
import { estimateBpm } from '../core/pulse';
import { formatPosition, tempoMapOf } from '../core/tempo';
import { setClicks, useAudio } from '../state/audio';
import * as cmd from '../state/commands';
import { edit, toast, useEditor } from '../state/store';
import { changeTiming } from '../state/timing';
import { Btn, Num } from './kit';
import { MusicWave } from './MusicWave';
import { beat, time } from './session';
import './music.css';

const now = () => useEditor.getState().playheadMs;
function attempt(action: () => void) {
  try {
    action();
  } catch (e) {
    toast((e as Error).message, 'error');
  }
}
/** Plays a short lead-in, the moment and what follows. */
function listen(ms: number) {
  cmd.setPlaying(false);
  cmd.seekMs(ms - 2000);
  const { show } = useEditor.getState();
  cmd.setPlaying(true, Math.min(show.lengthBeats, tempoMapOf(show.tempo).msToBeat(Math.max(0, ms) + 1500)));
}

function RowName({ label, value, onValue }: { label: string; value: string; onValue: (v: string) => void }) {
  return (
    <input
      key={value}
      aria-label={label}
      defaultValue={value}
      maxLength={60}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur();
      }}
      onBlur={(e) => {
        const name = e.target.value.trim();
        if (!name) e.target.value = value;
        else if (name !== value) onValue(name);
      }}
    />
  );
}
function Position() {
  const ms = useEditor((s) => s.playheadMs);
  const show = useEditor((s) => s.show);
  const tm = tempoMapOf(show.tempo);
  return (
    <span className="musicNow">
      <b>{exactTime(ms + offsetOf(show))}</b> in the recording · {formatPosition(tm.position(tm.msToBeat(ms)))}
    </span>
  );
}

export function MusicMap() {
  const show = useEditor((s) => s.show);
  const playing = useEditor((s) => s.playing);
  const { peaks, status, error, recording, clicks } = useAudio();
  const [more, sensitive] = useState(false);
  const found = useMemo(() => (peaks ? findLandmarks(peaks, more) : []), [peaks, more]);
  const open = useMemo(
    () => (recording ? openLandmarks(show, found, recording.id) : []),
    [show, found, recording],
  );
  const audio = show.audio;
  const map = show.music;
  const replaced = recordingChange(map, recording);
  const add = (moment: Omit<Moment, 'id'>) =>
    attempt(() => edit('Mark ' + moment.label, (d) => addMoment(d, recording, { id: newId('hit'), ...moment })));
  function mark() {
    const at = now() + offsetOf(show);
    if (at < 0) return toast('The music has not started here');
    add({ label: 'Hit ' + ((map?.moments.length ?? 0) + 1), kind: 'hit', keeps: 'time', at: Math.round(at) });
  }
  return (
    <div className="musicMap">
      <div className="musicMain">
        <MusicWave show={show} open={open} whole />
        <MusicWave show={show} open={open} />
        <div className="inline musicTransport">
          <Btn className="play" title={playing ? 'Pause the music' : 'Play the music'} onClick={cmd.togglePlay}>
            {playing ? <Pause fill="currentColor" /> : <Play fill="currentColor" />}
          </Btn>
          <Position />
          <div className="grow" />
          <button aria-pressed={clicks} className={clicks ? 'active' : ''} onClick={() => setClicks(!clicks)}>
            <Timer />
            Count clicks
          </button>
          <button className="primary" onClick={mark}>
            <Flag />
            Mark a hit here
          </button>
        </div>
        {!audio && <p>There is no recording. You can plan by counts, but nothing here has been checked by ear.</p>}
        <Moments show={show} />
        <Phrases show={show} />
      </div>
      <div className="musicSide">
        <section aria-label="Recording">
          <h4>Recording</h4>
          <b>{audio?.name ?? 'No music loaded'}</b>
          <p>
            {error ??
              (peaks ? time(peaks.durationMs) : status === 'loading' ? 'Decoding…' : 'Choose a local audio file.')}
          </p>
          {replaced && (
            <div className="saveForm" role="group" aria-label="New recording">
              <p className="warning">
                {replaced.from
                  ? 'This map was made from ' +
                    replaced.from.name +
                    (Math.abs(replaced.longerMs) < 50
                      ? '. This recording is the same length.'
                      : '. This recording is ' +
                        +(Math.abs(replaced.longerMs) / 1000).toFixed(3) +
                        ' s ' +
                        (replaced.longerMs > 0 ? 'longer.' : 'shorter.'))
                  : 'This map was made without a recording.'}
              </p>
              <button
                className="soft"
                onClick={() => edit('Keep the music map', (d) => adoptRecording(d, recording!, true))}
              >
                Same performance · keep every answer
              </button>
              <button
                className="soft"
                onClick={() => edit('Check the music map', (d) => adoptRecording(d, recording!, false))}
              >
                Different · check each one
              </button>
            </div>
          )}
          <div className="inline">
            <button className="soft" onClick={cmd.importMusic}>
              <Music />
              {audio ? 'Replace' : 'Add music'}
            </button>
            {audio && (
              <>
                <button className="soft" disabled={!peaks} onClick={() => cmd.fitLengthToMusic(peaks!.durationMs)}>
                  Fit show to music
                </button>
                <button onClick={cmd.removeMusic}>Remove</button>
              </>
            )}
          </div>
        </section>
        {audio && <BeatOne />}
        <Tempo />
        <section aria-label="Suggestions">
          <div className="between">
            <h4>Suggested moments</h4>
            {peaks && (
              <button aria-pressed={more} className={more ? 'active' : ''} onClick={() => sensitive(!more)}>
                Find more
              </button>
            )}
          </div>
          <p>
            {peaks
              ? 'These are changes in loudness. Studio cannot tell a downbeat or a phrase, so listen to each one.'
              : 'Load the recording to look for changes in loudness.'}
          </p>
          <ul className="suggestions">
            {open.map((l) => (
              <Suggestion key={l.ms} landmark={l} add={add} />
            ))}
          </ul>
          {peaks && !open.length && <p>Nothing left to answer.</p>}
          <Rejected show={show} />
        </section>
      </div>
    </div>
  );
}

function Suggestion({ landmark: l, add }: { landmark: Landmark; add: (m: Omit<Moment, 'id'>) => void }) {
  const show = useEditor((s) => s.show);
  const recording = useAudio((s) => s.recording);
  const name = landmarkNames[l.why];
  const kind = {
    begins: 'start',
    louder: 'hit',
    returns: 'start',
    quieter: 'release',
    silence: 'release',
    ends: 'end',
  } as const;
  return (
    <li>
      <button
        onClick={() => listen(l.ms - offsetOf(show))}
        aria-label={'Listen to ' + name + ' at ' + exactTime(l.ms)}
      >
        <Headphones />
        {exactTime(l.ms)}
      </button>
      <span>{name}</span>
      <Btn
        title={'Keep ' + name + ' at ' + exactTime(l.ms)}
        onClick={() => add({ label: name, kind: kind[l.why], keeps: 'time', at: l.ms, suggested: true })}
      >
        <Check />
      </Btn>
      <Btn
        title={'Reject ' + name + ' at ' + exactTime(l.ms)}
        onClick={() =>
          attempt(() =>
            edit('Reject a suggestion', (d) => {
              const map = mapFor(d, recording);
              if (map.rejected.length >= MAX_REJECTED)
                throw Error('Too many rejected suggestions to keep another.');
              map.rejected.push({ at: l.ms, ...(recording && { recording: recording.id }) });
            }),
          )
        }
      >
        <X />
      </Btn>
    </li>
  );
}
function Rejected({ show }: { show: Show }) {
  const rejected = show.music?.rejected ?? [];
  if (!rejected.length) return null;
  return (
    <details>
      <summary>
        {rejected.length} rejected. {rejected.length === 1 ? 'It stays' : 'They stay'} rejected when you change the
        tempo or look again.
      </summary>
      <ul className="suggestions">
        {rejected.map((r, i) => (
          <li key={i}>
            <button onClick={() => listen(r.at - offsetOf(show))}>
              <Headphones />
              {exactTime(r.at)}
            </button>
            <span />
            <button onClick={() => edit('Allow a suggestion', (d) => void d.music!.rejected.splice(i, 1))}>
              Suggest again
            </button>
          </li>
        ))}
      </ul>
    </details>
  );
}

function BeatOne() {
  const offset = useEditor((s) => s.show.audio!.offsetMs);
  return (
    <section aria-label="Beat one">
      <h4>Beat one</h4>
      <label>
        First beat in audio
        <Num
          label="Music offset"
          unit="ms"
          min={-9999999}
          max={9999999}
          value={offset}
          onValue={cmd.setMusicOffset}
        />
      </label>
      <p>Turn on Count clicks to check it. A negative number delays the music.</p>
      <button className="soft" onClick={cmd.setBeatOneAtPlayhead}>
        <Crosshair />
        Beat one is at the playhead
      </button>
    </section>
  );
}

function Tempo() {
  const show = useEditor((s) => s.show);
  const peaks = useAudio((s) => s.peaks);
  const estimate = useMemo(() => (peaks ? estimateBpm(peaks) : null), [peaks]);
  const taps = useRef<number[]>([]);
  const [bpm, setBpm] = useState<number | null>(null);
  const [measure, setMeasure] = useState(9);
  const [count, setCount] = useState(1);
  const tm = tempoMapOf(show.tempo);
  function land() {
    attempt(() => {
      const at = now();
      const { index, bpm } = tempoToReach(show, tm.beatOf(measure, count), at);
      changeTiming({
        label: 'Fit tempo',
        recipe: (d) => void (d.tempo[index]!.bpm = bpm),
        done: () => {
          cmd.seekMs(at);
          toast('Set to ' + bpm.toFixed(2) + ' BPM so measure ' + measure + ' lands here');
        },
      });
    });
  }
  return (
    <section aria-label="Tempo">
      <h4>Tempo</h4>
      <p>
        {show.tempo.length === 1
          ? +show.tempo[0]!.bpm.toFixed(2) + ' BPM throughout. '
          : show.tempo.length + ' tempo sections. '}
        Add or edit sections in Show settings.
      </p>
      <div className="inline landing">
        <label>
          Measure
          <Num label="Heard measure" min={1} max={9999} value={measure} onValue={setMeasure} />
        </label>
        <label>
          Count
          <Num label="Heard count" min={1} max={32} value={count} onValue={setCount} />
        </label>
        <button className="soft" onClick={land}>
          <Crosshair />
          Lands here
        </button>
      </div>
      <p>Changes only the tempo section before it. Check a third point afterward for drift.</p>
      <div className="inline">
        <button
          className="soft"
          onClick={() => {
            const t = performance.now();
            if (t - (taps.current.at(-1) ?? 0) > 2000) taps.current = [];
            taps.current.push(t);
            setBpm(bpmFromTaps(taps.current));
          }}
        >
          <Timer />
          Tap tempo
        </button>
        {bpm ? (
          <button onClick={() => cmd.setTempoAt(beat(), bpm)}>Apply {bpm} BPM</button>
        ) : (
          <p>Tap at least four times</p>
        )}
      </div>
      {estimate && (
        <>
          <p>Estimated from the first {Math.min(90, Math.round(peaks!.durationMs / 1000))} seconds:</p>
          <div className="inline">
            {[0.5, 1, 2].map((n) => (
              <button
                className={n === 1 ? 'soft accent' : 'soft'}
                key={n}
                onClick={() => cmd.setTempoAt(beat(), estimate * n)}
              >
                Use {+(estimate * n).toFixed(1)} BPM
              </button>
            ))}
          </div>
        </>
      )}
    </section>
  );
}

function Moments({ show }: { show: Show }) {
  const { peaks, recording } = useAudio();
  const map = show.music;
  const moments = [...(map?.moments ?? [])].sort((a, b) => momentShowMs(show, a) - momentShowMs(show, b));
  const change = (id: string, label: string, recipe: (m: Moment, d: Show) => void) =>
    edit(label, (d) => {
      const m = d.music!.moments.find((m) => m.id === id)!;
      recipe(m, d);
      if (recording && recording.id === d.music!.recording?.id) m.recording = recording.id;
    });
  return (
    <section aria-label="Moments">
      <h4>Moments</h4>
      {!moments.length && <p>Play the music and mark the points that have to be right.</p>}
      {moments.map((m) => {
        const heard = momentRecordingMs(show, m);
        const sound = peaks && nearestSound(peaks, heard);
        const place = tempoMapOf(show.tempo).position(momentBeat(show, m));
        const old = needsCheck(map!, m);
        const shift = sound === null ? 0 : sound - heard;
        return (
          <div key={m.id} className="momentRow" role="group" aria-label={m.label}>
            <Btn title={'Listen to ' + m.label} onClick={() => listen(heard - offsetOf(show))}>
              <Headphones />
            </Btn>
            <RowName
              label="Moment name"
              value={m.label}
              onValue={(label) => change(m.id, 'Rename moment', (m) => void (m.label = label))}
            />
            <select
              aria-label="Kind of moment"
              value={m.kind}
              onChange={(e) =>
                change(m.id, 'Change moment', (m) => void (m.kind = e.target.value as Moment['kind']))
              }
            >
              {Object.entries(momentKinds).map(([value, name]) => (
                <option key={value} value={value}>
                  {name}
                </option>
              ))}
            </select>
            <select
              aria-label="What it keeps"
              value={m.keeps}
              onChange={(e) =>
                change(m.id, 'Change what ' + m.label + ' keeps', (_, d) =>
                  keepMoment(d, m.id, e.target.value as Moment['keeps']),
                )
              }
            >
              <option value="time">Keeps its time</option>
              <option value="count">Keeps its count</option>
            </select>
            {m.keeps === 'time' ? (
              <Num
                label="Recording time"
                unit="s"
                step={0.001}
                value={m.at / 1000}
                onValue={(s) => change(m.id, 'Move ' + m.label, (m) => void (m.at = Math.round(s * 1000)))}
              />
            ) : (
              <Num
                label="Moment beat"
                unit="beat"
                step={0.25}
                max={show.lengthBeats}
                value={m.at}
                onValue={(b) => change(m.id, 'Move ' + m.label, (m) => void (m.at = b))}
              />
            )}
            <Btn
              title={'Delete ' + m.label}
              onClick={() =>
                edit('Delete ' + m.label, (d) => {
                  d.music!.moments = d.music!.moments.filter((x) => x.id !== m.id);
                })
              }
            >
              <Trash2 />
            </Btn>
            <small>
              {exactTime(heard)} · {momentShowMs(show, m) < 0 ? 'before beat one' : formatPosition(place)}
            </small>
            {Math.abs(shift) >= 10 && (
              <button
                onClick={() =>
                  change(m.id, 'Move ' + m.label + ' to the sound', (m, d) => {
                    m.at = m.keeps === 'time' ? sound! : tempoMapOf(d.tempo).msToBeat(sound! - offsetOf(d));
                  })
                }
              >
                Move to the sound {Math.abs(Math.round(shift))} ms {shift > 0 ? 'later' : 'earlier'}
              </button>
            )}
            {old && (
              <button className="warning" onClick={() => change(m.id, 'Confirm ' + m.label, () => {})}>
                Not checked with this recording · Still right
              </button>
            )}
          </div>
        );
      })}
    </section>
  );
}

function Phrases({ show }: { show: Show }) {
  const recording = useAudio((s) => s.recording);
  const tm = tempoMapOf(show.tempo);
  const phrases = show.music?.phrases ?? [];
  const change = (id: string, label: string, recipe: (p: Phrase) => void) =>
    attempt(() =>
      edit(label, (d) => {
        const p = d.music!.phrases.find((p) => p.id === id)!;
        recipe(p);
        if (p.end <= p.start) throw Error('A phrase has to end after it starts.');
        d.music!.phrases.sort((a, b) => a.start - b.start);
      }),
    );
  function start() {
    const from = Math.min(tm.beatOf(tm.position(beat() + 1e-6).measure), show.lengthBeats - 1);
    const meter = tm.position(from).beatsPerMeasure;
    attempt(() =>
      edit('Add phrase', (d) =>
        addPhrase(d, recording, {
          id: newId('phrase'),
          label: 'Phrase ' + (phrases.length + 1),
          start: Math.max(0, from),
          end: Math.min(show.lengthBeats, from + meter * 8),
        }),
      ),
    );
  }
  return (
    <section aria-label="Phrases">
      <div className="between">
        <h4>Phrases</h4>
        <button onClick={start}>
          <Plus />
          Starts at this measure
        </button>
      </div>
      <p>A phrase is a number of counts. It always follows its beats.</p>
      {phrases.map((p) => (
        <div key={p.id} className="momentRow" role="group" aria-label={p.label}>
          <Btn
            title={'Loop ' + p.label}
            onClick={() => {
              useEditor.setState({ loop: { on: true, startBeat: p.start, endBeat: p.end } });
              cmd.setPlaying(false);
              cmd.seekBeat(p.start);
              cmd.setPlaying(true);
            }}
          >
            <Headphones />
          </Btn>
          <RowName
            label="Phrase name"
            value={p.label}
            onValue={(label) => change(p.id, 'Rename phrase', (p) => void (p.label = label))}
          />
          <select
            aria-label="What the phrase does"
            value={p.role ?? ''}
            onChange={(e) =>
              change(p.id, 'Change phrase', (p) => {
                if (e.target.value) p.role = e.target.value;
                else delete p.role;
              })
            }
          >
            <option value="">No role</option>
            {phraseRoles.map((r) => (
              <option key={r}>{r}</option>
            ))}
          </select>
          <Num
            label="Phrase start"
            unit="beat"
            step={0.25}
            max={show.lengthBeats}
            value={p.start}
            onValue={(b) => change(p.id, 'Move phrase start', (p) => void (p.start = b))}
          />
          <Num
            label="Phrase end"
            unit="end"
            step={0.25}
            max={show.lengthBeats}
            value={p.end}
            onValue={(b) => change(p.id, 'Move phrase end', (p) => void (p.end = b))}
          />
          <Btn
            title={'Delete ' + p.label}
            onClick={() =>
              edit('Delete ' + p.label, (d) => {
                d.music!.phrases = d.music!.phrases.filter((x) => x.id !== p.id);
              })
            }
          >
            <Trash2 />
          </Btn>
          <small>
            {+(p.end - p.start).toFixed(2)} counts · {exactTime(tm.beatToMs(p.start) + offsetOf(show))} to{' '}
            {exactTime(tm.beatToMs(p.end) + offsetOf(show))}
          </small>
          <button onClick={() => change(p.id, 'End ' + p.label, (p) => void (p.end = cmd.snapBeat(beat())))}>
            Ends at the playhead
          </button>
        </div>
      ))}
    </section>
  );
}
