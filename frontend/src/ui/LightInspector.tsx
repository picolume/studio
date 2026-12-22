import { useEffect, useRef } from 'react';
import { levelPercent, toHex } from '../core/customEffect';
import { blendNames } from '../core/layers';
import type { LightTrace, PropScene, RGB } from '../core/render';
import { Num } from './kit';
import './effect.css';

const css = (rgb: readonly number[]) => 'rgb(' + rgb.map((v) => Math.round(v)).join(',') + ')';

/** Every light on one prop. Click one to see how its color came about. */
export function LightInspector({
  scene,
  cap,
  light,
  inspect,
  clipName,
}: {
  scene: PropScene;
  /** 0-255. */
  cap: number;
  light: number | null;
  inspect: (led: number) => void;
  clipName: (clipId: string) => string;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const { count } = scene;
  const limit = (rgb: RGB) => rgb.map((v) => (v * cap) / 255) as RGB;
  useEffect(() => {
    const cv = canvas.current!;
    const ctx = cv.getContext('2d')!;
    const pitch = cv.width / count;
    ctx.clearRect(0, 0, cv.width, cv.height);
    for (let i = 0; i < count; i++) {
      ctx.fillStyle = css(limit(scene.color(i)));
      ctx.fillRect(i * pitch, 0, Math.max(1, pitch - 2), cv.height);
    }
    if (light !== null && light < count) {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(light * pitch, cv.height - 5, Math.max(4, pitch - 2), 5);
    }
  });
  const facts = light !== null && light < count ? scene.explain(light) : null;
  return (
    <>
      <canvas
        ref={canvas}
        className="pickable"
        width={Math.max(1600, count)}
        height="32"
        aria-label="LED strip preview"
        title="Click a light to see where its color comes from"
        onClick={(e) => {
          const box = e.currentTarget.getBoundingClientRect();
          inspect(Math.max(0, Math.min(count - 1, Math.floor(((e.clientX - box.left) / box.width) * count))));
        }}
      />
      {facts && (
        <div className="lightFacts" role="group" aria-label="Where this color comes from">
          <div className="inline">
            Light
            <Num label="Light to explain" min={1} max={count} value={light! + 1} onValue={(n) => inspect(n - 1)} />
          </div>
          <ol>
            {facts.trace ? (
              <Trace trace={facts.trace} name={clipName} />
            ) : (
              <Row name="Nothing is playing" rgb={[0, 0, 0]} />
            )}
            {facts.dark && <Row name="Kept dark by the prop" rgb={[0, 0, 0]} />}
            <Row
              name="Shown"
              detail={['hardware limit ' + levelPercent(cap) + '%']}
              rgb={limit(facts.rgb)}
              total
            />
          </ol>
        </div>
      )}
    </>
  );
}
function Row({
  name,
  detail = [],
  rgb,
  total = false,
}: {
  name: string;
  detail?: string[];
  rgb: RGB;
  total?: boolean;
}) {
  return (
    <li className={total ? 'total' : ''}>
      <em style={{ background: css(rgb) }} />
      <span>
        <b>{name}</b>
        {detail.length > 0 && <small>{detail.join(' · ')}</small>}
      </span>
      <code>{toHex(rgb).toUpperCase()}</code>
    </li>
  );
}
function Trace({ trace, name }: { trace: LightTrace; name: (clipId: string) => string }) {
  const { blend } = trace;
  const looks = trace.rows.map((row, i) => <Row key={i} {...row} />);
  if (!blend) return <>{looks}</>;
  const share = Math.round(blend.amount * 1000) / 10;
  return (
    <>
      <li className="heading">
        Going out{blend.from ? ' · ' + name(blend.from.clipId) : ''}
        {blend.from ? (blend.hold ? ' · holding its last frame' : ' · still moving') : ''}
      </li>
      {blend.from ? <Trace trace={blend.from} name={name} /> : <Row name="Nothing was playing" rgb={[0, 0, 0]} />}
      <li className="heading">Coming in · {name(trace.clipId)}</li>
      {looks}
      <Row
        name={blendNames[blend.kind] + ' ' + share + '%'}
        detail={
          blend.kind === 'cross'
            ? [+(100 - share).toFixed(1) + '% going out + ' + share + '% coming in']
            : [blend.amount < 0.5 ? 'fading out' : 'fading in']
        }
        rgb={trace.rgb}
      />
    </>
  );
}
