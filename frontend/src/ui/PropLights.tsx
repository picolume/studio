import { useEffect, useRef } from 'react';
import type { Show } from '../core/model';
import { profileLights } from '../core/props';
import { buildFrameContext, propScene } from '../core/render';
import { tempoMapOf } from '../core/tempo';

/** One performer's prop at one instant. Without a time it is dark. */
export function PropLights({
  show,
  performer,
  ms,
  label,
}: {
  show: Show;
  performer: number;
  ms: number | null;
  label: string;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const person = show.performers[performer];
  const profile = show.profiles.find((p) => p.id === person?.profileId);
  useEffect(() => {
    const g = ref.current?.getContext('2d');
    if (!g || !profile) return;
    g.clearRect(0, 0, 480, 320);
    const { ledCount, design, brightnessCap } = profile;
    const row = Math.min(40, ledCount);
    const places = design
      ? profileLights(design, ledCount)
      : Array.from({ length: ledCount }, (_, i) => ({
          x: 20 + (440 * (i % row)) / Math.max(1, row - 1),
          y: 40 + 14 * Math.floor(i / row),
        }));
    const scene = ms === null ? null : propScene(buildFrameContext(show, tempoMapOf(show.tempo), ms), performer);
    places.forEach((p, i) => {
      if (!p) return;
      const rgb = scene ? scene.color(i).map((v) => (v * brightnessCap) / 255) : [0, 0, 0];
      g.fillStyle = `rgb(${rgb.join(',')})`;
      g.strokeStyle = '#3d465c';
      g.beginPath();
      g.arc(p.x, p.y, 4, 0, Math.PI * 2);
      g.fill();
      g.stroke();
    });
  }, [show, profile, performer, ms]);
  return <canvas ref={ref} width="480" height="320" role="img" aria-label={label} />;
}
