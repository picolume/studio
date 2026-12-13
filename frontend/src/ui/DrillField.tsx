import { useLayoutEffect, useMemo, useRef, useState, type PointerEvent } from 'react';
import { Minus, Plus, Tags, Maximize2, RotateCcw } from 'lucide-react';
import { shiftPositions } from '../core/drillEdit';
import { FIELD, type DrillSet, type Show } from '../core/model';
import { Btn, drag, Num } from './kit';
import { clamp } from './session';
import { projection, scenery } from './stadium';

type Positions = DrillSet['positions'];
const origin = { zoom: 1, dx: 0, dy: 0 };

export function DrillField({
  show,
  positions,
  move,
  reset,
  changed,
}: {
  show: Show;
  positions: Positions;
  move: (points: Positions) => void;
  reset: () => void;
  changed: boolean;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [size, resize] = useState({ w: 1, h: 55 });
  const [view, pan] = useState(origin);
  const [labels, toggle] = useState(false);
  const [selected, select] = useState<string[]>([]);
  const colors = new Map(show.sections.map((s) => [s.id, s.color]));
  const lens = useMemo(() => ({ ...size, ...view, camera: 'Overhead' as const, grid: true }), [size, view]);
  const { project, invert } = projection(lens);
  const { w, h } = size;
  const focus = selected.length === 1 ? show.performers.find((p) => p.id === selected[0]) : undefined;
  const spot = focus && positions[focus.id];
  const diameter = clamp(
    (show.performers.length > 80 ? 12 : 17) * Math.sqrt(w / 1000) * Math.sqrt(view.zoom),
    show.performers.length > 80 ? 11 : 16,
    26,
  );

  useLayoutEffect(() => {
    const el = canvas.current!;
    const observe = new ResizeObserver(() => {
      resize({ w: el.clientWidth, h: Math.max(55, el.clientHeight) });
      pan(origin);
    });
    observe.observe(el);
    return () => observe.disconnect();
  }, []);
  useLayoutEffect(() => {
    const el = canvas.current!;
    const scale = Math.min(devicePixelRatio, 2);
    el.width = Math.round(w * scale);
    el.height = Math.round(h * scale);
    const c = el.getContext('2d')!;
    c.scale(scale, scale);
    scenery(c, lens);
  }, [w, h, lens]);

  function zoomBy(factor: number, target = spot ? project(spot) : { x: w / 2, y: h / 2 }) {
    pan((v) => {
      const zoom = clamp(v.zoom * factor, 1, 6);
      const edge = (zoom - 1) / 2;
      const offset = (at: number, span: number, d: number) =>
        clamp((at - span / 2) * (1 - zoom / v.zoom) + (d * zoom) / v.zoom, -span * edge, span * edge);
      return { zoom, dx: offset(target.x, w, v.dx), dy: offset(target.y, h, v.dy) };
    });
  }
  function background(e: PointerEvent<HTMLDivElement>) {
    if (e.button !== 0) return;
    let moved = false;
    const edge = (view.zoom - 1) / 2;
    drag(
      e,
      (x, y) => {
        if (Math.abs(x) + Math.abs(y) < 3 && !moved) return;
        moved = true;
        pan({ ...view, dx: clamp(view.dx + x, -w * edge, w * edge), dy: clamp(view.dy + y, -h * edge, h * edge) });
      },
      (cancel) => {
        if (cancel) pan(view);
        else if (!moved) select([]);
      },
    );
  }
  function grab(e: PointerEvent<HTMLButtonElement>, id: string) {
    e.stopPropagation();
    if (e.button !== 0) return;
    const has = selected.includes(id);
    const ids = e.shiftKey ? (has ? selected.filter((s) => s !== id) : [...selected, id]) : has ? selected : [id];
    select(ids);
    if (!ids.includes(id)) return;
    const start = positions[id]!;
    const point = project(start);
    drag(
      e,
      (dx, dy) => {
        const to = invert(point.x + dx, point.y + dy);
        move(shiftPositions(positions, ids, { x: to.x - start.x, y: to.y - start.y }));
      },
      (cancel) => {
        if (cancel) move(Object.fromEntries(ids.map((key) => [key, positions[key]!])));
      },
    );
  }
  return (
    <div className="drillField">
      <div className="fieldTools between">
        <div className="inline">
          <span>{selected.length ? selected.length + ' selected' : show.performers.length + ' performers'}</span>
          <Btn title="Performer labels" active={labels} onClick={() => toggle(!labels)}>
            <Tags /> Labels
          </Btn>
        </div>
        <div className="inline">
          <Btn title="Zoom field out" disabled={view.zoom === 1} onClick={() => zoomBy(1 / 1.3)}>
            <Minus />
          </Btn>
          <span className="mono">{Math.round(view.zoom * 100)}%</span>
          <Btn title="Zoom field in" disabled={view.zoom === 6} onClick={() => zoomBy(1.3)}>
            <Plus />
          </Btn>
          <Btn title="Fit field" onClick={() => pan(origin)}>
            <Maximize2 /> Fit
          </Btn>
        </div>
      </div>
      <div
        className="drillSurface"
        role="group"
        aria-label="Drill set preview"
        style={{ cursor: view.zoom > 1 ? 'grab' : 'default' }}
        onPointerDown={background}
        onWheel={(e) => {
          const area = e.currentTarget.getBoundingClientRect();
          zoomBy(e.deltaY < 0 ? 1.15 : 1 / 1.15, { x: e.clientX - area.left, y: e.clientY - area.top });
        }}
      >
        <canvas ref={canvas} aria-hidden="true" />
        {show.performers.map((p) => {
          const pos = positions[p.id];
          if (!pos) return null;
          const pt = project(pos);
          const active = selected.includes(p.id);
          const area = Math.max(24, diameter + 5);
          return (
            <button
              key={p.id}
              type="button"
              className="drillDot"
              aria-label={p.label}
              aria-pressed={active}
              title={p.label + ' · X ' + +pos.x.toFixed(2) + ' · Y ' + +pos.y.toFixed(2) + ' yd'}
              style={{ left: pt.x, top: pt.y, width: area, height: area }}
              onPointerDown={(e) => grab(e, p.id)}
              onClick={(e) => {
                if (!e.detail) select([p.id]);
              }}
              onKeyDown={(e) => {
                const step = e.shiftKey ? 1 : 0.1;
                const x = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0;
                const y = e.key === 'ArrowDown' ? -step : e.key === 'ArrowUp' ? step : 0;
                if (!x && !y) return;
                e.preventDefault();
                const ids = active ? selected : [p.id];
                select(ids);
                move(shiftPositions(positions, ids, { x, y }));
              }}
            >
              <span
                style={{
                  background: colors.get(p.sectionId ?? '') ?? 'var(--accent)',
                  width: diameter,
                  height: diameter,
                }}
              />
              {(labels || active) && <b>{p.label}</b>}
            </button>
          );
        })}
      </div>
      <div className="fieldStatus between">
        {focus && spot ? (
          <div className="inline" key={focus.id}>
            <strong>{focus.label}</strong>X{' '}
            <Num
              label="X from left goal line"
              unit="yd"
              value={spot.x}
              step={0.1}
              max={FIELD.length}
              onValue={(x) => move({ [focus.id]: { ...spot, x } })}
            />
            Y{' '}
            <Num
              label="Y from front sideline"
              unit="yd"
              value={spot.y}
              step={0.1}
              max={FIELD.width}
              onValue={(y) => move({ [focus.id]: { ...spot, y } })}
            />
          </div>
        ) : (
          <span>
            {selected.length
              ? 'Drag a selected performer to move the group.'
              : 'Drag performers to position them. Shift-click to select several.'}
          </span>
        )}
        <button onClick={reset} disabled={!changed}>
          <RotateCcw size={14} />
          Reset positions
        </button>
      </div>
    </div>
  );
}
