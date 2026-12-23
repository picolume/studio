import { useLayoutEffect, useRef, useState, type MouseEvent, type PointerEvent } from 'react';
import {
  Grid3x3,
  Sun,
  Tags,
  Maximize,
  Minimize,
  Minus,
  Plus,
  ChevronLeft,
  ChevronRight,
  Video,
  Layers,
  ScanLine,
  Shapes,
  Users,
  Group,
  X,
} from 'lucide-react';
import { projection, render, scenery, type Pin, type Lens } from './stadium';
import { useEditor, beginGesture } from '../state/store';
import { positionAt, sortedSets, drillStateAt } from '../core/drill';
import { placeSet } from '../core/studio';
import { setPlaying } from '../state/commands';
import { buildFrameContext, activeClip } from '../core/render';
import { tempoMapOf } from '../core/tempo';
import { Btn, drag, Menu } from './kit';
import { useSpace, space, get, clamp, seek, formationBeat, select, selectAll, mode } from './session';
import { contextMenu } from './ContextMenu';
import { groupSelection } from './Modes';
import type { Show } from '../core/model';

const origin = { zoom: 1, dx: 0, dy: 0 };
export function Stage() {
  const { camera, labels, grid, propGlow, expanded, selected, mode: workspace, layerView } = useSpace();
  const edit = workspace === 'Formation';
  const strips = camera === 'Strips';
  const canvas = useRef<HTMLCanvasElement>(null);
  const pins = useRef<Pin[]>([]);
  const lens = useRef<Lens>();
  const [view, pan] = useState(origin);
  const [hover, tip] = useState<Pin | null>(null);
  const drill = useEditor((s) => s.show.drill),
    sets = sortedSets(drill);
  const index = useEditor(
    (s) => drillStateAt(s.show.drill, tempoMapOf(s.show.tempo).msToBeat(s.playheadMs)).setIndex,
  );
  useLayoutEffect(() => {
    pan(origin);
  }, [camera]);
  useLayoutEffect(() => {
    const cv = canvas.current!,
      c = cv.getContext('2d')!;
    const bg = document.createElement('canvas');
    let frame = 0;
    const paint = () => {
      frame = 0;
      const { show, playheadMs } = get();
      if (!lens.current) return;
      c.drawImage(bg, 0, 0, lens.current.w, lens.current.h);
      pins.current = render(c, lens.current, show, playheadMs, labels, selected, edit, propGlow, layerView);
    };
    const resize = () => {
      const w = cv.clientWidth,
        h = cv.clientHeight,
        k = Math.min(devicePixelRatio, 2);
      if (!w || !h) return;
      bg.width = cv.width = Math.round(w * k);
      bg.height = cv.height = Math.round(h * k);
      c.setTransform(k, 0, 0, k, 0, 0);
      const b = bg.getContext('2d')!;
      b.scale(k, k);
      lens.current = { w, h, camera, grid, ...view };
      scenery(b, lens.current);
      paint();
    };
    const ro = new ResizeObserver(resize);
    ro.observe(cv);
    resize();
    const unsub = useEditor.subscribe((s, p) => {
      if (s.show === p.show && s.playheadMs === p.playheadMs) return;
      if (s.playing) paint();
      else if (!frame) frame = requestAnimationFrame(paint);
    });
    return () => {
      ro.disconnect();
      unsub();
      cancelAnimationFrame(frame);
    };
  }, [camera, labels, grid, selected, edit, view, propGlow, layerView]);
  function hit(e: MouseEvent | PointerEvent) {
    const x = e.nativeEvent.offsetX,
      y = e.nativeEvent.offsetY;
    let best: Pin | null = null,
      dist = strips ? 45 : 14 * view.zoom;
    for (const p of pins.current) {
      const d = Math.hypot(p.x - x, (p.y - y) * (strips ? 5 : 1));
      if (d < dist) {
        best = p;
        dist = d;
      }
    }
    return best;
  }
  function menu(e: MouseEvent) {
    const pin = hit(e);
    tip(null);
    if (edit && pin && !selected.includes(pin.id)) space({ selected: [pin.id] });
    const chosen = useSpace.getState().selected;
    contextMenu(e, edit && chosen.length ? chosen.length + ' selected' : 'Field', [
      ...(edit
        ? [
            { name: 'Select everyone', icon: <Users />, keys: 'Ctrl A', run: selectAll },
            {
              name: 'Clear selection',
              icon: <X />,
              keys: 'Esc',
              off: !chosen.length,
              run: () => space({ selected: [] }),
            },
            { name: 'Group selection', icon: <Group />, off: !chosen.length, run: groupSelection },
            null,
          ]
        : []),
      ...(strips
        ? []
        : [
            {
              name: grid ? 'Hide field markings' : 'Show field markings',
              icon: <Grid3x3 />,
              run: () => space({ grid: !grid }),
            },
            {
              name: labels ? 'Hide performer labels' : 'Show performer labels',
              icon: <Tags />,
              run: () => space({ labels: !labels }),
            },
            { name: 'Reset camera', icon: <Video />, run: () => pan(origin) },
          ]),
      {
        name: expanded ? 'Exit full view' : 'Full view',
        icon: expanded ? <Minimize /> : <Maximize />,
        keys: 'F',
        run: () => space({ expanded: !expanded }),
      },
    ]);
  }
  function down(e: PointerEvent) {
    if (e.button === 2) return;
    const pin = hit(e);
    tip(null);
    if (!pin) {
      if (!e.shiftKey) space({ selected: [] });
      if (!strips) drag(e, (dx, dy) => pan({ ...view, dx: view.dx + dx, dy: view.dy + dy }));
      return;
    }
    if (!edit || strips) {
      const { show, playheadMs } = get();
      const clip = activeClip(buildFrameContext(show, tempoMapOf(show.tempo), playheadMs), pin.id);
      const group = show.groups.find((g) => g.performerIds.includes(pin.id));
      select(clip ? [clip.id] : [], clip ? null : show.tracks.find((t) => t.groupId === group?.id)?.id);
      return;
    }
    setPlaying(false);
    const chosen = e.shiftKey
      ? selected.includes(pin.id)
        ? selected.filter((i) => i !== pin.id)
        : [...selected, pin.id]
      : selected.includes(pin.id)
        ? selected
        : [pin.id];
    space({ selected: chosen });
    if (!chosen.length) return;
    const b = formationBeat();
    seek(b);
    const transform = projection(lens.current!);
    const start = chosen.map((id) => ({ id, ...positionAt(get().show, id, b) }));
    const gesture = beginGesture();
    let apply: ((s: Show) => void) | undefined;
    drag(
      e,
      (dx, dy) => {
        if (!apply && Math.hypot(dx, dy) < 3) return;
        apply = (d) => {
          const set = d.drill.find((t) => t.beat === b) ?? placeSet(d, b, 'Snapshot');
          for (const p of start) {
            const pt = transform.project(p),
              pos = transform.invert(pt.x + dx, pt.y + dy);
            set.positions[p.id] = { x: clamp(pos.x, 0, 100), y: clamp(pos.y, 0, 53.33) };
          }
        };
        gesture.preview(apply);
      },
      (cancel) => {
        if (cancel || !apply) gesture.cancel();
        else gesture.commit('Move performers', apply);
      },
    );
  }
  const zoom = (n: number) => pan({ ...view, zoom: clamp(view.zoom + n, 0.5, 3) });
  return (
    <div className="stage">
      <canvas
        ref={canvas}
        aria-label="Field simulation"
        style={{ cursor: hover ? 'pointer' : 'grab' }}
        onPointerDown={down}
        onContextMenu={menu}
        onPointerMove={(e) => {
          if (!e.buttons) tip(hit(e));
        }}
        onPointerLeave={() => tip(null)}
        onDoubleClick={() => pan(origin)}
      />
      <div className="float tl">
        <Menu
          title="Camera"
          label={
            <>
              <Video />
              {camera}
            </>
          }
        >
          <button onClick={() => space({ camera: 'Stadium' })}>
            <Video />
            Stadium
          </button>
          <button onClick={() => space({ camera: 'Overhead' })}>
            <Layers />
            Overhead
          </button>
          <button onClick={() => space({ camera: 'Strips' })}>
            <ScanLine />
            LED strips
          </button>
        </Menu>
      </div>
      <div className="float tr">
        {!strips && (
          <>
            <Btn title="Field markings" active={grid} onClick={() => space({ grid: !grid })}>
              <Grid3x3 />
            </Btn>
            <Btn title="Performer labels" active={labels} onClick={() => space({ labels: !labels })}>
              <Tags />
            </Btn>
            <Btn
              title={propGlow ? 'Hide prop glow' : 'Show prop glow'}
              active={propGlow}
              onClick={() => space({ propGlow: !propGlow })}
            >
              <Sun />
            </Btn>
            <i />
          </>
        )}
        <Btn title={expanded ? 'Exit full view' : 'Full view'} onClick={() => space({ expanded: !expanded })}>
          {expanded ? <Minimize /> : <Maximize />}
        </Btn>
      </div>
      {sets[index] && (
        <div className="float bl">
          <Btn title="Previous formation" disabled={index <= 0} onClick={() => seek(sets[index - 1]!.beat)}>
            <ChevronLeft />
          </Btn>
          <Btn title="Edit formations" onClick={() => mode('Formation')}>
            <Shapes size={15} />
            Set {String(index + 1).padStart(2, '0')}
            <span>{sets[index]?.label}</span>
          </Btn>
          <Btn
            title="Next formation"
            disabled={index >= sets.length - 1}
            onClick={() => seek(sets[index + 1]!.beat)}
          >
            <ChevronRight />
          </Btn>
        </div>
      )}
      {!strips && (
        <div className="float br">
          <Btn title="Zoom out" onClick={() => zoom(-0.25)}>
            <Minus />
          </Btn>
          <Btn title="Reset camera" onClick={() => pan(origin)}>
            {Math.round(view.zoom * 100)}%
          </Btn>
          <Btn title="Zoom in" onClick={() => zoom(0.25)}>
            <Plus />
          </Btn>
        </div>
      )}
      {hover && (
        <small className="pin" style={{ left: hover.x, top: hover.y }}>
          {hover.label} · {hover.prop ? '#' + hover.prop : 'Unpatched'}
        </small>
      )}
    </div>
  );
}
