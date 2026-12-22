import { useEffect, useRef } from 'react';
import { peakRange } from '../core/audio';
import type { Landmark } from '../core/landmarks';
import { momentShowMs, offsetOf } from '../core/music';
import type { Show } from '../core/model';
import { tempoMapOf } from '../core/tempo';
import { useAudio } from '../state/audio';
import { seekMs } from '../state/commands';
import { useEditor } from '../state/store';
import { drag } from './kit';

const SPAN = 8000;
/** The recording around the playhead, or all of it, with counts, moments and suggestions. */
export function MusicWave({ show, open, whole = false }: { show: Show; open: Landmark[]; whole?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const peaks = useAudio((s) => s.peaks);
  const tm = tempoMapOf(show.tempo),
    offset = offsetOf(show),
    length = tm.beatToMs(show.lengthBeats);
  const total = Math.max(length, peaks ? peaks.durationMs - offset : 0);
  const range = (now: number) =>
    (whole ? [Math.min(0, -offset), total] : [now - SPAN / 2, now + SPAN / 2]) as [number, number];
  useEffect(() => {
    const cv = ref.current!;
    const c = cv.getContext('2d')!;
    let last = '';
    function draw() {
      const now = useEditor.getState().playheadMs;
      const w = cv.clientWidth * devicePixelRatio,
        h = cv.clientHeight * devicePixelRatio;
      const key = [now, w, h].join();
      if (key === last || !w) return;
      last = key;
      cv.width = w;
      cv.height = h;
      const [from, to] = range(now);
      const x = (ms: number) => ((ms - from) / (to - from)) * w;
      const px = devicePixelRatio;
      const css = getComputedStyle(cv);
      const color = (name: string) => css.getPropertyValue(name).trim();
      c.font = 11 * px + 'px sans-serif';
      for (const p of show.music?.phrases ?? []) {
        const a = x(tm.beatToMs(p.start)),
          b = x(tm.beatToMs(p.end));
        c.fillStyle = color('--accent-panel');
        c.fillRect(a, h - 15 * px, b - a - px, 15 * px);
        c.save();
        c.beginPath();
        c.rect(a, 0, b - a - px, h);
        c.clip();
        c.fillStyle = color('--accent-hover');
        c.fillText(p.label, Math.max(a, 0) + 5 * px, h - 4 * px);
        c.restore();
      }
      if (!whole) {
        for (
          let b = Math.max(0, Math.ceil(tm.msToBeat(from)));
          b <= show.lengthBeats && tm.beatToMs(b) <= to;
          b++
        ) {
          const p = tm.position(b),
            down = Math.abs(p.count - 1) < 1e-6;
          c.fillStyle = down ? '#66708c' : '#343a4a';
          c.fillRect(x(tm.beatToMs(b)), 0, px, h);
          if (down) c.fillText(String(p.measure), x(tm.beatToMs(b)) + 4 * px, 11 * px);
        }
      }
      if (peaks) {
        c.fillStyle = '#919db8';
        const mid = h * 0.48;
        for (let i = 0; i < w; i += 2 * px) {
          const r = peakRange(
            peaks,
            from + (i / w) * (to - from) + offset,
            from + ((i + 2 * px) / w) * (to - from) + offset,
          );
          if (!r) continue;
          const amp = Math.max(px / 2, Math.max(-r[0], r[1]) * h * 0.36);
          c.fillRect(i, mid - amp, 1.4 * px, amp * 2);
        }
      }
      c.setLineDash([3 * px, 3 * px]);
      c.strokeStyle = '#ffb454';
      for (const l of open) {
        c.beginPath();
        c.moveTo(x(l.ms - offset), 14 * px);
        c.lineTo(x(l.ms - offset), h);
        c.stroke();
      }
      c.setLineDash([]);
      for (const m of show.music?.moments ?? []) {
        const at = momentShowMs(show, m);
        // Lights up as it passes, so an early or late one is easy to notice.
        const passing = now >= at && now < at + 180;
        c.fillStyle = m.keeps === 'time' ? '#3ddc84' : color('--accent-hover');
        c.fillRect(x(at) - (passing ? 2 : 0.5) * px, 0, (passing ? 4 : 1.5) * px, h);
        if (!whole) c.fillText(m.label, x(at) + 5 * px, 24 * px);
      }
      c.fillStyle = '#ff6b81';
      c.fillRect(x(now) - px / 2, 0, 1.5 * px, h);
    }
    draw();
    const stop = useEditor.subscribe(draw);
    const ro = new ResizeObserver(draw);
    ro.observe(cv);
    return () => {
      stop();
      ro.disconnect();
    };
  }, [show, peaks, open, whole]);
  return (
    <canvas
      ref={ref}
      className={whole ? 'musicWave whole' : 'musicWave'}
      role="img"
      aria-label={whole ? 'The whole recording' : 'The recording around the playhead'}
      onPointerDown={(e) => {
        const el = e.currentTarget;
        const from = range(useEditor.getState().playheadMs);
        const go = (x: number) => {
          const box = el.getBoundingClientRect();
          seekMs(from[0] + ((x - box.left) / box.width) * (from[1] - from[0]));
        };
        go(e.clientX);
        if (whole) drag(e, (_, __, ev) => go(ev.clientX));
      }}
    />
  );
}
