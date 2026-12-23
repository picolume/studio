import { useEffect, useMemo, useRef, useState } from 'react';
import type { RoutePoint } from '../core/model';
import { ledPositions, partColors, profileLights } from '../core/props';
import { fitStroke, isLoop, onCubic, routeCurves, traceRoute, type Knot } from '../core/smooth';
import { CanvasTools, useCanvas, usePen } from './canvas';
import { drag } from './kit';
import { useReferences } from './planReference';
import type { DraftProp } from './PropDesigner';
import { ReferenceImage } from './ReferencePanel';

const size = { w: 480, h: 320, margin: 10 };
const most = 128;
const list = (points: readonly RoutePoint[]) => points.map((p) => p.x + ',' + p.y).join(' ');

/** Draws a prop by the path of its strip. It has a shape but no physical size. */
export function RouteCanvas({
  p,
  knots: saved,
  draw,
  curvy,
  finish,
  snap,
  testing,
  part,
  selected,
  pick,
  update,
}: {
  p: DraftProp;
  knots: readonly Knot[];
  draw: boolean;
  /** Clicks add smooth points. */
  curvy: boolean;
  finish: () => void;
  snap: boolean;
  testing: boolean;
  part: number;
  selected: number;
  pick: (i: number) => void;
  update: (v: readonly Knot[]) => void;
}) {
  const svg = useRef<SVGSVGElement>(null);
  const canvas = useCanvas(svg, { x: 0, y: 0, w: size.w, h: size.h }, { min: 20, max: size.w });
  const { view, k } = canvas;
  const [transient, preview] = useState<Knot[]>();
  const knots = transient ?? saved;
  const [head, advance] = useState(0);
  useEffect(() => {
    if (!testing) return;
    const id = setInterval(() => advance((t) => (t + 0.014) % 1), 32);
    return () => clearInterval(id);
  }, [testing]);
  const reference = useReferences((s) => s[p.id]);
  const leds = useMemo(
    () =>
      transient ? ledPositions(traceRoute(transient), p.ledCount ?? 0) : profileLights(p.design, p.ledCount ?? 0),
    [transient, p.design, p.ledCount],
  );
  const ends = useMemo(() => {
    let n = 0;
    return p.design.parts.map((a) => (n += a.leds));
  }, [p.design.parts]);
  const curves = useMemo(() => routeCurves(knots), [knots]);

  // The grid gets finer close up, and so does snapping.
  const step = [10, 5, 2, 1].find((s) => s / k <= 14) ?? 1;
  const inside = (v: number, max: number) => Math.max(size.margin, Math.min(max - size.margin, v));
  const within = (v: RoutePoint) => ({ x: inside(v.x, size.w), y: inside(v.y, size.h) });
  function location(e: { clientX: number; clientY: number }) {
    const at = canvas.locate(e);
    const round = (v: number) => (snap ? Math.round(v / step) * step : +v.toFixed(1));
    return within({ x: round(at.x), y: round(at.y) });
  }
  const near = (a: RoutePoint, b: RoutePoint) => Math.hypot(a.x - b.x, a.y - b.y) < 9 * k;
  const full = saved.length >= most;

  function add(e: { clientX: number; clientY: number }) {
    if (full) return;
    const at = location(e);
    const [first] = saved,
      last = saved.at(-1);
    if (first && saved.length > 2 && near(at, first)) {
      update([...saved, { ...first }]);
      pick(0);
      return finish();
    }
    if (last && last.x === at.x && last.y === at.y) return;
    update([...saved, { ...at, ...(curvy && { smooth: true }) }]);
    pick(saved.length);
  }
  function sketch(raw: RoutePoint[]) {
    if (most - saved.length < 4) return;
    const last = saved.at(-1);
    const joined = !!last && near(raw[0]!, last);
    if (joined) raw = [{ x: last.x, y: last.y }, ...raw.slice(1)];
    const fitted = fitStroke(raw, 4 * k, Math.min(48, most - saved.length)).map((v) => ({ ...v, ...within(v) }));
    if (fitted.length < 2) return;
    let next: Knot[] = fitted;
    if (saved.length) {
      const before = saved.slice(0, joined ? -1 : undefined);
      // Going on from a point keeps the line smooth there.
      next =
        joined && saved.length > 1
          ? [...before, ...fitted]
          : [...saved.slice(0, joined ? 0 : undefined), ...fitted];
      if (next.length > 3 && near(next.at(-1)!, next[0]!)) next = [...next.slice(0, -1), { ...next[0]! }];
    }
    update(next);
    pick(isLoop(next) ? 0 : next.length - 1);
    if (isLoop(next)) finish();
  }
  const pen = usePen(canvas, { point: add, stroke: sketch, stop: finish }, draw);
  const ghost =
    draw && pen.hover && saved.length && !full
      ? traceRoute([
          ...saved,
          saved.length > 2 && near(pen.hover, saved[0]!)
            ? { ...saved[0]! }
            : { ...within(pen.hover), ...(curvy && { smooth: true }) },
        ])
      : undefined;
  const picked = knots[selected];

  let group = 0;
  return (
    <div className="canvasWrap">
      <CanvasTools canvas={canvas} spot={picked} />
      <svg
        className="routeCanvas"
        aria-label="Draw LED route"
        viewBox={[view.x, view.y, view.w, view.h].join(' ')}
        ref={svg}
        style={{ cursor: canvas.cursor ?? (draw ? undefined : 'grab') }}
        {...canvas.surface}
        {...pen.track}
        onPointerDown={(e) => (draw ? pen.down(e) : canvas.move(e))}
      >
        <defs>
          <pattern
            id="propGrid"
            x={-step}
            y={-step}
            width={2 * step}
            height={2 * step}
            patternUnits="userSpaceOnUse"
          >
            <circle cx={step} cy={step} r={0.95 * k} fill="#384359" />
          </pattern>
        </defs>
        <ReferenceImage reference={reference} />
        <rect
          width={size.w}
          height={size.h}
          fill="url(#propGrid)"
          stroke="#1f2738"
          strokeWidth={k}
          pointerEvents="none"
        />
        {knots.slice(1).map((v, i) => (
          <polyline
            key={i}
            data-span={i}
            points={list(
              curves[i] ? Array.from({ length: 25 }, (_, j) => onCubic(curves[i]!, j / 24)) : [knots[i]!, v],
            )}
            fill="none"
            stroke="#243143"
            strokeWidth={8 * k}
            strokeLinecap="round"
            strokeLinejoin="round"
            style={{ cursor: draw ? undefined : 'copy' }}
            onPointerDown={(e) => {
              if (draw) return;
              e.stopPropagation();
              if (full) return;
              const next = saved.slice();
              next.splice(i + 1, 0, { ...location(e), ...(curves[i] && { smooth: true }) });
              update(next);
              pick(i + 1);
            }}
          />
        ))}
        <g pointerEvents="none">
          {leds.map((led, i) => {
            if (i >= ends[group]!) group++;
            if (!led) return null;
            const active = testing ? (head - i / leds.length + 1) % 1 < 0.11 : part === group;
            return (
              <circle
                key={i}
                cx={led.x}
                cy={led.y}
                r={(active ? 2.8 : 2.3) * k}
                fill={partColors[group % partColors.length]}
                opacity={active ? 1 : testing ? 0.15 : 0.6}
              />
            );
          })}
          {ghost && (
            <polyline
              points={list(ghost)}
              fill="none"
              stroke="#81c1ff"
              strokeWidth={1.5 * k}
              strokeDasharray={`${5 * k} ${4 * k}`}
            />
          )}
          {pen.stroke && (
            <polyline
              points={list(pen.stroke)}
              fill="none"
              stroke="#ba8aff"
              strokeWidth={3 * k}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}
        </g>
        {knots.map((v, i) => {
          // Both ends of a closed route are one point.
          const on =
            i === selected || (isLoop(knots) && !(i % (knots.length - 1)) && !(selected % (knots.length - 1)));
          const r = (on ? 6 : 4.5) * k;
          return (
            <rect
              key={i}
              data-knot={i}
              x={v.x - r}
              y={v.y - r}
              width={2 * r}
              height={2 * r}
              rx={v.smooth ? r : r / 4}
              fill={on ? '#f3f8ff' : '#111824'}
              stroke="#81c1ff"
              strokeWidth={1.8 * k}
              style={{ cursor: draw ? undefined : 'grab' }}
              onDoubleClick={() => {
                if (draw) return;
                const loop = isLoop(saved) && !(i % (saved.length - 1));
                update(
                  saved.map(({ x, y, smooth }, j) => ({
                    x,
                    y,
                    ...((j === i || (loop && !(j % (saved.length - 1))) ? !v.smooth : smooth) && { smooth: true }),
                  })),
                );
              }}
              onPointerDown={(e) => {
                if (draw) return;
                e.stopPropagation();
                pick(i);
                const loop = isLoop(saved) && !(i % (saved.length - 1));
                let next: Knot[] | undefined;
                drag(
                  e,
                  (_, __, event) => {
                    const at = location(event);
                    // Both ends of a closed route are one point.
                    next = saved.map((o, j) =>
                      j === i || (loop && !(j % (saved.length - 1))) ? { ...o, ...at } : o,
                    );
                    preview(next);
                  },
                  (cancel) => {
                    preview(undefined);
                    if (!cancel && next) update(next);
                  },
                );
              }}
            />
          );
        })}
        {knots[0] && (
          <text
            x={Math.min(size.w - 58 * k, knots[0].x + 10 * k)}
            y={Math.max(16 * k, knots[0].y - 10 * k)}
            fill="#ebf4ff"
            fontSize={11 * k}
            pointerEvents="none"
          >
            LED 1
          </text>
        )}
      </svg>
    </div>
  );
}
