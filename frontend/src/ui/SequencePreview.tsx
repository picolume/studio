import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from 'lucide-react';
import type { HardwareProfile, SequenceStep, TempoSegment } from '../core/model';
import { profileLights } from '../core/props';
import { sequenceClips, totalBeats } from '../core/sequences';
import { tempoMapOf } from '../core/tempo';
import { evalClip } from '../core/render';
import {
  effectName,
  levelPercent,
  lightColor,
  momentAt,
  partHeights,
  sampleCustom,
  toHex,
} from '../core/customEffect';
import { forPart } from '../core/segments';
import { Btn, Num } from './kit';

export function SequencePreview({
  steps,
  tempo,
  start,
  leds,
  selected,
  part,
  profile,
  cue,
}: {
  steps: SequenceStep[];
  tempo: TempoSegment[];
  start: number;
  leds: number;
  selected: number;
  part: number;
  cue?: { at: number };
  profile?: HardwareProfile;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const shape = useRef<HTMLCanvasElement>(null);
  const [showShape, display] = useState(true);
  const design = profile?.design;
  // A sequence made for another count has no true position on this build.
  const fits = profile?.ledCount === leds;
  const points = useMemo(() => (design && fits ? profileLights(design, leds) : undefined), [design, fits, leds]);
  const [playing, play] = useState(false);
  const [light, inspect] = useState<number | null>(null);
  const tm = tempoMapOf(tempo);
  const clips = useMemo(() => sequenceClips(steps, '', start), [steps, start]);
  const origin = tm.beatToMs(start);
  const length = totalBeats(steps);
  const duration = tm.beatToMs(start + length) - origin;
  const focus = clips[selected]!;
  const offset = tm.beatToMs(focus.start) - origin;
  // Show motion at a representative frame until the first play or scrub.
  const [ms, seek] = useState<number | null>(null);
  useEffect(() => {
    seek(null);
  }, [offset, selected]);
  useLayoutEffect(() => {
    if (!cue) return;
    play(false);
    const span = tm.beatToMs(focus.start + focus.length) - origin - offset;
    seek(offset + Math.min(span - 0.001, (span * cue.at) / 100));
  }, [cue]);
  useLayoutEffect(() => {
    if (!playing) return;
    let frame = 0;
    let last = performance.now();
    function draw(now: number) {
      const elapsed = now - last;
      if (elapsed >= 25) {
        seek((t) => ((t ?? offset) + elapsed) % duration);
        last = now;
      }
      frame = requestAnimationFrame(draw);
    }
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, [playing, duration, offset]);

  const still = tm.beatToMs(focus.start + focus.length * 0.42);
  const now = ms === null ? still : origin + Math.min(ms, duration - 0.001);
  const clip = clips.find((c) => tm.beatToMs(c.start + c.length) > now) ?? clips[clips.length - 1]!;
  const position = tm.msToBeat(now) - start;
  useEffect(() => {
    const cv = canvas.current!;
    const ctx = cv.getContext('2d')!;
    const prop = shape.current?.getContext('2d');
    prop?.clearRect(0, 0, 960, 640);
    const timing = { startMs: tm.beatToMs(clip.start), endMs: tm.beatToMs(clip.start + clip.length) };
    const pitch = cv.width / leds;
    ctx.clearRect(0, 0, cv.width, cv.height);
    for (let i = 0; i < leds; i++) {
      const rgb = evalClip(clip, timing, tm, now, i, leds, 1, { x: 0, y: 0 }, fits ? design : undefined);
      ctx.fillStyle = 'rgb(' + rgb.map((v) => (v * (profile?.brightnessCap ?? 255)) / 255).join(',') + ')';
      const p = points?.[i];
      if (prop && p) {
        prop.fillStyle = ctx.fillStyle;
        prop.strokeStyle = '#3d465c';
        prop.lineWidth = 1;
        prop.beginPath();
        prop.arc(p.x * 2, p.y * 2, 6, 0, Math.PI * 2);
        prop.fill();
        prop.stroke();
      }
      ctx.fillRect(i * pitch, 0, Math.max(1, pitch - 2), cv.height);
    }
  }, [clip, now, leds, tm, points, showShape, profile]);
  const facts = light !== null && light < leds ? explain(light) : null;

  /** Says why one light looks the way it does right now, in the order the values apply. */
  function explain(led: number) {
    const timing = { startMs: tm.beatToMs(clip.start), endMs: tm.beatToMs(clip.start + clip.length) };
    const drawing = fits ? design : undefined;
    const cap = profile?.brightnessCap ?? 255;
    const rgb = evalClip(clip, timing, tm, now, led, leds, 1, { x: 0, y: 0 }, drawing);
    const final = toHex(rgb.map((v) => (v * cap) / 255));
    let from = 0;
    const own = clip.segments?.find((p) => led < from + p.leds || ((from += p.leds), false));
    const look = own ?? clip;
    const steps = [(own ? own.name + ' · ' : '') + effectName(look)];
    if (look.custom) {
      const count = own?.leds ?? leds;
      const s = sampleCustom(
        look.custom,
        momentAt(tm, timing.startMs, now),
        led - from,
        count,
        look.custom.color.along === 'height' ? partHeights(drawing, leds, from, count) : null,
      );
      steps.push('color ' + toHex(s.color).toUpperCase());
      const m = look.custom.motion;
      if (m) {
        const place =
          s.behind === null || s.behind >= m.head + m.trail
            ? 'away from the head'
            : s.behind < m.head
              ? 'on the head'
              : s.behind - m.head + 1 + ' behind the head';
        steps.push(place + ' ' + levelPercent(s.motion) + '%');
      }
      steps.push('brightness ' + levelPercent(s.brightness) + '%');
    }
    steps.push('hardware limit ' + levelPercent(cap) + '%');
    return { final, text: steps.join(' · ') };
  }

  return (
    <div className="seqPreview">
      <div className="between">
        {points && (
          <button className="active" onClick={() => display(!showShape)}>
            {showShape ? 'Hide prop' : 'Show prop'}
          </button>
        )}
        <h4>
          {clip.segments ? clip.segments.length + ' parts' : 'Whole strip'} · {leds} LEDs
        </h4>
        <span>
          {effectName(forPart(clip, part))} ·{' '}
          <span className="readout">
            {position.toFixed(2)} / {+length.toFixed(3)} beats
          </span>
        </span>
      </div>
      {design && !fits && (
        <p className="warning">
          Made for {leds} LEDs. {profile!.name} has {profile!.ledCount}, so its shape is hidden.
        </p>
      )}
      {points && showShape && (
        <canvas ref={shape} className="propPreview" width="960" height="640" aria-label="Animated prop preview" />
      )}
      <canvas
        ref={canvas}
        className="pickable"
        width={Math.max(1600, leds)}
        height="32"
        aria-label="LED strip preview"
        title="Click a light to see where its color comes from"
        onClick={(e) => {
          const box = e.currentTarget.getBoundingClientRect();
          inspect(Math.max(0, Math.min(leds - 1, Math.floor(((e.clientX - box.left) / box.width) * leds))));
        }}
      />
      {facts && (
        <div className="lightFacts inline" role="status">
          Light
          <Num label="Light to explain" min={1} max={leds} value={light! + 1} onValue={(n) => inspect(n - 1)} />
          <span>
            <em style={{ background: facts.final }} />
            {facts.text} → {facts.final.toUpperCase()}
          </span>
        </div>
      )}
      <div className="inline">
        <Btn title={playing ? 'Pause preview' : 'Loop preview'} onClick={() => play(!playing)}>
          {playing ? <Pause /> : <Play />}
        </Btn>
        <Btn title="Rewind preview" onClick={() => seek(0)}>
          <RotateCcw />
        </Btn>
        <div className="seqScrub grow">
          <div className="seqBar">
            {clips.map((c) => (
              <span
                key={c.id}
                style={{
                  flex: c.length,
                  background: lightColor(forPart(c, part)),
                  opacity: c === clip ? 1 : 0.45,
                }}
              />
            ))}
          </div>
          <input
            aria-label="Preview beat"
            type="range"
            min="0"
            max={length}
            step="any"
            value={position}
            onChange={(e) => {
              play(false);
              seek(tm.beatToMs(start + +e.target.value) - origin);
            }}
          />
        </div>
      </div>
    </div>
  );
}
