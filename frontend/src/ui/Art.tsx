import { useEffect, useRef } from 'react';
import { lightColor } from '../core/customEffect';
import { HEX_RE } from '../core/effects';
import type { Clip } from '../core/model';
import { evalClip, stripScene } from '../core/render';
import { stripLength } from '../core/segments';
import { TempoMap } from '../core/tempo';

const previewTempo = new TempoMap([{ startBeat: 0, bpm: 120, beatsPerMeasure: 4 }]);
/** An impression of an effect. A light count draws it at the size it was set up for. */
export function Art({
  clip,
  mini = false,
  leds,
  beats = 8,
  tm = previewTempo,
}: {
  clip: Clip;
  mini?: boolean;
  leds?: number;
  /** How much of it plays before it starts over. */
  beats?: number;
  tm?: TempoMap;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current!,
      c = cv.getContext('2d')!;
    const w = (cv.width = mini ? 256 : 580),
      h = (cv.height = mini ? 94 : 180);
    let raf = 0,
      last = 0;
    const draw = (now: number) => {
      if (!mini) raf = requestAnimationFrame(draw);
      if (now - last < 35) return;
      last = now;
      const n = mini ? 46 : 90;
      const endMs = tm.beatToMs(beats);
      const t = now % endMs;
      const sample = { ...clip, start: 0, length: beats };
      c.fillStyle = '#0d0c18';
      c.fillRect(0, 0, w, h);
      const base = lightColor(clip, '#995aff');
      const g = c.createRadialGradient(w * 0.5, h * 0.45, 1, w * 0.5, h * 0.45, w * 0.5);
      if (HEX_RE.test(base)) {
        g.addColorStop(0, base + '36');
        g.addColorStop(1, base + '00');
        c.fillStyle = g;
        c.fillRect(0, 0, w, h);
      }
      c.globalCompositeOperation = 'lighter';
      const seed = clip.effect.split('').reduce((a, b) => a + b.charCodeAt(0), 0);
      const size = leds ?? (clip.segments ? stripLength(clip.segments) : n);
      // Layers need the whole strip worked out, which a single effect does not.
      const scene = clip.layers && stripScene([sample], { tm, count: size, seed: 0 }, t);
      for (let j = 0; j < 13; j++) {
        for (let i = 0; i < n; i++) {
          const u = i / n,
            phase = u * 6.28 + j * 0.11 + seed + now * 0.00045;
          const v = Math.sin(phase * (1 + (seed % 4) * 0.18)) * 0.22 + 0.12 * Math.cos(phase * 2 + j * 0.07);
          const x = u * w,
            y = h * (0.5 + v + (j - 6) * 0.015);
          // Thirteen strands share the lights between two columns, so a short head is never missed.
          const led = size === n ? i : Math.min(size - 1, Math.floor(((i + (leds ? j / 13 : 0)) * size) / n));
          const rgb =
            scene?.color(led) ??
            evalClip(sample, { startMs: 0, endMs }, tm, t, led, size, j, { x: u * 100, y: 20 });
          const col = 'rgb(' + rgb.join(',') + ')';
          const k = 1 - Math.abs(j - 6) / 8;
          c.fillStyle = col;
          c.globalAlpha = k * 0.12;
          c.fillRect(x - 5, y - 5, 11, 11);
          c.globalAlpha = 0.16 + k * 0.74;
          c.fillRect(x, y, mini ? 2 : 3, mini ? 2 : 3);
          if (HEX_RE.test(base)) {
            c.globalAlpha = 0.23;
            c.fillStyle = base;
            c.fillRect(x, y, 2, 2);
          }
        }
      }
      c.globalAlpha = 1;
      c.globalCompositeOperation = 'source-over';
    };
    draw(mini ? 1250 : performance.now());
    if (!mini && raf === 0) raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [clip, mini, leds, beats, tm]);
  return <canvas ref={ref} className="art" aria-label="Effect illustration" />;
}
