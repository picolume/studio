import { useEffect, useRef, useState, type PointerEvent as ReactPointer, type RefObject } from 'react';
import { Maximize, ZoomIn, ZoomOut } from 'lucide-react';
import type { RoutePoint } from '../core/model';
import { Btn, drag } from './kit';

/** A part of a drawing, in the coordinates of its SVG. y grows down. */
export type Box = { x: number; y: number; w: number; h: number };

const typing = (el: EventTarget | null) =>
  el instanceof HTMLElement && !!el.closest('input:not([type="checkbox"], [type="range"]), textarea, select');

/**
 * Zoom and movement for a drawing. It frames everything until somebody zooms,
 * moves or draws. From then on only they move it, so a point never slides away
 * from under the pointer.
 */
export function useCanvas(svg: RefObject<SVGSVGElement>, fit: Box, limits: { min: number; max: number }) {
  const [kept, keep] = useState<{ box: Box; chosen: boolean }>();
  const [size, measure] = useState<{ w: number; h: number }>();
  const [moving, grab] = useState(false);
  const [space, press] = useState(false);
  const view = kept?.box ?? fit;
  const now = useRef({ view, limits });
  now.current = { view, limits };

  function locate(e: { clientX: number; clientY: number }): RoutePoint {
    const { x, y } = new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.current!.getScreenCTM()!.inverse());
    return { x, y };
  }
  function zoom(by: number, about?: RoutePoint) {
    const { view, limits } = now.current;
    const w = Math.max(limits.min, Math.min(limits.max, view.w / by));
    const scale = w / view.w;
    if (Math.abs(scale - 1) < 1e-9) return;
    const at = about ?? { x: view.x + view.w / 2, y: view.y + view.h / 2 };
    const box = {
      x: at.x - (at.x - view.x) * scale,
      y: at.y - (at.y - view.y) * scale,
      w,
      h: view.h * scale,
    };
    // Several wheel steps can arrive before the next render.
    now.current.view = box;
    keep({ box, chosen: true });
  }
  useEffect(() => {
    const el = svg.current;
    if (!el) return;
    // React listens passively, which would scroll the window as well.
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      const lines = e.deltaMode ? 30 : 1;
      zoom(Math.exp(-Math.max(-160, Math.min(160, e.deltaY * lines)) * (e.ctrlKey ? 0.01 : 0.0016)), locate(e));
    };
    el.addEventListener('wheel', wheel, { passive: false });
    const watch =
      typeof ResizeObserver === 'undefined'
        ? undefined
        : new ResizeObserver(() => measure({ w: el.clientWidth, h: el.clientHeight }));
    watch?.observe(el);
    let over = false;
    const enter = () => void (over = true),
      leave = () => void (over = false);
    el.addEventListener('pointerenter', enter);
    el.addEventListener('pointerleave', leave);
    // The button used last still has the focus, and Space would press it.
    const key = (e: KeyboardEvent) => {
      if (e.code !== 'Space' || typing(e.target)) return;
      if (e.type === 'keyup') press(false);
      if (!over) return;
      e.preventDefault();
      e.stopPropagation();
      if (e.type === 'keydown') press(true);
    };
    const drop = () => press(false);
    window.addEventListener('keydown', key, true);
    window.addEventListener('keyup', key, true);
    window.addEventListener('blur', drop);
    return () => {
      el.removeEventListener('wheel', wheel);
      watch?.disconnect();
      el.removeEventListener('pointerenter', enter);
      el.removeEventListener('pointerleave', leave);
      window.removeEventListener('keydown', key, true);
      window.removeEventListener('keyup', key, true);
      window.removeEventListener('blur', drop);
    };
    // Everything it uses reads the latest view from a ref.
  }, []);

  function move(e: ReactPointer) {
    e.preventDefault();
    e.stopPropagation();
    const from = now.current.view;
    const across = svg.current!.getScreenCTM()!.a || 1;
    grab(true);
    drag(
      e,
      (dx, dy) => keep({ box: { ...from, x: from.x - dx / across, y: from.y - dy / across }, chosen: true }),
      () => grab(false),
    );
  }
  const scale = size?.w && size.h ? Math.min(size.w / view.w, size.h / view.h) : 0;
  return {
    view,
    /** One unit for handles, lines and text. They look the same size at every zoom. */
    k: scale ? 1.15 / scale : view.w / 480,
    zoom,
    /** Frames everything again. */
    reset: () => keep(undefined),
    framed: !kept || (['x', 'y', 'w', 'h'] as const).every((key) => Math.abs(view[key] - fit[key]) < fit.w * 1e-6),
    closest: view.w <= limits.min * 1.001,
    farthest: view.w >= limits.max / 1.001,
    /** Stops the drawing from moving while somebody draws on it. */
    hold: () => keep((k) => k ?? { box: view, chosen: false }),
    /** Frames everything after a typed change, unless somebody chose this view. */
    settle: () => keep((k) => (k?.chosen ? k : undefined)),
    /** Brings a point into view when it is outside. */
    show(p: RoutePoint) {
      const v = now.current.view;
      if (p.x > v.x && p.x < v.x + v.w && p.y > v.y && p.y < v.y + v.h) return;
      keep({ box: { ...v, x: p.x - v.w / 2, y: p.y - v.h / 2 }, chosen: true });
    },
    locate,
    move,
    cursor: moving ? 'grabbing' : space ? 'grab' : undefined,
    /** Space, the middle button or the right button moves the view, even while drawing. */
    surface: {
      onPointerDownCapture(e: ReactPointer) {
        if (e.button || space) move(e);
      },
      onContextMenu: (e: { preventDefault: () => void }) => e.preventDefault(),
      // The middle button would start Windows scrolling.
      onMouseDown: (e: { button: number; preventDefault: () => void }) => {
        if (e.button === 1) e.preventDefault();
      },
    },
  };
}
export type Canvas = ReturnType<typeof useCanvas>;

export function CanvasTools({ canvas, spot }: { canvas: Canvas; spot?: RoutePoint }) {
  return (
    <div className="canvasTools">
      <Btn title="Zoom out" disabled={canvas.farthest} onClick={() => canvas.zoom(1 / 1.5)}>
        <ZoomOut />
      </Btn>
      <Btn title="Fit whole prop" disabled={canvas.framed} onClick={canvas.reset}>
        <Maximize />
      </Btn>
      <Btn title="Zoom in" disabled={canvas.closest} onClick={() => canvas.zoom(1.5, spot)}>
        <ZoomIn />
      </Btn>
    </div>
  );
}

const penKey = 'PicoLume.designer.pen';
/** Whether a click adds a smooth point or a corner. Remembered, as with any pen. */
export function usePenStyle() {
  const [smooth, choose] = useState(() => localStorage.getItem(penKey) === 'smooth');
  return [
    smooth,
    (next: boolean) => {
      choose(next);
      localStorage.setItem(penKey, next ? 'smooth' : 'straight');
    },
  ] as const;
}
export function PenStyle({ smooth, choose }: { smooth: boolean; choose: (smooth: boolean) => void }) {
  return (
    <div className="planModes" role="group" aria-label="Line between clicks">
      {[false, true].map((v) => (
        <button
          key={String(v)}
          aria-pressed={smooth === v}
          className={smooth === v ? 'active' : 'soft'}
          onClick={() => choose(v)}
        >
          {v ? 'Curved' : 'Straight'}
        </button>
      ))}
    </div>
  );
}

/** One pen for both ways to draw. A click adds a point, and a press that travels draws freehand. */
export function usePen(
  canvas: Canvas,
  on: {
    point: (e: { clientX: number; clientY: number }) => void;
    stroke: (points: RoutePoint[]) => void;
    stop: () => void;
  },
  drawing: boolean,
) {
  const [stroke, trail] = useState<RoutePoint[]>();
  const [hover, aim] = useState<RoutePoint>();
  const stop = useRef(on.stop);
  stop.current = on.stop;
  useEffect(() => {
    if (!drawing) return aim(undefined);
    // Escape puts the pen down first. Another one closes the window.
    const key = (e: KeyboardEvent) => {
      if ((e.key !== 'Escape' && e.key !== 'Enter') || typing(e.target)) return;
      if (e.key === 'Enter' && e.target instanceof HTMLButtonElement) return;
      e.preventDefault();
      e.stopPropagation();
      stop.current();
    };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  }, [drawing]);
  return {
    stroke,
    hover: stroke ? undefined : hover,
    down(e: ReactPointer) {
      canvas.hold();
      const at = { clientX: e.clientX, clientY: e.clientY };
      const points = [canvas.locate(at)];
      let free = false;
      drag(
        e,
        (dx, dy, event) => {
          free ||= Math.hypot(dx, dy) > 6;
          // A fast hand moves several steps between two frames.
          const steps = event.getCoalescedEvents?.() ?? [];
          for (const step of steps.length ? steps : [event]) points.push(canvas.locate(step));
          if (free) trail(points.slice());
        },
        (cancel) => {
          trail(undefined);
          if (cancel) return;
          if (free) on.stroke(points);
          else on.point(at);
        },
      );
    },
    track: {
      onPointerMove: (e: ReactPointer) => {
        if (drawing) aim(canvas.locate(e));
      },
      onPointerLeave: () => aim(undefined),
    },
  };
}
