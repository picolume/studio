import { useRef, useState, useLayoutEffect, useEffect, memo, type PointerEvent, type CSSProperties } from 'react';
import {
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Repeat,
  Volume2,
  VolumeX,
  Plus,
  Minus,
  Magnet,
  Scissors,
  Eye,
  EyeOff,
  Lock,
  LockOpen,
  Music2,
  Flag,
  Timer,
  ChevronLast,
  ChevronsRight,
  Activity,
  Sun,
  Sparkles,
  Waves,
  Flame,
  Orbit,
  Zap,
  MoveHorizontal,
  AudioLines,
  Music,
  Square,
  Maximize2,
} from 'lucide-react';
import { useEditor, beginGesture, edit, toast } from '../state/store';
import * as cmd from '../state/commands';
import { tempoMapOf, formatTime } from '../core/tempo';
import type { Clip, Show, Track } from '../core/model';
import type { TempoMap } from '../core/tempo';
import { effectName } from '../core/customEffect';
import { clipSpan, partPhases } from '../core/parts';
import { activeLayers, blendNames, clockMs, retimeLayers } from '../core/layers';
import { EFFECTS } from '../core/effects';
import { DRAG, placeEffect, type EffectRef } from './effectShelf';
import { peakRange } from '../core/audio';
import { useAudio, toggleMute, setVolume } from '../state/audio';
import { exactTime, momentBeat, momentShowMs } from '../core/music';
import { Btn, Menu, drag, tint } from './kit';
import './music.css';
import { DrillTimeline } from './DrillTimeline';
import {
  get,
  set,
  useSpace,
  space,
  split,
  seek,
  select,
  dialog,
  clamp,
  newMark,
  time,
  openNewDrillSet,
} from './session';

export function Glyph({ id }: { id: string }) {
  const Icon =
    (
      {
        solid: Sun,
        breathe: Waves,
        strobe: Zap,
        sparkle: Sparkles,
        meteor: ChevronLast,
        energy: AudioLines,
        chase: ChevronsRight,
        fire: Flame,
        heartbeat: Activity,
        flash: Zap,
        scanner: MoveHorizontal,
        wipe: MoveHorizontal,
        fieldWipe: MoveHorizontal,
        beatPulse: Activity,
        alternate: Square,
      } as Record<string, typeof Sun>
    )[id] ?? Orbit;
  return <Icon size={14} />;
}
function Clock() {
  const ms = useEditor((s) => s.playheadMs),
    show = useEditor((s) => s.show);
  const tm = tempoMapOf(show.tempo),
    b = tm.msToBeat(ms),
    pos = tm.position(b);
  return (
    <>
      <div className="clock">
        {time(ms)} <span>/ {time(tm.beatToMs(show.lengthBeats))}</span>
      </div>
      <i />
      <button className="bpm" title="Edit tempo map" onClick={() => dialog('project')}>
        <Timer />
        {+tm.bpmAt(b).toFixed(1)} BPM
      </button>
      <span className="count" title="Measure and count">
        {String(pos.measure).padStart(2, '0')}.{Math.floor(pos.count)}
      </span>
    </>
  );
}
export function Transport() {
  const playing = useEditor((s) => s.playing),
    loop = useEditor((s) => s.loop.on),
    snap = useEditor((s) => s.ui.snap),
    zoom = useEditor((s) => s.ui.pps);
  const { muted, volume } = useAudio();
  const selected = useEditor((s) => s.selection.clipIds.length);
  const full = useSpace((s) => s.expanded || s.mode === 'Rehearse');
  const drill = useSpace((s) => s.mode === 'Formation');
  const scale = (pps: number) => set((s) => ({ ui: { ...s.ui, pps: clamp(pps, 1, 40) } }));
  return (
    <div className="transport">
      <Btn title="Go to start (Home)" onClick={() => seek(0)}>
        <SkipBack fill="currentColor" />
      </Btn>
      <Btn className="play" title={playing ? 'Pause (Space)' : 'Play (Space)'} onClick={cmd.togglePlay}>
        {playing ? <Pause fill="currentColor" /> : <Play fill="currentColor" />}
      </Btn>
      <Btn title="Next marker (])" onClick={() => cmd.jumpMark(1)}>
        <SkipForward fill="currentColor" />
      </Btn>
      <Btn title="Loop section (Ctrl L)" onClick={cmd.toggleLoop} active={loop}>
        <Repeat />
      </Btn>
      <Clock />
      <div className="grow" />
      {full ? (
        <>
          <Btn title="Mute soundtrack" active={muted} onClick={toggleMute}>
            {muted ? <VolumeX /> : <Volume2 />}
          </Btn>
          <input
            type="range"
            min="0"
            max="1"
            step=".01"
            value={volume}
            aria-label="Volume"
            onChange={(e) => setVolume(+e.target.value)}
          />
        </>
      ) : (
        <>
          {!drill && (
            <Btn title="Split at playhead (S)" disabled={!selected} onClick={split}>
              <Scissors />
            </Btn>
          )}
          <Btn title="Add rehearsal marker (M)" onClick={newMark}>
            <Flag />
          </Btn>
          <Menu
            title="Snap grid"
            end
            label={
              <>
                <Magnet className={snap ? 'accent' : ''} />
                {snap === 1
                  ? '1 beat'
                  : snap === 0.5
                    ? '½ beat'
                    : snap === 0.25
                      ? '¼ beat'
                      : snap
                        ? snap + ' beats'
                        : 'Off'}
              </>
            }
          >
            {[0, 0.25, 0.5, 1, 2, 4].map((x) => (
              <button
                key={x}
                className={snap === x ? 'active' : ''}
                onClick={() => set((s) => ({ ui: { ...s.ui, snap: x } }))}
              >
                {x ? x + ' beat' + (x > 1 ? 's' : '') : 'Free'}
              </button>
            ))}
          </Menu>
          <i />
          <Btn title="Zoom timeline out" disabled={zoom <= 1} onClick={() => scale(zoom / 1.5)}>
            <Minus size={15} />
          </Btn>
          <input
            type="range"
            className="zoom"
            style={tint((Math.log(zoom) / 3.69) * 100 + '%')}
            min="0"
            max="3.69"
            step=".01"
            value={Math.log(zoom)}
            aria-label="Timeline zoom"
            onChange={(e) => scale(Math.exp(+e.target.value))}
          />
          <Btn title="Zoom timeline in" onClick={() => scale(zoom * 1.5)}>
            <Plus size={15} />
          </Btn>
          <Btn title="Fit show" onClick={() => scale(1)}>
            <Maximize2 size={15} />
          </Btn>
        </>
      )}
    </div>
  );
}
function Wave({ w, ms, offset }: { w: number; ms: number; offset: number }) {
  const peaks = useAudio((s) => s.peaks);
  const cv = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    if (!cv.current || !peaks) return;
    const c = cv.current.getContext('2d')!;
    const width = (cv.current.width = Math.min(16000, Math.ceil(w * 2)));
    cv.current.height = 80;
    c.fillStyle = '#919db8';
    for (let i = 0; i < width; i += 3) {
      const r = peakRange(peaks, (i / width) * ms + offset, ((i + 3) / width) * ms + offset);
      if (!r) continue;
      const amp = Math.max(1, Math.max(-r[0], r[1]) * 47);
      c.fillRect(i, 40 - amp, 2.35, 2 * amp);
    }
  }, [peaks, w, ms, offset]);
  return <canvas ref={cv} />;
}
function cursorAt(x: number, el: HTMLElement, ms: number) {
  return clamp((x - el.getBoundingClientRect().left) / el.clientWidth, 0, 1) * ms;
}
function scrub(e: PointerEvent<HTMLElement>, ms: number) {
  const el = e.currentTarget;
  function move(x: number) {
    seek(tempoMapOf(get().show.tempo).msToBeat(cursorAt(x, el, ms)));
  }
  move(e.clientX);
  drag(e, (_, __, ev) => move(ev.clientX));
}
function moveClip(e: PointerEvent<HTMLButtonElement>, clip: Clip, width: number, ms: number) {
  e.stopPropagation();
  if (e.button !== 0) return;
  const { show, selection } = get();
  const tm = tempoMapOf(show.tempo);

  const edge = (e.target as HTMLElement).dataset.edge;
  const toggle = e.shiftKey || e.ctrlKey || e.metaKey;
  const has = selection.clipIds.includes(clip.id);
  const ids = toggle
    ? has
      ? selection.clipIds.filter((i) => i !== clip.id)
      : [...selection.clipIds, clip.id]
    : has
      ? selection.clipIds
      : [clip.id];
  select(ids);
  if (toggle || show.tracks.find((t) => t.id === clip.trackId)?.lock) return;
  const selected = show.clips.filter(
    (c) => ids.includes(c.id) && !show.tracks.find((t) => t.id === c.trackId)?.lock,
  );
  const first = Math.min(...selected.map((c) => c.start)),
    last = Math.max(...selected.map((c) => c.start + c.length));
  const gesture = beginGesture();
  let apply: ((s: Show) => void) | undefined;
  drag(
    e,
    (dx, dy, ev) => {
      if (!apply && Math.hypot(dx, dy) < 4) return;
      const ref = edge === 'r' ? clip.start + clip.length : clip.start;
      const at = cmd.snapBeat(tm.msToBeat(tm.beatToMs(ref) + (dx * ms) / width), ev.altKey);
      const delta = clamp(at - ref, -first, show.lengthBeats - last);
      const lane = document.elementFromPoint(ev.clientX, ev.clientY)?.closest<HTMLElement>('[data-track]')
        ?.dataset.track;
      const target = show.tracks.find((t) => t.id === lane && !t.lock);
      apply = (d) => {
        for (const src of selected) {
          const c = d.clips.find((c) => c.id === src.id)!;
          if (!edge) {
            c.start = src.start + delta;
            if (target && selected.length === 1) c.trackId = target.id;
          } else if (c.id === clip.id) {
            if (edge === 'l') {
              c.start = clamp(at, 0, src.start + src.length - 0.125);
              c.length = src.length + src.start - c.start;
              const { layers, segments } = retimeLayers(src, src.start, c.start, tm);
              if (layers) c.layers = layers;
              if (segments) c.segments = segments;
            } else c.length = clamp(at - c.start, 0.125, d.lengthBeats - c.start);
          }
        }
      };
      gesture.preview(apply);
    },
    (cancel) => {
      if (cancel) gesture.cancel();
      else if (apply) gesture.commit(edge ? 'Trim' : 'Move', apply);
      else {
        gesture.cancel();
        select([clip.id]);
        const b = tm.msToBeat(get().playheadMs);
        if (!get().playing && (b < clip.start || b >= clip.start + clip.length))
          seek(clip.start + Math.min(0.5, clip.length / 2));
      }
    },
  );
}
/** Where any part changes look, in milliseconds after the clip starts. */
function changeTimes(c: Clip, tm: TempoMap) {
  if (!c.segments?.some((p) => p.later)) return [];
  const span = clipSpan(c, tm);
  const all = c.segments.flatMap((p) => partPhases(p, c, span, tm).slice(1));
  return [...new Set(all.map((p) => Math.round(p.startMs - span.startMs)))];
}
function trackToggle(track: Track, key: 'mute' | 'solo' | 'lock') {
  edit('Toggle ' + key, (d) => {
    const t = d.tracks.find((t) => t.id === track.id)!;
    t[key] = !t[key];
    if (key === 'mute' && t.mute) t.solo = false;
    if (key === 'solo' && t.solo) t.mute = false;
  });
}
function AudioHead() {
  const { muted, volume, error } = useAudio();
  return (
    <div className="head audioHead">
      <button onClick={() => dialog('music')} title={error ?? 'Soundtrack settings'}>
        <Music2 size={15} />
        {error ? 'Relink music' : 'Soundtrack'}
      </button>
      <div className="grow" />
      <Btn title="Mute music" onClick={toggleMute}>
        {muted ? <VolumeX size={15} /> : <Volume2 size={15} />}
      </Btn>
      <input
        aria-label="Music volume"
        type="range"
        value={muted ? 0 : volume}
        min="0"
        max="1"
        step=".01"
        onChange={(e) => setVolume(+e.target.value)}
      />
    </div>
  );
}
function Playhead({
  width,
  ms,
  scroll,
  head,
}: {
  width: number;
  ms: number;
  scroll: HTMLDivElement | null;
  head: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const drill = useSpace((s) => s.mode === 'Formation');
  useLayoutEffect(() => {
    let lastMs = -1;
    const update = () => {
      if (lastMs === get().playheadMs) return;
      lastMs = get().playheadMs;
      const x = (width * get().playheadMs) / ms;
      ref.current!.style.transform = 'translateX(' + x + 'px)';
      if (
        scroll &&
        (get().playing || drill) &&
        (x < scroll.scrollLeft || x > scroll.scrollLeft + scroll.clientWidth - head)
      )
        scroll.scrollLeft = x - 50;
    };
    update();
    return useEditor.subscribe(update);
  }, [ms, width, scroll, head, drill]);
  return <div className="playhead" style={{ left: head }} ref={ref} />;
}
export const Timeline = memo(function Timeline() {
  const drill = useSpace((s) => s.mode === 'Formation');
  const scroller = useRef<HTMLDivElement>(null);
  const [size, change] = useState<[number, number]>([800, 180]);
  const zoom = useEditor((s) => s.ui.pps),
    selection = useEditor((s) => s.selection),
    show = useEditor((s) => s.show),
    loop = useEditor((s) => s.loop);
  const tm = tempoMapOf(show.tempo),
    ms = tm.beatToMs(show.lengthBeats);
  const [available, head] = size;
  const w = available * zoom;
  const x = (b: number) => (tm.beatToMs(b) / ms) * w;
  const step =
    [0.1, 0.25, 0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 3600].find((v) => (v * 1000 * w) / ms >= 63) ??
    ms / 1000;
  useLayoutEffect(() => {
    const el = scroller.current!;
    const ro = new ResizeObserver(() => {
      const head = el.querySelector<HTMLElement>('.head')!.offsetWidth;
      change([Math.max(1, el.clientWidth - head - 2), head]);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  useEffect(() => {
    const el = scroller.current!;
    el.scrollLeft = Math.max(0, (get().playheadMs / ms) * w - available * 0.4);
  }, [zoom, available]);
  const clickLane = (track: Track, e: PointerEvent<HTMLDivElement>) => {
    select([], track.id);
    scrub(e, ms);
  };
  const grid = tm.measureStarts(show.lengthBeats);
  return (
    <div className={'timeline' + (drill ? ' formationTimeline' : '')} ref={scroller}>
      <div className="sheet" style={{ width: w + head, '--w': w + 'px' } as CSSProperties}>
        <div className="ruler">
          <div className="head">
            <b>{drill ? 'Formations' : 'Tracks'}</b>
            <button
              className="add"
              title={drill ? 'Add drill set' : 'Add track'}
              onClick={() => {
                if (drill) return openNewDrillSet();
                cmd.addTrack();
                space({ tab: 'Inspector' });
              }}
            >
              <Plus size={16} />
            </button>
          </div>
          <div className="lane scale" onPointerDown={(e) => scrub(e, ms)}>
            {Array.from({ length: Math.ceil(ms / 1000 / step) }, (_, i) => (
              <span style={{ left: ((i * step * 1000) / ms) * w }} key={i}>
                {formatTime(i * step * 1000).slice(0, step >= 1 ? -3 : undefined)}
              </span>
            ))}
            {show.marks.map((m) => (
              <button
                key={m.id}
                className="marker"
                style={{ left: x(m.beat) }}
                title={m.label + ' · Double-click to edit'}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  seek(m.beat);
                  const gesture = beginGesture();
                  let b = m.beat;
                  const update = (d: Show) => {
                    d.marks.find((t) => t.id === m.id)!.beat = b;
                  };
                  drag(
                    e,
                    (dx, _, ev) => {
                      b = clamp(
                        cmd.snapBeat(tm.msToBeat(tm.beatToMs(m.beat) + (dx / w) * ms), ev.altKey),
                        0,
                        show.lengthBeats - 0.01,
                      );
                      gesture.preview(update);
                    },
                    (cancel) => (cancel ? gesture.cancel() : gesture.commit('Move marker', update)),
                  );
                }}
                onDoubleClick={() => dialog('project')}
              >
                <Flag size={11} fill="currentColor" />
                {m.label}
              </button>
            ))}
            {loop.on && (
              <div
                className="loop"
                style={{ left: x(loop.startBeat), width: x(loop.endBeat) - x(loop.startBeat) }}
              />
            )}
          </div>
        </div>
        <div className="track audioRow">
          <AudioHead />
          <div className="lane" onPointerDown={(e) => scrub(e, ms)}>
            {show.audio ? (
              <Wave w={w} ms={ms} offset={show.audio.offsetMs} />
            ) : show.music?.moments.length ? null : (
              <button onClick={cmd.importMusic}>
                <Music />
                Add soundtrack
              </button>
            )}
            {show.music?.phrases.map((p) => (
              <div key={p.id} className="phrase" style={{ left: x(p.start), width: x(p.end) - x(p.start) - 1 }}>
                {p.label}
              </div>
            ))}
            {show.music?.moments.map((m) => {
              const at = momentShowMs(show, m);
              if (at < 0 || at > ms) return null;
              return (
                <button
                  key={m.id}
                  className={'moment ' + m.keeps}
                  style={{ left: (at / ms) * w }}
                  title={
                    m.label +
                    ' · ' +
                    (m.keeps === 'time'
                      ? 'stays at ' + exactTime(m.at) + ' in the recording'
                      : 'follows its count')
                  }
                  aria-label={m.label}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    seek(momentBeat(show, m));
                  }}
                  onDoubleClick={() => dialog('music')}
                >
                  <span>{m.label}</span>
                </button>
              );
            })}
          </div>
        </div>
        {drill ? (
          <DrillTimeline show={show} width={w} scrub={(e) => scrub(e, ms)} />
        ) : (
          show.tracks.map((t) => {
            const group = show.groups.find((g) => g.id === t.groupId);
            const on =
              selection.trackId === t.id ||
              show.clips.some((c) => selection.clipIds.includes(c.id) && c.trackId === t.id);
            return (
              <div
                key={t.id}
                className={'track' + (on ? ' chosen' : '')}
                data-track={t.id}
                style={tint(group?.color ?? 'var(--accent)')}
              >
                <div className="head">
                  <button
                    className="trackTitle"
                    onClick={() => select([], t.id)}
                    title={t.name + ' · Track settings'}
                  >
                    <em />
                    <span>{t.name}</span>
                  </button>
                  <Btn title="Solo track" onClick={() => trackToggle(t, 'solo')} active={t.solo}>
                    S
                  </Btn>
                  <Btn
                    title={t.mute ? 'Show track' : 'Hide track'}
                    onClick={() => trackToggle(t, 'mute')}
                    active={t.mute}
                  >
                    {t.mute ? <EyeOff /> : <Eye />}
                  </Btn>
                  <Btn
                    title={t.lock ? 'Unlock track' : 'Lock track'}
                    onClick={() => trackToggle(t, 'lock')}
                    active={t.lock}
                  >
                    {t.lock ? <Lock /> : <LockOpen />}
                  </Btn>
                </div>
                <div
                  className={
                    'lane clips' + (t.mute || (!t.solo && show.tracks.some((a) => a.solo)) ? ' muted' : '')
                  }
                  onPointerDown={(e) => clickLane(t, e)}
                  onDoubleClick={(e) => {
                    if (e.target === e.currentTarget) space({ tab: 'Effects' });
                  }}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    const id = e.dataTransfer.getData('application/x-picolume-effect');
                    const saved = e.dataTransfer.getData(DRAG);
                    if (!saved && !EFFECTS[id]) return;
                    const start = cmd.snapBeat(tm.msToBeat(cursorAt(e.clientX, e.currentTarget, ms)));
                    if (t.lock) return toast('Track is locked');
                    if (saved) {
                      seek(start);
                      return placeEffect(JSON.parse(saved) as EffectRef, t.id, start);
                    }
                    cmd.addClip(id, t.id, start);
                    seek(start);
                    space({ tab: 'Inspector' });
                  }}
                >
                  {grid.length < 1500 && grid.map((b, i) => <i className="bar" style={{ left: x(b) }} key={i} />)}
                  {show.clips
                    .filter((c) => c.trackId === t.id)
                    .sort((a, b) => a.start - b.start)
                    .map((c) => {
                      const width = x(Math.min(show.lengthBeats, c.start + c.length)) - x(c.start);
                      if (width <= 0) return null;
                      const selected = selection.clipIds.includes(c.id);
                      const lead = c.segments?.[0] ?? c;
                      const layers = activeLayers(c).length;
                      const name = c.segments ? c.segments.length + ' parts' : effectName(c);
                      const textWidth = name.length * 6.6 + 17;
                      const short = width < textWidth;
                      const iconOnly = short && width < 54;
                      const label = short
                        ? ((
                            {
                              beatPulse: 'Pulse',
                              fieldWipe: 'Field',
                              rainbowHold: 'Hold',
                              heartbeat: 'Heart',
                              alternate: 'Alt.',
                              breathe: 'Breath',
                              sparkle: 'Spark',
                            } as Record<string, string>
                          )[c.effect] ?? name)
                        : name;
                      return (
                        <button
                          key={c.id}
                          aria-label={name}
                          title={
                            name +
                            ' · ' +
                            c.length +
                            ' beats' +
                            (c.blend ? ' · ' + blendNames[c.blend.kind].toLowerCase() : '') +
                            (layers ? ' · ' + layers + (layers === 1 ? ' layer' : ' layers') : '')
                          }
                          onPointerDown={(e) => moveClip(e, c, w, ms)}
                          className={
                            'clip ' +
                            (width < textWidth + 22 ? 'compact ' : '') +
                            (selected ? 'selected ' : '') +
                            c.effect
                          }
                          style={{
                            ...tint(
                              String(
                                lead.custom?.color.stops[0]!.color ??
                                  lead.params.color ??
                                  group?.color ??
                                  'var(--accent)',
                              ),
                            ),
                            left: x(c.start) + 1,
                            width: Math.max(3, width - 2),
                          }}
                        >
                          {(width >= textWidth + 22 || (iconOnly && width >= 18)) && <Glyph id={c.effect} />}
                          {!iconOnly && <span>{label}</span>}
                          {changeTimes(c, tm).map((at) => (
                            <i key={at} className="partChange" style={{ left: (at * w) / ms }} />
                          ))}
                          {c.blend && (
                            <i
                              className="blendIn"
                              style={{
                                width: Math.min(width - 2, (clockMs(c.blend.length, c.start, tm) * w) / ms),
                              }}
                            />
                          )}
                          <b data-edge="l" />
                          <b data-edge="r" />
                        </button>
                      );
                    })}
                </div>
              </div>
            );
          })
        )}
        <Playhead width={w} ms={ms} scroll={scroller.current} head={head} />
      </div>
    </div>
  );
});
