import { Check, Plus, RotateCcw, Trash2, Undo2, X } from 'lucide-react';
import { produce } from 'immer';
import { useEffect, useMemo, useRef, useState } from 'react';
import { effectName, lightColor } from '../core/customEffect';
import { clockMs } from '../core/layers';
import type { Show, StripSegment } from '../core/model';
import { exactTime, momentKinds, momentShowMs, offsetOf } from '../core/music';
import {
  addChange,
  changeLookOf,
  compareLights,
  finishing,
  keepChange,
  moveChange,
  moveEdge,
  parseTime,
  passageClips,
  passageLanes,
  phaseOf,
  removeLook,
  timingChanges,
  twins,
  type LightCheck,
  type PhaseRef,
} from '../core/partTiming';
import { clipSpan } from '../core/parts';
import { profileLights } from '../core/props';
import { buildFrameContext, litPerformers, propScene } from '../core/render';
import { tempoMapOf } from '../core/tempo';
import { setPlaying } from '../state/commands';
import { edit, gestureInProgress, toast, useEditor } from '../state/store';
import { PropView } from './CompareLooks';
import { Btn, drag, tint } from './kit';
import { PassageControls, passageRange, usePassage } from './Passage';
import { StepControls } from './StepControls';
import { space, useSpace } from './session';
import './partTiming.css';

export function PartTiming() {
  const target = useSpace((s) => s.partTiming);
  const ready = useEditor((s) => {
    const clip = target && s.show.clips.find((c) => c.id === target.clipId && c.segments);
    const track = clip && s.show.tracks.find((t) => t.id === clip.trackId);
    return !!track && !track.lock && litPerformers(s.show, track.groupId).length > 0;
  });
  if (!target || !ready) return null;
  return <Editor key={target.clipId + target.part} target={target} close={() => space({ partTiming: null })} />;
}

/** Snaps within this many pixels. */
const REACH = 7;

function Editor({ target, close }: { target: { clipId: string; part: string }; close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const lanesRef = useRef<HTMLDivElement>(null);
  const show = useEditor((s) => s.show);
  const [history, record] = useState<Show[]>([]);
  const [moving, preview] = useState<Show | null>(null);
  const settled = history.at(-1) ?? show;
  const draft = moving ?? settled;
  const tm = tempoMapOf(show.tempo),
    offset = offsetOf(show);
  const clip = show.clips.find((c) => c.id === target.clipId)!;
  const track = show.tracks.find((t) => t.id === clip.trackId)!;
  const limit = Math.ceil(tm.beatToMs(show.lengthBeats));
  const passage = usePassage(
    show.audio,
    () => {
      const { loop } = useEditor.getState();
      const span = clipSpan(clip, tm);
      return loop.on
        ? passageRange(tm.beatToMs(loop.startBeat), tm.beatToMs(loop.endBeat))
        : passageRange(Math.max(0, span.startMs - 2000), Math.min(limit, span.endMs + 2000));
    },
    limit,
  );
  const { ms, start: from, end: to, valid } = passage;
  const [picked, pick] = useState<PhaseRef>({ ...target, index: 0 });
  const [together, link] = useState(true);
  const [finish, keepFinish] = useState(true);
  const [error, fail] = useState('');
  const [leaving, ask] = useState(false);
  const [person, choose] = useState('');
  useEffect(() => {
    const dialog = ref.current!;
    setPlaying(false);
    dialog.showModal();
    return () => dialog.close();
  }, []);

  // On the window, because nothing in the dialog has focus after a drag.
  const undoDraft = useRef(() => {});
  undoDraft.current = () => {
    fail('');
    record((h) => h.slice(0, -1));
  };
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.key.toLowerCase() !== 'z') return;
      if ((e.target as Element | null)?.closest?.('input, textarea')) return;
      e.preventDefault();
      undoDraft.current();
    }
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, []);

  const lanes = useMemo(() => (valid ? passageLanes(draft, track.id, from, to) : []), [draft, from, to, valid]);
  const selected = phaseOf(draft, picked);
  const same = useMemo(() => twins(settled, picked), [settled, picked]);
  const group = [picked, ...(together ? same : [])];
  const changes = useMemo(() => timingChanges(show, settled), [show, settled]);
  // Drawing every light twice takes a moment, so it waits until the edit settles.
  const [check, setCheck] = useState<LightCheck | null | 'working'>(null);
  useEffect(() => {
    if (!history.length) return setCheck(null);
    setCheck('working');
    const timer = setTimeout(() => setCheck(compareLights(show, settled, track.id)), 200);
    return () => clearTimeout(timer);
  }, [show, settled]);

  const people = litPerformers(show, track.groupId);
  const performer = people.find((p) => p.id === person) ?? people[0]!;
  const index = show.performers.indexOf(performer);
  const profile = show.profiles.find((p) => p.id === performer.profileId)!;
  const points = useMemo(
    () => (profile.design ? profileLights(profile.design, profile.ledCount) : null),
    [profile],
  );
  const scene = (s: Show) => propScene(buildFrameContext(s, tm, ms), index)!;

  function change(recipe: (d: Show) => void) {
    fail('');
    try {
      const next = produce(settled, (d) => recipe(d as Show));
      if (next !== settled) record([...history, next]);
      return true;
    } catch (e) {
      fail((e as Error).message);
      return false;
    }
  }
  /** Moves where a look starts or ends. At the edge of the passage every part moves. */
  function move(s: Show, ref: PhaseRef, refs: PhaseRef[], edge: 'start' | 'end', at: number) {
    const found = phaseOf(s, ref);
    if (!found) return;
    const next = found.phases[found.at + 1];
    if (edge === 'start' && found.at > 0) return moveChange(s, refs, at, finish);
    if (edge === 'end' && next) {
      const after = refs.map((r) => {
        const twin = phaseOf(s, r)!;
        return { ...r, index: twin.phases[twin.at + 1]!.index };
      });
      return moveChange(s, after, at, finish);
    }
    moveEdge(s, track.id, edge === 'start' ? found.phase.startMs : found.phase.endMs, at, finish);
  }
  const moveTo = (edge: 'start' | 'end', at: number) => change((d) => move(d, picked, group, edge, at));

  // ---------------------------------------------------------- the lanes

  const x = (at: number) => (100 * (Math.max(from, Math.min(to, at)) - from)) / (to - from) + '%';
  const moments = (show.music?.moments ?? [])
    .map((m) => ({ ...m, ms: momentShowMs(show, m) }))
    .filter((m) => m.ms >= from && m.ms <= to);
  const phrases = (show.music?.phrases ?? [])
    .map((p) => ({ ...p, a: tm.beatToMs(p.start), b: tm.beatToMs(p.end) }))
    .filter((p) => p.b > from && p.a < to);
  const passages = valid ? passageClips(draft, track.id, from, to) : [];
  const plain = passages.filter((c) => !c.segments);
  const edges = [...new Set(passages.flatMap((c) => Object.values(clipSpan(c, tm)).map(Math.round)))].filter(
    (at) => at > from && at < to,
  );
  const step = [100, 250, 500, 1000, 2000, 5000, 10000, 30000, 60000].find((n) => (to - from) / n <= 10) ?? 120000;
  const ticks = valid
    ? Array.from({ length: Math.floor((to + offset) / step) - Math.ceil((from + offset) / step) + 1 }, (_, i) => {
        return (Math.ceil((from + offset) / step) + i) * step - offset;
      })
    : [];
  /** Moments first, then other changes, then counts. */
  function snap(at: number, width: number) {
    const reach = (REACH * (to - from)) / width;
    const near = (list: number[]) => {
      const best = list.sort((a, b) => Math.abs(a - at) - Math.abs(b - at))[0];
      return best !== undefined && Math.abs(best - at) <= reach ? best : null;
    };
    const others = passageLanes(settled, track.id, from, to).flatMap((l) => l.blocks.map((b) => b.startMs));
    const count = tm.beatToMs(Math.round(tm.msToBeat(at)));
    return near(moments.map((m) => m.ms)) ?? near(others) ?? near([count]) ?? Math.round(at);
  }
  const width = () => lanesRef.current!.getBoundingClientRect().width - 110 || 1;

  // ---------------------------------------------------------- leaving

  function leave() {
    if (history.length && !leaving) return ask(true);
    close();
  }
  function apply() {
    const { committedShow, show: now } = useEditor.getState();
    if (gestureInProgress() || committedShow !== now || now !== show)
      return fail('The show changed. Close this window and try again.');
    edit('Change part timing', (d) => {
      d.clips = settled.clips as typeof d.clips;
    });
    toast('Part timing changed · Ctrl+Z to undo');
    close();
  }

  const phase = selected?.phase;
  const once = phase && finishing(phase.look, phase.startMs, phase.endMs, tm);
  const later = selected && selected.at > 0;
  const next = selected?.phases[selected.at + 1];
  const playing = selected?.phases.find((p) => ms >= p.startMs && ms < p.endMs);
  const fade = selected?.clip.blend && {
    end: clipSpan(selected.clip, tm).startMs + clockMs(selected.clip.blend.length, selected.clip.start, tm),
  };

  return (
    <dialog
      ref={ref}
      role="dialog"
      aria-label="Part timing"
      className="compareLooks partTiming"
      onCancel={(e) => {
        e.preventDefault();
        leave();
      }}
    >
      <div className="title between">
        <div>
          <h2>Part timing</h2>
          <small>
            {track.name} · {offset ? 'times are in the recording' : 'times from the start of the show'}
          </small>
        </div>
        <Btn title="Close part timing" onClick={leave}>
          <X />
        </Btn>
      </div>
      <div className="lookPanes">
        <div className="lookStage">
          <div className="partScroll">
            <div className="partLanes" ref={lanesRef} role="group" aria-label="Parts">
              <div className="partRuler">
                {ticks.map((at) => (
                  <span key={at} style={{ left: x(at) }}>
                    {exactTime(at + offset).replace(step >= 1000 ? /\.\d+$/ : /0$/, '')}
                  </span>
                ))}
              </div>
              {phrases.length > 0 && (
                <div className="partPhrases">
                  {phrases.map((p) => (
                    <span key={p.id} style={{ left: x(p.a), right: `calc(100% - ${x(p.b)})` }}>
                      {p.label}
                    </span>
                  ))}
                </div>
              )}
              {lanes.map((lane) => (
                <div key={lane.part} className="partLane" role="group" aria-label={lane.part}>
                  <b title={lane.part}>{lane.part}</b>
                  <div>
                    {lane.blocks.map((b) => {
                      const { ref: r } = b;
                      const active = group.some(
                        (g) => g.clipId === r.clipId && g.part === r.part && g.index === r.index,
                      );
                      const name = effectName(b.look);
                      return (
                        <button
                          key={r.clipId + r.index}
                          className={'partBlock' + (active ? ' active' : '')}
                          aria-pressed={
                            r.clipId === picked.clipId && r.part === picked.part && r.index === picked.index
                          }
                          aria-label={
                            lane.part +
                            ' · ' +
                            name +
                            ' · ' +
                            exactTime(b.startMs + offset) +
                            ' to ' +
                            exactTime(b.endMs + offset)
                          }
                          title={name}
                          style={{
                            ...tint(lightColor(b.look, '#5b6478')),
                            left: x(b.startMs),
                            right: `calc(100% - ${x(b.endMs)})`,
                          }}
                          onClick={() => {
                            fail('');
                            pick(r);
                          }}
                        >
                          {name}
                        </button>
                      );
                    })}
                    {lane.blocks
                      .filter((b) => b.index > 0 && b.startMs > from && b.startMs < to)
                      .map((b) => (
                        <i
                          key={b.ref.clipId + b.index}
                          className="partHandle"
                          title={'Drag to move ' + exactTime(b.startMs + offset) + '. Hold Alt for any time.'}
                          style={{ left: x(b.startMs) }}
                          onPointerDown={(e) => {
                            e.preventDefault();
                            fail('');
                            const w = width();
                            const mates = together ? twins(settled, b.ref) : [];
                            // Keep the look on either side of this handle in view.
                            const phases = phaseOf(settled, b.ref)!.phases;
                            const at = phases.findIndex((p) => p.index === b.index);
                            const side = phases[at - 1]!;
                            const mine = picked.clipId === b.ref.clipId && picked.part === b.ref.part;
                            if (!mine || (picked.index !== b.index && picked.index !== side.index))
                              pick({ ...b.ref, index: side.index });
                            let good: Show | null = null;
                            drag(
                              e,
                              (dx, _, ev) => {
                                const raw = b.startMs + (dx * (to - from)) / w;
                                try {
                                  good = produce(settled, (d) =>
                                    moveChange(
                                      d as Show,
                                      [b.ref, ...mates],
                                      ev.altKey ? Math.round(raw) : snap(raw, w),
                                      finish,
                                    ),
                                  );
                                  fail('');
                                  preview(good);
                                } catch (err) {
                                  fail((err as Error).message);
                                }
                              },
                              (cancel) => {
                                preview(null);
                                if (good && !cancel) record([...history, good]);
                              },
                            );
                          }}
                        />
                      ))}
                  </div>
                </div>
              ))}
              {!lanes.length && <p>No split clips play here. Choose another passage below.</p>}
              <div className="partMarks" aria-hidden>
                {edges.map((at) => (
                  <i key={at} className="partEdge" style={{ left: x(at) }} />
                ))}
                {moments.map((m) => (
                  <i key={m.id} className="partMoment" style={{ left: x(m.ms) }}>
                    <span>{m.label}</span>
                  </i>
                ))}
                {valid && <i className="partNow" style={{ left: x(ms) }} />}
              </div>
            </div>
          </div>
          {plain.length > 0 && (
            <small>
              {plain.length === 1 ? 'One clip here plays' : plain.length + ' clips here play'} one look on the
              whole strip, so there are no parts to time.
            </small>
          )}
          <div className="partViews">
            {(
              [
                ['Now', show],
                ['Draft', draft],
              ] as const
            ).map(([name, s]) => (
              <figure key={name}>
                <figcaption>{name === 'Draft' && !history.length ? 'Draft · no changes yet' : name}</figcaption>
                <div className="lookView">
                  <PropView scene={scene(s)} points={points} cap={profile.brightnessCap} />
                </div>
              </figure>
            ))}
          </div>
          <div className="proposalPreview">
            <PassageControls
              passage={passage}
              detail={(offset ? exactTime(ms + offset) + ' in the recording · ' : '') + passage.sound}
            >
              {people.length > 1 && (
                <select aria-label="Prop to preview" value={performer.id} onChange={(e) => choose(e.target.value)}>
                  {people.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.label}
                    </option>
                  ))}
                </select>
              )}
            </PassageControls>
          </div>
        </div>
        <div className="lookSide">
          {!selected || !phase ? (
            <p>Choose a look in one of the rows to change when it starts or ends.</p>
          ) : (
            <>
              <div className="partFacts">
                <h3>
                  {picked.part} · {effectName(phase.look)}
                </h3>
                {same.length > 0 && (
                  <label className="inline">
                    <input type="checkbox" checked={together} onChange={(e) => link(e.target.checked)} />
                    Also move {same.map((r) => r.part).join(' and ')}, which plays the same
                  </label>
                )}
                <div className="partTimes">
                  <TimeField
                    label="Starts"
                    value={exactTime(phase.startMs + offset)}
                    set={(text) => read(text, (at) => moveTo('start', at - offset))}
                  />
                  <TimeField
                    label="Ends"
                    value={exactTime(phase.endMs + offset)}
                    set={(text) => read(text, (at) => moveTo('end', at - offset))}
                  />
                  <TimeField
                    label="Lasts (s)"
                    value={String(+((phase.endMs - phase.startMs) / 1000).toFixed(3))}
                    set={(text) => read(text, (length) => moveTo('end', phase.startMs + length))}
                  />
                </div>
                <div className="inline partNudge" role="group" aria-label="Move the end">
                  End
                  {[-500, -100, 100, 500].map((by) => (
                    <button
                      key={by}
                      aria-label={'End ' + Math.abs(by) / 1000 + ' s ' + (by < 0 ? 'sooner' : 'later')}
                      onClick={() => moveTo('end', Math.round(phase.endMs + by))}
                    >
                      {by < 0 ? '−' : '+'}
                      {Math.abs(by) / 1000} s
                    </button>
                  ))}
                  <button onClick={() => moveTo('end', Math.round(ms))}>At playhead</button>
                </div>
                {moments.length > 0 && (
                  <select
                    aria-label="End on a moment"
                    value=""
                    onChange={(e) => moveTo('end', moments.find((m) => m.id === e.target.value)!.ms)}
                  >
                    <option value="">End on a moment…</option>
                    {moments.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.label} · {momentKinds[m.kind]} · {exactTime(m.ms + offset)}
                      </option>
                    ))}
                  </select>
                )}
                <p>
                  {next
                    ? effectName(next.look) +
                      ' plays next in this part. Moving the end changes only the parts named here.'
                    : 'This look ends with the passage. Moving the end moves every part and the passage beside it.'}
                </p>
                {fade && phase.startMs < fade.end && (
                  <p>The blend into this passage lasts until {exactTime(fade.end + offset)}.</p>
                )}
                {once && (once.motion || once.color) && (
                  <label className="inline">
                    <input type="checkbox" checked={finish} onChange={(e) => keepFinish(e.target.checked)} />
                    Finish {once.motion ? 'its travel' : 'its color change'} exactly at the end, by changing its
                    speed
                  </label>
                )}
                {later && (
                  <label>
                    If the tempo changes, its start
                    <select
                      aria-label="If the tempo changes"
                      value={selected.part.later![phase.index - 1]!.at.unit}
                      onChange={(e) => change((d) => keepChange(d, group, e.target.value as 'seconds' | 'counts'))}
                    >
                      <option value="seconds">stays the same number of seconds into the passage</option>
                      <option value="counts">stays on its count</option>
                    </select>
                  </label>
                )}
                <div className="inline">
                  <button
                    className="soft"
                    disabled={!playing}
                    title={playing ? undefined : 'Move the playhead into this passage'}
                    onClick={() => {
                      const refs = group.map(({ clipId, part }) => ({ clipId, part }));
                      const unit = selected.part.later?.[0]?.at.unit ?? 'counts';
                      if (change((d) => addChange(d, refs, Math.round(ms), unit)))
                        pick({ ...picked, index: (selected.part.later?.length ?? 0) + 1 });
                    }}
                  >
                    <Plus /> New look at {exactTime(ms + offset)}
                  </button>
                  <button
                    className="soft"
                    disabled={selected.phases.length < 2}
                    title={selected.phases.length < 2 ? 'A part needs at least one look' : undefined}
                    onClick={() => {
                      if (change((d) => removeLook(d, group))) pick({ ...picked, index: 0 });
                    }}
                  >
                    <Trash2 /> Remove look
                  </button>
                </div>
              </div>
              <details>
                <summary>Change this look{group.length > 1 ? ' on ' + picked.part + ' only' : ''}</summary>
                <StepControls
                  key={picked.clipId + picked.part + picked.index}
                  step={{
                    ...(phase.look as StripSegment),
                    length: tm.msToBeat(phase.endMs) - tm.msToBeat(phase.startMs),
                  }}
                  leds={selected.part.leds}
                  drawn={!!profile.design}
                  hideDuration
                  update={(look) => change((d) => changeLookOf(d, picked, look))}
                />
              </details>
            </>
          )}
          <div className="partReport" role="group" aria-label="What changes">
            <h3>What changes</h3>
            {!history.length ? (
              <p>Nothing yet. The show stays as it is until you apply the draft.</p>
            ) : (
              <>
                {changes.length ? (
                  <ul>
                    {changes.map((line) => (
                      <li key={line}>{line}</li>
                    ))}
                  </ul>
                ) : (
                  <p>The draft matches the show.</p>
                )}
                {check === 'working' && <p>Checking every light…</p>}
                {check && check !== 'working' && (
                  <>
                    {check.changed.map((c) => (
                      <p key={c.part}>
                        <b>{c.part}</b> looks different between {exactTime(c.from + offset)} and{' '}
                        {exactTime(c.to + offset)}.
                      </p>
                    ))}
                    {check.same.length > 0 && (
                      <p className="partSame">
                        <Check /> No difference in {check.same.join(', ')}.
                      </p>
                    )}
                    <small>
                      Drawn every {check.stepMs / 1000} s on one prop, from {exactTime(check.from + offset)} to{' '}
                      {exactTime(check.to + offset)}. Later passages on this track are not touched.
                    </small>
                  </>
                )}
              </>
            )}
          </div>
        </div>
      </div>
      <div className="lookFooter between">
        <span>
          {error ? (
            <span role="alert" className="error">
              {error}
            </span>
          ) : leaving ? (
            <>
              Discard this draft? <button onClick={close}>Discard</button>{' '}
              <button onClick={() => ask(false)}>Keep working</button>
            </>
          ) : (
            'The show changes only when you apply the draft.'
          )}
        </span>
        <div className="inline">
          <button disabled={!history.length} onClick={() => undoDraft.current()}>
            <Undo2 /> Undo
          </button>
          <button disabled={!history.length} onClick={() => record([])}>
            <RotateCcw /> Start over
          </button>
          <button className="primary" disabled={!history.length || !changes.length} onClick={apply}>
            <Check /> Apply
          </button>
        </div>
      </div>
    </dialog>
  );

  function read(text: string, use: (ms: number) => void) {
    const at = parseTime(text);
    if (at === null) fail('Write a time such as 4:37.900.');
    else use(at);
  }
}

function TimeField({ label, value, set }: { label: string; value: string; set: (text: string) => void }) {
  const [typed, type] = useState<string | null>(null);
  return (
    <label>
      {label}
      <input
        aria-label={label}
        inputMode="decimal"
        value={typed ?? value}
        onChange={(e) => type(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur();
          if (e.key === 'Escape' && typed !== null) {
            e.preventDefault();
            e.stopPropagation();
            type(null);
          }
        }}
        onBlur={() => {
          if (typed !== null && typed.trim() !== value) set(typed);
          type(null);
        }}
      />
    </label>
  );
}
