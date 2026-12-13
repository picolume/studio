import { useEffect, useMemo, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from 'lucide-react';
import type { SequenceStep, TempoSegment } from '../core/model';
import { sequenceClips, totalBeats } from '../core/sequences';
import { tempoMapOf } from '../core/tempo';
import { evalClip } from '../core/render';
import { EFFECTS } from '../core/effects';
import { forPart } from '../core/segments';
import { Btn } from './kit';

export function SequencePreview({
  steps,
  tempo,
  start,
  leds,
  selected,
  part,
}: {
  steps: SequenceStep[];
  tempo: TempoSegment[];
  start: number;
  leds: number;
  selected: number;
  part: number;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [playing, play] = useState(false);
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
  useEffect(() => {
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
    const timing = { startMs: tm.beatToMs(clip.start), endMs: tm.beatToMs(clip.start + clip.length) };
    const pitch = cv.width / leds;
    ctx.clearRect(0, 0, cv.width, cv.height);
    for (let i = 0; i < leds; i++) {
      const rgb = evalClip(clip, timing, tm, now, i, leds, 1, { x: 0, y: 0 });
      ctx.fillStyle = 'rgb(' + rgb.join(',') + ')';
      ctx.fillRect(i * pitch, 0, Math.max(1, pitch - 2), cv.height);
    }
  }, [clip, now, leds, tm]);

  return (
    <div className="seqPreview">
      <div className="between">
        <h4>
          {clip.segments ? clip.segments.length + ' parts' : 'Whole strip'} · {leds} LEDs
        </h4>
        <span>
          {EFFECTS[forPart(clip, part).effect]!.name} ·{' '}
          <span className="readout">
            {position.toFixed(2)} / {+length.toFixed(3)} beats
          </span>
        </span>
      </div>
      <canvas ref={canvas} width={Math.max(1600, leds)} height="32" aria-label="LED strip preview" />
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
                  background: String(forPart(c, part).params.color ?? '#af80ff'),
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
