import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Lock, LockOpen, Trash2 } from 'lucide-react';
import {
  appendCorner,
  appendStroke,
  closeLine,
  curveThrough,
  DrawingConflict,
  drawingBounds,
  drawnPieces,
  flipPiece,
  formatLength,
  isBent,
  isSmooth,
  MAX_CORNERS,
  MAX_CURVE,
  MAX_POSITION,
  mirrorCopy,
  mirrorJoin,
  MM,
  moveCorner,
  nextSectionName,
  openLine,
  pieceLength,
  placeCorner,
  pointOnSection,
  removeCorner,
  renameSection,
  reversePiece,
  scalePiece,
  sectionDirection,
  sectionLength,
  sectionNames,
  sectionRadius,
  setCorner,
  setSectionCurve,
  setSectionDirection,
  setSectionLength,
  setSmooth,
  smoothAll,
  splitSection,
  straightLength,
  toggleSectionLock,
  tracePiece,
  type Release,
} from '../core/drawing';
import { newId } from '../core/ids';
import {
  LENGTH_UNITS,
  type LengthUnit,
  type PlanDrawing,
  type PlanInstallation,
  type PlanLine,
  type PlanPiece,
  type PlanSelection,
  type PlanStroke,
  type PropDesign,
  type RoutePoint,
} from '../core/model';
import { describeMove, mapInstallation, movedLights } from '../core/installation';
import {
  addStrokes,
  chooseLights,
  motionFrame,
  practiceDots,
  previewCounts,
  removeLights,
  runStrokes,
  strokeAddresses,
  sweepTravel,
  upwardSweep,
  type MotionLight,
} from '../core/motion';
import { stripLights } from '../core/plans';
import { fitStroke } from '../core/smooth';
import { partColors } from '../core/props';
import { useEditor } from '../state/store';
import { InstallationEditor } from './InstallationEditor';
import { MotionEditor } from './MotionEditor';
import { CanvasTools, PenStyle, useCanvas, usePen, usePenStyle } from './canvas';
import { drag, Num } from './kit';
import { LengthInput, NameInput } from './planFields';
import { referenceSize, scaleReference, setReference, useReferences } from './planReference';
import { ReferenceImage, ReferencePanel } from './ReferencePanel';

type Selection = { piece: string; kind: 'corner' | 'section'; index: number };
type Issue = { message: string; piece?: string; releases: Release[] };
/** Edits that rename or turn sections, so the strip can follow them. */
export type SectionEdit = 'reverse' | 'split' | 'join';
type View = { x: number; y: number; w: number; h: number };

const unitNames: Record<LengthUnit, string> = {
  in: 'Inches',
  ft: 'Feet and inches',
  cm: 'Centimeters',
  mm: 'Millimeters',
};
const gridSteps = {
  imperial: [1 / 8, 1 / 4, 1 / 2, 1, 2, 6, 12, 24, 60, 120, 600].map((n) => n * MM.in),
  metric: [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 5000],
};
const line = (piece: PlanPiece | undefined) => (piece?.kind === 'line' ? piece : undefined);

/** Fit everything drawn, with room to continue past the edges. */
function fit(drawing: PlanDrawing, extra?: View): View {
  const b = drawingBounds(drawing) ?? { left: 0, right: 0, bottom: 0, top: 0 };
  const left = Math.min(0, b.left, extra?.x ?? 0),
    bottom = Math.min(0, b.bottom, extra?.y ?? 0);
  const right = Math.max(b.right, extra ? extra.x + extra.w : 0),
    top = Math.max(b.top, extra ? extra.y + extra.h : 0);
  const w = Math.max(1200, (right - left) * 1.3, (top - bottom) * 1.3 * 1.5);
  const h = w / 1.5;
  return { x: (left + right - w) / 2, y: (bottom + top - h) / 2, w, h };
}

export function PlanEditor({
  planId,
  drawing,
  installation,
  kept,
  change,
  install,
  keep,
  selections,
  setSelections,
  leds,
  setLeds,
  parts,
  setParts,
  part,
  snap,
  testing,
}: {
  planId: string;
  drawing: PlanDrawing;
  installation: PlanInstallation;
  kept: { drawing: PlanDrawing; installation: PlanInstallation };
  change: (next: PlanDrawing, edit?: SectionEdit) => void;
  install: (next: PlanInstallation) => void;
  keep: () => void;
  selections: PlanSelection[];
  setSelections: (next: PlanSelection[]) => void;
  leds: number | null;
  setLeds: (count: number) => void;
  parts: PropDesign['parts'];
  setParts: (parts: PropDesign['parts']) => void;
  part: number;
  snap: boolean;
  testing: boolean;
}) {
  const { unit, pieces } = drawing;
  const svg = useRef<SVGSVGElement>(null);
  const [selection, select] = useState<Selection>();
  /** null means the next click starts a new piece. */
  const [drawn, draw] = useState<string | null | undefined>(pieces.length ? undefined : null);
  const [transient, preview] = useState<PlanPiece>();
  const [issue, report] = useState<Issue>();
  const [curvy, setCurvy] = usePenStyle();
  const [typed, type] = useState<number | null>(null);
  const [marks, mark] = useState<RoutePoint[]>();
  const [mode, show] = useState<'shape' | 'lights' | 'motion'>('shape');
  const [runId, pickRun] = useState<string>();
  const [light, find] = useState<number | null>(null);
  const placing = mode === 'lights';
  const moving = mode === 'motion' && !testing;
  const shaping = mode === 'shape';
  const [motion, setMotion] = useState(upwardSweep);
  const [count, seek] = useState(0);
  const [playing, play] = useState(false);
  const [pickedIds, pick] = useState<string[]>([]);
  /** Lights chosen without a name. */
  const [loose, setLoose] = useState<PlanStroke[]>([]);
  const bpm = useEditor((s) => s.show.tempo[0]?.bpm ?? 120);
  const length = previewCounts(motion);
  useEffect(() => {
    if (!playing || !moving) return;
    let last = performance.now();
    const timer = setInterval(() => {
      const now = performance.now();
      const passed = ((now - last) * bpm) / 60_000;
      last = now;
      seek((t) => (t + passed) % length);
    }, 32);
    return () => clearInterval(timer);
  }, [playing, moving, bpm, length]);
  const reference = useReferences((s) => s[planId]);
  const [head, advance] = useState(0);
  useEffect(() => {
    if (!testing) return;
    const timer = setInterval(() => advance((t) => (t + 0.014) % 1), 32);
    return () => clearInterval(timer);
  }, [testing]);

  // Undo can take away the piece being drawn. The next click then starts a new one.
  const active = drawn && !pieces.some((p) => p.id === drawn) ? null : drawn;
  const drawingNow = active !== undefined;
  useEffect(() => {
    // Finished: frame the whole prop, unless somebody chose this view.
    if (!drawingNow) canvas.settle();
  }, [drawingNow]);
  const current = pieces.find((p) => p.id === (active ?? selection?.piece)) ?? pieces.at(-1);
  const chosen = selection && current?.id === selection.piece ? selection : undefined;
  const open = line(current);
  const section = open && chosen?.kind === 'section' && open.sections[chosen.index] ? chosen.index : null;
  const corner = open && chosen?.kind === 'corner' && open.corners[chosen.index] ? chosen.index : null;

  // The committed drawing only, so the canvas holds still during a drag.
  const all = useMemo(() => {
    const size = reference?.visible ? referenceSize(reference) : undefined;
    return fit(
      drawing,
      reference && size && { x: reference.x - size.w / 2, y: reference.y - size.h / 2, ...size },
    );
  }, [drawing, reference]);
  const canvas = useCanvas(
    svg,
    { ...all, y: -all.y - all.h },
    { min: 20, max: Math.max(2 * MAX_POSITION, all.w) },
  );
  // The drawing measures up and the screen counts down.
  const view: View = { ...canvas.view, y: -canvas.view.y - canvas.view.h };
  const { k } = canvas;
  const metric = unit === 'cm' || unit === 'mm';
  const steps = metric ? gridSteps.metric : gridSteps.imperial;
  const grid = steps.find((s) => s / k >= 12) ?? steps.at(-1)!;
  // Whole inches or centimeters, and finer ones close up.
  const snapTo = Math.min(metric ? 10 : MM.in, grid);

  const shown = useMemo(() => pieces.map((p) => (p.id === transient?.id ? transient : p)), [pieces, transient]);
  const mapped = installation.runs.length > 0;
  const map = useMemo(
    () => mapInstallation({ unit, pieces: shown }, installation, leds),
    [unit, shown, installation, leds],
  );
  const lit = placing ? map.lights.find((l) => l.address === light)?.point : undefined;
  const spot =
    lit ??
    (open && corner !== null
      ? open.corners[corner]
      : open && section !== null
        ? pointOnSection(open, section, 0.5)
        : undefined);
  const { show: reveal } = canvas;
  const litX = lit?.x,
    litY = lit?.y;
  useEffect(() => {
    if (litX !== undefined && litY !== undefined) reveal({ x: litX, y: -litY });
    // Only a newly chosen light moves the view.
  }, [light, placing]);
  const moves = useMemo(
    () => movedLights(mapInstallation(kept.drawing, kept.installation, leds), map),
    [kept, map, leds],
  );
  const lights = useMemo(() => stripLights({ unit, pieces: shown }, map, leds), [map, leds, unit, shown]);
  // A sketch with no known strip can still show a motion on evenly spaced dots.
  const rough = !lights.some((l) => l.point);
  const dots = useMemo(
    (): MotionLight[] => (rough ? practiceDots({ unit, pieces: shown }) : lights),
    [rough, lights, unit, shown],
  );
  const picked = selections.filter((v) => pickedIds.includes(v.id));
  const strokes = rough ? null : picked.length ? picked.flatMap((v) => v.path) : loose.length ? loose : null;
  const time = Math.min(count, length);
  const frame = moving ? motionFrame(drawing, dots, strokes, motion, time) : undefined;
  const taking = moving ? new Set(chooseLights(dots, strokes).lights.map((l) => l.address)) : undefined;
  const travel = moving ? sweepTravel(drawing, chooseLights(dots, strokes).lights, motion) : null;
  function choose(next: PlanStroke[]) {
    const [only, ...more] = picked;
    if (more.length) return;
    if (!only) setLoose(next);
    // Deleting is a separate, named action.
    else if (next.length)
      setSelections(selections.map((v) => (v === only ? { ...v, path: next, checked: false } : v)));
  }
  /** Adds or removes every active light on a section of the drawing. */
  function toggleSection(id: string) {
    const here = lights.filter((l) => l.section === id && !l.dark);
    if (!here.length || picked.length > 1) return;
    const now = strokes ?? [];
    const have = new Set(now.flatMap(strokeAddresses));
    choose(
      here.every((l) => have.has(l.address))
        ? removeLights(
            now,
            here.map((l) => l.address),
          )
        : addStrokes(now, runStrokes(here), lights),
    );
  }
  const flaggedLights = new Set([
    ...map.issues.flatMap((i) => (i.kind === 'conflict' && i.address ? [i.address] : [])),
    ...moves.flatMap((m) => Array.from({ length: m.last - m.first + 1 }, (_, i) => m.first + i)),
  ]);
  const total = pieces.reduce((sum, p) => sum + pieceLength(p), 0);
  const corners = pieces.reduce((sum, p) => sum + (p.kind === 'line' ? p.corners.length : 0), 0);

  function commit(next: PlanPiece[], edit?: SectionEdit) {
    const b = drawingBounds({ unit, pieces: next });
    if (b && Math.max(-b.left, b.right, -b.bottom, b.top) > MAX_POSITION)
      return report({ message: 'Keep the drawing within 100 meters.', releases: [] });
    report(undefined);
    change({ ...drawing, pieces: next }, edit);
  }
  const replace = (next: PlanPiece, edit?: SectionEdit) =>
    commit(
      pieces.map((p) => (p.id === next.id ? next : p)),
      edit,
    );
  function explain(e: unknown, piece?: string) {
    report({
      message: e instanceof Error ? e.message : String(e),
      piece,
      releases: e instanceof DrawingConflict ? e.releases : [],
    });
  }
  /** Runs an edit on the selected line. A conflict leaves the drawing as it was. */
  function attempt(edit: (piece: PlanLine) => PlanPiece, kind?: SectionEdit) {
    if (!open) return;
    try {
      const next = edit(open);
      if (next.kind === 'line' && next.corners.length >= MAX_CORNERS)
        throw Error('One line can have at most ' + (MAX_CORNERS - 1) + ' corners.');
      if (next !== open) replace(next, kind);
      else report(undefined);
    } catch (e) {
      explain(e, open.id);
    }
  }
  function location(e: { clientX: number; clientY: number }, free = false): RoutePoint {
    const p = canvas.locate(e);
    const round = (v: number) => (snap && !free ? Math.round(v / snapTo) * snapTo : Math.round(v * 10) / 10) || 0;
    return { x: round(p.x), y: round(-p.y) };
  }
  function add(p: RoutePoint, locked = false) {
    const target = active === null ? undefined : line(current);
    if (!target || target.closed) {
      if (pieces.length >= 32) return explain(Error('A plan can have at most 32 pieces.'));
      const id = newId('piece');
      commit([
        ...pieces,
        {
          kind: 'line',
          id,
          closed: false,
          corners: [{ ...p, fixed: false, ...(curvy && !locked && { smooth: true }) }],
          sections: [],
        },
      ]);
      draw(id);
      select({ piece: id, kind: 'corner', index: 0 });
      return;
    }
    const [first] = target.corners;
    if (!locked && near(p, first!) && target.corners.length > 2) {
      attempt((l) => closeLine(l, nextSectionName(drawing)));
      draw(undefined);
      return;
    }
    attempt((l) => appendCorner(l, { ...p, smooth: curvy && !locked }, nextSectionName(drawing), locked));
    select({ piece: target.id, kind: 'section', index: target.corners.length - 1 });
  }
  const near = (a: RoutePoint, b: RoutePoint) => Math.hypot(a.x - b.x, a.y - b.y) < 9 * k;
  /** Turns a freehand stroke into smooth points, continuing the open line when there is one. */
  function sketch(raw: RoutePoint[]) {
    const points = raw.map((p) => ({ x: p.x, y: -p.y }));
    const target = active === null ? undefined : line(current);
    const going = target && !target.closed ? target : undefined;
    const last = going?.corners.at(-1);
    if (last && near(points[0]!, last)) points[0] = { x: last.x, y: last.y };
    const room = MAX_CORNERS - 1 - (going?.corners.length ?? 0);
    if (room < 4) return explain(Error('One line can have at most ' + (MAX_CORNERS - 1) + ' corners.'));
    if (!going && pieces.length >= 32) return explain(Error('A plan can have at most 32 pieces.'));
    const knots = fitStroke(points, 4 * k, Math.min(48, room));
    if (knots.length < 2) return;
    try {
      const name = sectionNames(drawing);
      let next = appendStroke(going, knots, name);
      if (going && next.corners.length > 3 && near(next.corners.at(-1)!, next.corners[0]!))
        next = closeLine({ ...next, corners: [...next.corners.slice(0, -1), { ...next.corners[0]! }] }, name());
      commit(going ? pieces.map((p) => (p.id === going.id ? next : p)) : [...pieces, next]);
      draw(next.closed ? undefined : next.id);
      select({ piece: next.id, kind: 'corner', index: next.closed ? 0 : next.corners.length - 1 });
    } catch (e) {
      explain(e);
    }
  }
  const pen = usePen(
    canvas,
    { point: (e) => add(location(e)), stroke: sketch, stop: () => draw(undefined) },
    drawingNow && shaping && !marks,
  );
  /** Where the line would go if somebody clicked here. */
  function ghost(at: RoutePoint): RoutePoint[] {
    const target = active === null ? undefined : line(current);
    if (!target || target.closed) return [];
    const p = { x: at.x, y: -at.y };
    try {
      return tracePiece(
        near(p, target.corners[0]!) && target.corners.length > 2
          ? closeLine(target, '')
          : appendCorner(target, { ...p, smooth: curvy }, ''),
      );
    } catch {
      return [];
    }
  }
  /** A typed edit can reach past the edges, so frame everything again. */
  const typedEdit: typeof attempt = (edit, kind) => {
    canvas.settle();
    attempt(edit, kind);
  };
  /** Adds a typed length in one of four directions, starting a new line at the origin if needed. */
  function extend(dx: number, dy: number) {
    if (typed === null) return report({ message: 'Enter the length of the next section first.', releases: [] });
    canvas.settle();
    const target = active === null ? undefined : line(current);
    if (target && !target.closed) {
      const from = target.corners.at(-1)!;
      add({ x: from.x + dx * typed, y: from.y + dy * typed }, true);
      return;
    }
    const id = newId('piece');
    const start: PlanLine = {
      kind: 'line',
      id,
      closed: false,
      corners: [{ x: 0, y: 0, fixed: false }],
      sections: [],
    };
    try {
      commit([...pieces, appendCorner(start, { x: dx * typed, y: dy * typed }, nextSectionName(drawing), true)]);
      draw(id);
      select({ piece: id, kind: 'section', index: 0 });
    } catch (e) {
      explain(e);
    }
  }
  function addOval() {
    const id = newId('piece');
    commit([
      ...pieces,
      {
        kind: 'oval',
        id,
        name: nextSectionName(drawing),
        x: Math.round((view.x + view.w / 2) / snapTo) * snapTo,
        y: Math.round((view.y + view.h / 2) / snapTo) * snapTo,
        width: 12 * snapTo,
        height: 8 * snapTo,
        rotation: 0,
        start: 0,
        clockwise: true,
      },
    ]);
    draw(undefined);
    select({ piece: id, kind: 'section', index: 0 });
  }
  /** Follows a pointer from one unchanged piece. The last position that keeps every lock wins. */
  function follow(e: React.PointerEvent, piece: PlanPiece, edit: (p: RoutePoint, start: RoutePoint) => PlanPiece) {
    e.stopPropagation();
    canvas.hold();
    const start = location(e);
    let next: PlanPiece | undefined;
    drag(
      e,
      (_, __, event) => {
        try {
          next = edit(location(event), start);
          report(undefined);
          preview(next);
        } catch (error) {
          explain(error, piece.id);
        }
      },
      (cancel) => {
        preview(undefined);
        if (!cancel && next && JSON.stringify(next) !== JSON.stringify(piece)) replace(next);
      },
    );
  }
  function translate(piece: PlanPiece, p: RoutePoint, start: RoutePoint): PlanPiece {
    const dx = p.x - start.x,
      dy = p.y - start.y;
    if (piece.kind === 'oval') return { ...piece, x: piece.x + dx, y: piece.y + dy };
    const fixed = piece.corners.flatMap((c, index) => (c.fixed ? [{ kind: 'corner' as const, index }] : []));
    if (fixed.length) throw new DrawingConflict('A corner of this piece is fixed in place.', fixed);
    return { ...piece, corners: piece.corners.map((c) => ({ ...c, x: c.x + dx, y: c.y + dy })) };
  }
  function release({ kind, index }: Release) {
    const target = line(pieces.find((p) => p.id === issue?.piece));
    if (!target) return;
    if (kind === 'corner') replace(setCorner(target, index, { fixed: false }));
    else if (target.sections[index]?.locked) replace(toggleSectionLock(target, index));
  }
  function remove(id: string) {
    commit(pieces.filter((p) => p.id !== id));
    select(undefined);
    draw(undefined);
  }
  const bounds = current && drawingBounds({ unit, pieces: [current] });
  const conflictLine = line(pieces.find((p) => p.id === issue?.piece));
  const flagged = (piece: string, kind: Release['kind'], index: number) =>
    issue?.piece === piece && issue.releases.some((r) => r.kind === kind && r.index === index);

  const nextRow = (
    <div className="inline planNext">
      <LengthInput label="Next section" unit={unit} value={typed} onValue={type} />
      {(
        [
          ['Up', 0, 1, ArrowUp],
          ['Right', 1, 0, ArrowRight],
          ['Down', 0, -1, ArrowDown],
          ['Left', -1, 0, ArrowLeft],
        ] as const
      ).map(([name, dx, dy, Arrow]) => (
        <button
          key={name}
          className="soft"
          aria-label={'Add section ' + name.toLowerCase()}
          disabled={corners >= MAX_CORNERS - 1}
          onClick={() => extend(dx, dy)}
        >
          <Arrow />
          {name}
        </button>
      ))}
    </div>
  );
  const touched = new Set(
    moves.flatMap((m) => Array.from({ length: m.last - m.first + 1 }, (_, i) => m.first + i)),
  );
  const affected = selections.filter((v) => v.path.some((t) => strokeAddresses(t).some((a) => touched.has(a))));
  // The guide is a level line across the travel direction, wider than any view.
  const turn = (motion.angle * Math.PI) / 180;
  const dir = { x: Math.cos(turn), y: Math.sin(turn) };
  const across = (at: number, side: number): RoutePoint => {
    const middle = -(view.x + view.w / 2) * dir.y + (view.y + view.h / 2) * dir.x;
    return { x: dir.x * at - dir.y * (middle + side), y: dir.y * at + dir.x * (middle + side) };
  };
  let group = 0,
    ends = parts[0]?.leds ?? 0;
  return (
    <div className={shaping ? 'planEditor' : 'planEditor placing'}>
      <div className="inline planTools">
        <div className="planModes" role="group" aria-label="What to edit">
          {(['shape', 'lights', 'motion'] as const).map((m) => (
            <button
              key={m}
              aria-pressed={mode === m}
              className={mode === m ? 'active' : 'soft'}
              disabled={m !== 'shape' && !pieces.length}
              onClick={() => {
                show(m);
                draw(undefined);
                mark(undefined);
                report(undefined);
                play(false);
              }}
            >
              {{ shape: 'Shape', lights: 'Lights', motion: 'Motion' }[m]}
            </button>
          ))}
        </div>
        {shaping && (
          <>
            <button
              className={drawingNow ? 'active' : 'soft'}
              onClick={() => {
                draw(drawingNow ? undefined : null);
                mark(undefined);
              }}
            >
              {drawingNow ? 'Finish' : pieces.length ? 'Draw another piece' : 'Draw'}
            </button>
            {drawingNow && <PenStyle smooth={curvy} choose={setCurvy} />}
            <button className="soft" disabled={pieces.length >= 32} onClick={addOval}>
              Add oval
            </button>
          </>
        )}
        <select
          className="planUnits"
          title="Units"
          aria-label="Units"
          value={unit}
          onChange={(e) => change({ ...drawing, unit: e.target.value as LengthUnit })}
        >
          {LENGTH_UNITS.map((u) => (
            <option key={u} value={u}>
              {unitNames[u]}
            </option>
          ))}
        </select>
      </div>
      <div className="canvasWrap">
        <CanvasTools canvas={canvas} spot={spot && { x: spot.x, y: -spot.y }} />
        <svg
          className="routeCanvas"
          aria-label="Draw the prop as the audience sees it"
          viewBox={[view.x, -view.y - view.h, view.w, view.h].join(' ')}
          ref={svg}
          style={{ cursor: canvas.cursor ?? (drawingNow || marks ? undefined : 'grab') }}
          {...canvas.surface}
          {...pen.track}
          onPointerDown={(e) => {
            if (marks) mark([...marks.slice(0, 1), location(e, true)]);
            else if (drawingNow) pen.down(e);
            else canvas.move(e);
          }}
        >
          <defs>
            <pattern
              id="planGrid"
              x={-grid / 2}
              y={-grid / 2}
              width={grid}
              height={grid}
              patternUnits="userSpaceOnUse"
            >
              <circle cx={grid / 2} cy={grid / 2} r={0.9 * k} fill="#384359" />
            </pattern>
          </defs>
          <ReferenceImage reference={reference} />
          {/* Wider than the view, which keeps its shape inside any canvas. */}
          <rect
            x={view.x - 2 * view.w}
            y={-view.y - 3 * view.h}
            width={5 * view.w}
            height={5 * view.h}
            fill="url(#planGrid)"
          />
          <g pointerEvents={marks ? 'none' : undefined}>
            {shown.map((piece) => {
              const spans =
                piece.kind === 'oval'
                  ? [tracePiece(piece)]
                  : piece.sections.map((_, i) =>
                      Array.from({ length: isBent(piece, i) ? 33 : 2 }, (_, j) =>
                        pointOnSection(piece, i, j / (isBent(piece, i) ? 32 : 1)),
                      ),
                    );
              const center = drawingBounds({ unit, pieces: [piece] })!;
              const start = tracePiece(piece)[0]!;
              return (
                <g key={piece.id}>
                  {spans.map((points, i) => {
                    const picked =
                      shaping && chosen?.piece === piece.id && chosen.kind === 'section' && chosen.index === i;
                    const middle = points[Math.floor(points.length / 2)]!;
                    const at =
                      points.length === 2
                        ? { x: (points[0]!.x + middle.x) / 2, y: (points[0]!.y + middle.y) / 2 }
                        : middle;
                    const next = points.length === 2 ? middle : points[Math.floor(points.length / 2) + 1]!;
                    const heading = (-Math.atan2(next.y - at.y, next.x - at.x) * 180) / Math.PI;
                    const outX = at.x - (center.left + center.right) / 2,
                      outY = at.y - (center.bottom + center.top) / 2;
                    // Label the outside of the shape. Sides sit beside the line and tops above it.
                    const upright = Math.abs(Math.sin((heading * Math.PI) / 180)) > 0.7;
                    const s = piece.kind === 'line' ? piece.sections[i]! : undefined;
                    const text = s
                      ? s.name +
                        ' · ' +
                        (s.locked ? '' : '≈ ') +
                        formatLength(sectionLength(piece as PlanLine, i), unit)
                      : (piece as { name: string }).name;
                    return (
                      <g key={i}>
                        <polyline
                          data-section={i}
                          points={points.map((p) => p.x + ',' + -p.y).join(' ')}
                          fill="none"
                          stroke={
                            flagged(piece.id, 'section', i)
                              ? '#ff8b7a'
                              : picked
                                ? '#81c1ff'
                                : s?.locked
                                  ? '#5d7da6'
                                  : '#3f5571'
                          }
                          strokeWidth={8 * k}
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          style={{ cursor: drawingNow || !shaping ? undefined : 'move' }}
                          onPointerDown={(e) => {
                            if (drawingNow) return;
                            if (!shaping) {
                              const id = piece.kind === 'line' ? piece.sections[i]!.id : piece.id;
                              if (moving) toggleSection(id);
                              if (!placing) return;
                              const run = installation.runs.find((r) => r.path.some((l) => l.section === id));
                              if (run) pickRun(run.id);
                              return;
                            }
                            select({ piece: piece.id, kind: 'section', index: i });
                            follow(e, piece, (p, from) => translate(piece, p, from));
                          }}
                        />
                        <path
                          d="M-4 -4 L4 0 L-4 4 Z"
                          fill="#dcebff"
                          pointerEvents="none"
                          transform={`translate(${at.x} ${-at.y}) rotate(${heading}) scale(${k})`}
                        />
                        <text
                          x={at.x + (upright ? (outX >= 0 ? 12 : -12) * k : 0)}
                          y={-at.y + (upright ? 4 * k : outY >= 0 ? -10 * k : 19 * k)}
                          textAnchor={upright ? (outX >= 0 ? 'start' : 'end') : 'middle'}
                          fontSize={11 * k}
                          fill="#ebf4ff"
                          pointerEvents="none"
                        >
                          {/* A freehand line has many short sections, and nobody measured them. */}
                          {piece.kind === 'line' && isSmooth(piece, i) && !picked ? '' : text}
                        </text>
                      </g>
                    );
                  })}
                  {piece.kind === 'line' &&
                    piece.corners.map((c, i) => {
                      const picked =
                        shaping && chosen?.piece === piece.id && chosen.kind === 'corner' && chosen.index === i;
                      const r = (!shaping ? 2 : picked ? 6 : 4.5) * k;
                      return (
                        <rect
                          key={i}
                          data-corner={i}
                          x={c.x - r}
                          y={-c.y - r}
                          width={2 * r}
                          height={2 * r}
                          rx={c.smooth ? r : r / 4}
                          fill={picked ? '#f3f8ff' : c.fixed ? '#ffbc64' : '#111824'}
                          stroke={flagged(piece.id, 'corner', i) ? '#ff8b7a' : '#81c1ff'}
                          strokeWidth={1.8 * k}
                          style={{ cursor: 'grab' }}
                          pointerEvents={shaping ? undefined : 'none'}
                          onPointerDown={(e) => {
                            if (drawingNow) return;
                            select({ piece: piece.id, kind: 'corner', index: i });
                            follow(e, piece, (p) => moveCorner(piece, i, p));
                          }}
                          onDoubleClick={() => {
                            if (!drawingNow) replace(setSmooth(piece, i, !c.smooth));
                          }}
                        />
                      );
                    })}
                  {piece.kind === 'oval' && (
                    <circle
                      cx={start.x}
                      cy={-start.y}
                      r={4 * k}
                      fill="#111824"
                      stroke="#81c1ff"
                      strokeWidth={1.8 * k}
                    />
                  )}
                  <text
                    x={start.x + 9 * k}
                    y={-start.y + 15 * k}
                    fontSize={10 * k}
                    fill="#9fc6f2"
                    pointerEvents="none"
                  >
                    Start
                  </text>
                </g>
              );
            })}
            <g pointerEvents={placing && !marks ? undefined : 'none'}>
              {frame &&
                dots.map((l) => {
                  if (!l.point) return null;
                  const level = frame.lit.get(l.address);
                  const back = 'back' in l && !!l.back;
                  const color = l.dark
                    ? '#4a5468'
                    : level !== undefined
                      ? '#ffd166'
                      : taking!.has(l.address)
                        ? '#7fa9d6'
                        : '#18202e';
                  return (
                    <circle
                      key={l.address + l.run}
                      data-light={l.address}
                      data-lit={level === undefined ? undefined : +level.toFixed(2)}
                      cx={l.point.x}
                      cy={-l.point.y}
                      r={(back ? 4.4 : level === undefined ? 2 : 3.4) * k}
                      fill={back ? 'none' : color}
                      stroke={back ? color : 'none'}
                      strokeWidth={(level === undefined ? 1 : 2) * k}
                      opacity={level === undefined ? 0.75 : 0.35 + 0.65 * level}
                    />
                  );
                })}
              {!frame &&
                lights.map((l, i) => {
                  while (l.address > ends && group < parts.length - 1) ends += parts[++group]!.leds;
                  if (!l.point) return null;
                  const colors = mapped && (placing || parts.length < 2);
                  const color = colors ? installation.runs.findIndex((r) => r.id === l.run) : group;
                  const found = placing && l.address === light;
                  const on = testing ? (head - i / lights.length + 1) % 1 < 0.11 : colors || part === group;
                  const fill = l.dark ? '#4a5468' : partColors[color % partColors.length];
                  const wrong = flaggedLights.has(l.address);
                  // Lights on the back show as rings around any in front of them.
                  return (
                    <circle
                      key={l.address + l.run}
                      data-light={l.address}
                      cx={l.point.x}
                      cy={-l.point.y}
                      r={(found ? 4.6 : l.back ? 4 : on ? 2.8 : 2.3) * k}
                      fill={found ? '#fff' : l.back ? 'none' : fill}
                      stroke={
                        wrong ? '#ff8b7a' : found ? '#81c1ff' : l.pinned ? '#ffbc64' : l.back ? fill : 'none'
                      }
                      strokeWidth={(wrong || found || l.pinned ? 1.6 : 1.1) * k}
                      opacity={on || found || wrong ? 1 : testing ? 0.15 : 0.6}
                      style={{ cursor: placing ? 'pointer' : undefined }}
                      onPointerDown={() => {
                        if (!placing) return;
                        find(l.address);
                        pickRun(l.run);
                      }}
                    >
                      <title>{'Light ' + l.address}</title>
                    </circle>
                  );
                })}
              {placing &&
                lights
                  .filter((l) => l.point && (l.address === light || flaggedLights.has(l.address)))
                  .slice(0, 12)
                  .map((l) => (
                    <text
                      key={l.address + l.run}
                      x={l.point!.x + 7 * k}
                      y={-l.point!.y - 7 * k}
                      fontSize={11 * k}
                      fill={flaggedLights.has(l.address) ? '#ff8b7a' : '#fff'}
                      pointerEvents="none"
                    >
                      {l.address}
                    </text>
                  ))}
            </g>
            {drawingNow && pen.hover && (
              <polyline
                points={ghost(pen.hover)
                  .map((p) => p.x + ',' + -p.y)
                  .join(' ')}
                fill="none"
                stroke="#81c1ff"
                strokeWidth={1.5 * k}
                strokeDasharray={`${5 * k} ${4 * k}`}
                pointerEvents="none"
              />
            )}
            {pen.stroke && (
              <polyline
                points={pen.stroke.map((p) => p.x + ',' + p.y).join(' ')}
                fill="none"
                stroke="#ba8aff"
                strokeWidth={3 * k}
                strokeLinecap="round"
                strokeLinejoin="round"
                pointerEvents="none"
              />
            )}
            {open && section !== null && !isSmooth(open, section) && !drawingNow && shaping && (
              <circle
                data-curve
                cx={pointOnSection(line(transient) ?? open, section, 0.5).x}
                cy={-pointOnSection(line(transient) ?? open, section, 0.5).y}
                r={5 * k}
                fill="#ba8aff"
                stroke="#111824"
                strokeWidth={1.5 * k}
                style={{ cursor: 'grab' }}
                onPointerDown={(e) =>
                  follow(e, open, (p) => setSectionCurve(open, section, curveThrough(open, section, p)))
                }
              >
                <title>Drag to curve this section</title>
              </circle>
            )}
            {frame && frame.guide !== null && travel && (
              <g>
                {[
                  { stroke: '#ffd166', width: motion.width, opacity: 0.12 },
                  { stroke: '#fff', width: 1.2 * k, opacity: 0.9 },
                ].map(({ stroke, width, opacity }) => (
                  <line
                    key={stroke}
                    x1={across(frame.guide!, -2 * view.w).x}
                    y1={-across(frame.guide!, -2 * view.w).y}
                    x2={across(frame.guide!, 2 * view.w).x}
                    y2={-across(frame.guide!, 2 * view.w).y}
                    stroke={stroke}
                    strokeWidth={width}
                    strokeDasharray={width === motion.width ? undefined : `${6 * k} ${4 * k}`}
                    opacity={opacity}
                    pointerEvents="none"
                  />
                ))}
                {[-0.42, 0.42].map((side) => {
                  const p = across(frame.guide!, side * (Math.abs(dir.y) > 0.7 ? view.w : view.h));
                  return (
                    <path
                      key={side}
                      data-guide
                      d="M-8 -9 L10 0 L-8 9 Z"
                      fill="#fff"
                      style={{ cursor: 'grab' }}
                      transform={`translate(${p.x} ${-p.y}) rotate(${-motion.angle}) scale(${k})`}
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        play(false);
                        drag(e, (_, __, event) => {
                          const at = location(event, true);
                          const gone =
                            (at.x * dir.x + at.y * dir.y - travel.from) / (travel.to - travel.from || 1);
                          seek(Math.max(0, Math.min(1, gone)) * motion.counts);
                        });
                      }}
                    >
                      <title>Drag to move the band</title>
                    </path>
                  );
                })}
              </g>
            )}
          </g>
          {marks?.map((p, i) => (
            <path
              key={i}
              d="M-7 0 H7 M0 -7 V7"
              stroke="#ffbc64"
              strokeWidth="2"
              transform={`translate(${p.x} ${-p.y}) scale(${k})`}
            />
          ))}
        </svg>
      </div>
      <div className="between">
        <span>
          {pieces.length
            ? formatLength(total, unit) +
              (drawnPieces(drawing).length > 1 ? ' in ' + drawnPieces(drawing).length + ' pieces' : ' of path')
            : 'Nothing drawn'}
          {' · '}
          {leds !== null
            ? leds + ' LEDs'
            : map.total !== null && map.estimated
              ? map.total + ' lights predicted'
              : 'LED count unknown'}
        </span>
        <small>
          {drawingNow
            ? 'Click to add points, or hold the button and draw. Hold Space and drag to move the view.'
            : 'Scroll to zoom and drag to move. ≈ marks a drawn length. Enter it to lock it.'}
        </small>
      </div>
      {issue && (
        <div className="planIssue" role="alert">
          <span>{issue.message}</span>
          {conflictLine &&
            issue.releases.map((r) => (
              <button key={r.kind + r.index} className="soft" onClick={() => release(r)}>
                {r.kind === 'corner'
                  ? 'Release corner ' + (r.index + 1)
                  : 'Unlock ' + conflictLine.sections[r.index]?.name}
              </button>
            ))}
        </div>
      )}
      {moves.length > 0 && (
        <div className="planIssue" role="alert">
          <span>
            {moves.slice(0, 4).map((m) => (
              <span key={m.first}>{describeMove(m, kept.drawing, drawing)} </span>
            ))}
            {moves.length > 4 && moves.length - 4 + ' more changes. '}
            {affected.length > 0 && 'Used in ' + affected.map((v) => v.name).join(', ') + '. '}
            Check the part boundaries before you keep this, or undo it.
          </span>
          <button className="soft" onClick={keep}>
            Keep
          </button>
        </div>
      )}
      {placing && (
        <InstallationEditor
          drawing={drawing}
          installation={installation}
          map={map}
          change={install}
          leds={leds}
          setLeds={setLeds}
          parts={parts}
          setParts={setParts}
          runId={runId}
          pickRun={pickRun}
          light={light}
          find={find}
        />
      )}
      {mode === 'motion' && testing && <p>Stop the test chase to preview a motion.</p>}
      {frame && (
        <MotionEditor
          drawing={drawing}
          lights={dots}
          rough={rough}
          estimated={mapped && map.estimated}
          strokes={strokes}
          choose={choose}
          dropDraft={() => setLoose([])}
          parts={parts}
          selections={selections}
          setSelections={setSelections}
          picked={picked}
          pick={pick}
          motion={motion}
          setMotion={setMotion}
          frame={frame}
          count={time}
          seek={seek}
          playing={playing}
          play={play}
        />
      )}
      {drawingNow && nextRow}
      {shaping && open && open.sections.length > 0 && (
        <div className="planSections" role="group" aria-label="Sections">
          {open.sections.map((s, i) => (
            <button
              key={i}
              aria-pressed={section === i}
              className={section === i ? 'active' : 'soft'}
              onClick={() => {
                draw(undefined);
                select({ piece: open.id, kind: 'section', index: i });
              }}
            >
              {s.locked ? <Lock size={12} /> : <LockOpen size={12} />}
              {s.name} · {formatLength(sectionLength(open, i), unit)}
            </button>
          ))}
        </div>
      )}
      {shaping && open && section !== null && (
        <div className="planFields">
          <NameInput
            label="Section name"
            value={open.sections[section]!.name}
            onValue={(name) => attempt((l) => renameSection(l, section, name))}
          />
          {isSmooth(open, section) ? (
            <small>
              About {formatLength(sectionLength(open, section), unit)}. It follows the smooth points around it.
            </small>
          ) : (
            <>
              <LengthInput
                label="Length"
                unit={unit}
                value={sectionLength(open, section)}
                onValue={(mm) => typedEdit((l) => setSectionLength(l, section, mm))}
              />
              <div>
                Direction
                <Num
                  label="Direction"
                  unit="°"
                  min={-360}
                  max={360}
                  step={0.1}
                  value={sectionDirection(open, section)}
                  onValue={(deg) => typedEdit((l) => setSectionDirection(l, section, deg))}
                />
              </div>
              <div>
                Curve
                <Num
                  label="Curve"
                  unit="°"
                  min={-MAX_CURVE}
                  max={MAX_CURVE}
                  value={open.sections[section]!.curve}
                  onValue={(deg) => typedEdit((l) => setSectionCurve(l, section, deg))}
                />
              </div>
              <label className="check">
                <input
                  type="checkbox"
                  checked={open.sections[section]!.locked}
                  onChange={() => attempt((l) => toggleSectionLock(l, section))}
                />{' '}
                Lock length
              </label>
            </>
          )}
          <button
            className="soft"
            onClick={() => {
              attempt((l) => splitSection(l, section, 0.5, nextSectionName(drawing)), 'split');
              select({ piece: open.id, kind: 'corner', index: section + 1 });
            }}
          >
            {isSmooth(open, section) ? 'Add point' : 'Add corner'}
          </button>
          {open.sections[section]!.curve !== 0 && (
            <small>
              {formatLength(straightLength(open, section), unit)} end to end ·{' '}
              {formatLength(sectionRadius(open, section)!, unit)} radius
            </small>
          )}
        </div>
      )}
      {shaping && open && corner !== null && (
        <div className="planFields">
          <LengthInput
            label="Right from origin"
            signed
            unit={unit}
            value={open.corners[corner]!.x}
            onValue={(x) => typedEdit((l) => placeCorner(l, corner, { x, y: l.corners[corner]!.y }))}
          />
          <LengthInput
            label="Up from origin"
            signed
            unit={unit}
            value={open.corners[corner]!.y}
            onValue={(y) => typedEdit((l) => placeCorner(l, corner, { x: l.corners[corner]!.x, y }))}
          />
          <label className="check">
            <input
              type="checkbox"
              checked={open.corners[corner]!.fixed}
              onChange={(e) => attempt((l) => setCorner(l, corner, { fixed: e.target.checked }))}
            />{' '}
            Fix in place
          </label>
          <label className="check">
            <input
              type="checkbox"
              checked={!!open.corners[corner]!.smooth}
              onChange={(e) => attempt((l) => setSmooth(l, corner, e.target.checked))}
            />{' '}
            Smooth
          </label>
          <button
            className="soft"
            onClick={() => {
              if (open.corners.length < 2) return remove(open.id);
              attempt((l) => removeCorner(l, corner), 'join');
              select(undefined);
            }}
          >
            <Trash2 />
            Delete corner {corner + 1}
          </button>
        </div>
      )}
      {shaping && current?.kind === 'oval' && (
        <div className="planFields">
          <NameInput label="Oval name" value={current.name} onValue={(name) => replace({ ...current, name })} />
          {(['width', 'height'] as const).map((key) => (
            <LengthInput
              key={key}
              label={key === 'width' ? 'Width' : 'Height'}
              unit={unit}
              value={current[key]}
              onValue={(mm) => {
                canvas.settle();
                replace({ ...current, [key]: mm });
              }}
            />
          ))}
          {(['x', 'y'] as const).map((key) => (
            <LengthInput
              key={key}
              label={key === 'x' ? 'Center right' : 'Center up'}
              signed
              unit={unit}
              value={current[key]}
              onValue={(mm) => {
                canvas.settle();
                replace({ ...current, [key]: mm });
              }}
            />
          ))}
          {(['rotation', 'start'] as const).map((key) => (
            <div key={key}>
              {key === 'rotation' ? 'Tilt' : 'Start at'}
              <Num
                label={key === 'rotation' ? 'Tilt' : 'Start at'}
                unit="°"
                min={-360}
                max={360}
                value={current[key]}
                onValue={(deg) => replace({ ...current, [key]: deg })}
              />
            </div>
          ))}
        </div>
      )}
      {shaping && !drawingNow && nextRow}
      {shaping && current && bounds && (
        <div className="inline planActions">
          <button className="soft" onClick={() => replace(reversePiece(current), 'reverse')}>
            Reverse path
          </button>
          <button className="soft" onClick={() => replace(flipPiece(current, (bounds.left + bounds.right) / 2))}>
            Flip left to right
          </button>
          <button
            className="soft"
            disabled={pieces.length >= 32}
            onClick={() => {
              const id = newId('piece');
              canvas.settle();
              commit([...pieces, mirrorCopy(current, bounds.right + 3 * snapTo, id)]);
              draw(undefined);
              select({ piece: id, kind: 'section', index: 0 });
            }}
          >
            Mirror copy
          </button>
          {open && !open.closed && open.corners.length > 1 && (
            <button
              className="soft"
              onClick={() => {
                draw(undefined);
                typedEdit(mirrorJoin);
              }}
            >
              Mirror and join
            </button>
          )}
          {open && (open.closed || open.corners.length > 2) && (
            <button
              className="soft"
              onClick={() => {
                draw(undefined);
                attempt((l) => (l.closed ? openLine(l) : closeLine(l, nextSectionName(drawing))));
              }}
            >
              {open.closed ? 'Open shape' : 'Close shape'}
            </button>
          )}
          {open && open.corners.length > 2 && (
            <button
              className="soft"
              onClick={() => attempt((l) => smoothAll(l, !l.corners.every((c) => c.smooth)))}
            >
              {open.corners.every((c) => c.smooth) ? 'Make all corners' : 'Smooth all'}
            </button>
          )}
          <button className="danger" onClick={() => remove(current.id)}>
            Delete piece
          </button>
        </div>
      )}
      {shaping && open && bounds && open.sections.length > 0 && !drawingNow && (
        <div className="inline planNext">
          {(
            [
              ['Overall width', bounds.right - bounds.left],
              ['Overall height', bounds.top - bounds.bottom],
            ] as const
          ).map(
            ([label, value]) =>
              value > 1 && (
                <LengthInput
                  key={label}
                  label={label}
                  unit={unit}
                  value={value}
                  onValue={(mm) => typedEdit((l) => scalePiece(l, mm / value))}
                />
              ),
          )}
          <small>Changing one resizes the whole piece.</small>
        </div>
      )}
      <ReferencePanel
        id={planId}
        view={() => view}
        hidden={!shaping}
        loaded={() => {
          canvas.reset();
          report(undefined);
        }}
        failed={explain}
        remove={() => mark(undefined)}
        tools={
          <button
            className={marks ? 'active' : 'soft'}
            onClick={() => {
              draw(undefined);
              mark(marks ? undefined : []);
            }}
          >
            {marks ? 'Cancel scale' : 'Set scale'}
          </button>
        }
      >
        {marks && reference && (
          <div className="inline">
            <span>
              {marks.length < 2
                ? 'Click two points on the picture that are a known distance apart.'
                : 'Click again to move the second mark.'}
            </span>
            {marks.length === 2 && (
              <LengthInput
                label="Distance between marks"
                unit={unit}
                value={Math.hypot(marks[1]!.x - marks[0]!.x, marks[1]!.y - marks[0]!.y)}
                onValue={(mm) => {
                  try {
                    setReference(planId, scaleReference(reference, [marks[0]!, marks[1]!], mm));
                    mark(undefined);
                    canvas.settle();
                  } catch (e) {
                    explain(e);
                  }
                }}
              />
            )}
          </div>
        )}
      </ReferencePanel>
    </div>
  );
}
