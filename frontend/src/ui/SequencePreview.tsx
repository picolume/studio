import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from 'lucide-react';
import type { HardwareProfile, SequenceStep, TempoSegment } from '../core/model';
import { profileLights } from '../core/props';
import { sequenceClips, totalBeats } from '../core/sequences';
import { tempoMapOf } from '../core/tempo';
import { stripScene, type LayerView } from '../core/render';
import { effectName, lightColor } from '../core/customEffect';
import { forPart } from '../core/segments';
import { Btn } from './kit';
import { LightInspector } from './LightInspector';

export function SequencePreview({
  steps,
  tempo,
  start,
  leds,
  selected,
  part,
  profile,
  cue,
  view = null,
  autoPlay = false,
  comparison,
}: {
  steps: SequenceStep[];
  tempo: TempoSegment[];
  start: number;
  leds: number;
  selected: number;
  part: number;
  cue?: { at: number };
  view?: LayerView | null;
  profile?: HardwareProfile;
  autoPlay?: boolean;
  /** A second strip on this preview's clock, including when paused or scrubbing. */
  comparison?: { caption: string; steps: SequenceStep[] };
}) {
  const shape = useRef<HTMLCanvasElement>(null);
  const [showShape, display] = useState(true);
  const design = profile?.design;
  // A sequence made for another count has no true position on this build.
  const fits = profile?.ledCount === leds;
  const points = useMemo(() => (design && fits ? profileLights(design, leds) : undefined), [design, fits, leds]);
  const [playing, play] = useState(autoPlay);
  const [light, inspect] = useState<number | null>(null);
  const tm = tempoMapOf(tempo);
  const clips = useMemo(() => sequenceClips(steps, '', start), [steps, start]);
  const prior = useMemo(() => comparison && sequenceClips(comparison.steps, '', start), [comparison, start]);
  const [priorLight, inspectPrior] = useState<number | null>(null);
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
  const fitted = fits ? profile : undefined;
  const cap = profile?.brightnessCap ?? 255;
  // Steps are placed as clips, so a layer view names the clip made from its step.
  const step = view ? +view.clipId.slice(4) : -1;
  const scene = stripScene(
    clips,
    { tm, count: leds, seed: 1, design: fitted?.design, dark: fitted?.dark },
    now,
    view && clips[step] ? { ...view, clipId: clips[step].id } : null,
  );
  useEffect(() => {
    const prop = shape.current?.getContext('2d');
    prop?.clearRect(0, 0, 960, 640);
    if (!prop || !points) return;
    points.forEach((p, i) => {
      if (!p) return;
      prop.fillStyle =
        'rgb(' +
        scene
          .color(i)
          .map((v) => (v * cap) / 255)
          .join(',') +
        ')';
      prop.strokeStyle = '#3d465c';
      prop.lineWidth = 1;
      prop.beginPath();
      prop.arc(p.x * 2, p.y * 2, 6, 0, Math.PI * 2);
      prop.fill();
      prop.stroke();
    });
  }, [clips, now, leds, tm, points, showShape, profile, view]);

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
      {prior && comparison && (
        <>
          <h4>{comparison.caption}</h4>
          <LightInspector
            scene={stripScene(
              prior,
              { tm, count: leds, seed: 1, design: fitted?.design, dark: fitted?.dark },
              now,
              null,
            )}
            cap={cap}
            light={priorLight}
            inspect={inspectPrior}
            clipName={() => comparison.caption}
          />
          <h4>Current version</h4>
        </>
      )}
      <LightInspector
        scene={scene}
        cap={cap}
        light={light}
        inspect={inspect}
        clipName={(id) => 'step ' + (clips.findIndex((c) => c.id === id) + 1)}
      />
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
