import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Lock,
  LockOpen,
  Maximize,
  Trash2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  appendCorner,
  closeLine,
  curveThrough,
  DrawingConflict,
  drawingBounds,
  drawnPieces,
  flipPiece,
  formatLength,
  MAX_CORNERS,
  MAX_CURVE,
  MAX_POSITION,
  MIN_LENGTH,
  mirrorCopy,
  mirrorJoin,
  MM,
  moveCorner,
  nextSectionName,
  openLine,
  parseLength,
  pieceLength,
  placeCorner,
  pointOnSection,
  removeCorner,
  renameSection,
  reversePiece,
  sectionDirection,
  sectionLength,
  sectionRadius,
  setCorner,
  setSectionCurve,
  setSectionDirection,
  setSectionLength,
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
  type PlanLine,
  type PlanPiece,
  type PropDesign,
  type RoutePoint,
} from '../core/model';
import { ledPositions, partColors } from '../core/props';
import { Btn, drag, Num } from './kit';
import {
  readReference,
  referenceSize,
  referenceTypes,
  scaleReference,
  setReference,
  useReferences,
} from './planReference';

type Selection = { piece: string; kind: 'corner' | 'section'; index: number };
type Issue = { message: string; piece?: string; releases: Release[] };
type View = { x: number; y: number; w: number; h: number };

const unitNames: Record<LengthUnit, string> = {
  in: 'Inches',
  ft: 'Feet and inches',
  cm: 'Centimeters',
  mm: 'Millimeters',
};
const gridSteps = {
  imperial: [1, 2, 6, 12, 24, 60, 120, 600].map((n) => n * MM.in),
  metric: [10, 20, 50, 100, 200, 500, 1000, 5000],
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

function LengthInput({
  label,
  value,
  unit,
  onValue,
  signed = false,
}: {
  label: string;
  value: number | null;
  unit: LengthUnit;
  onValue: (mm: number) => void;
  signed?: boolean;
}) {
  const [text, input] = useState<string | null>(null);
  const parsed = text === null ? null : parseLength(text, unit);
  const invalid =
    !!text?.trim() && (parsed === null || Math.abs(parsed) > MAX_POSITION || (!signed && parsed < MIN_LENGTH));
  return (
    <label className="planLength">
      {label}
      <input
        aria-label={label}
        aria-invalid={invalid}
        title={invalid ? 'Try 36, 3 ft 2 in or 914 mm' : undefined}
        placeholder={formatLength(36 * MM.in, unit)}
        value={text ?? (value === null ? '' : formatLength(value, unit))}
        onChange={(e) => input(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur();
        }}
        onBlur={() => {
          if (parsed !== null && !invalid) onValue(parsed);
          input(null);
        }}
      />
    </label>
  );
}
function NameInput({ label, value, onValue }: { label: string; value: string; onValue: (v: string) => void }) {
  return (
    <label>
      {label}
      <input
        key={value}
        aria-label={label}
        defaultValue={value}
        maxLength={32}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur();
        }}
        onBlur={(e) => {
          const name = e.target.value.trim();
          if (!name) e.target.value = value;
          else if (name !== value) onValue(name);
        }}
      />
    </label>
  );
}

export function PlanEditor({
  planId,
  drawing,
  change,
  leds,
  parts,
  part,
  snap,
  testing,
}: {
  planId: string;
  drawing: PlanDrawing;
  change: (next: PlanDrawing) => void;
  leds: number | null;
  parts: PropDesign['parts'];
  part: number;
  snap: boolean;
  testing: boolean;
}) {
  const { unit, pieces } = drawing;
  const svg = useRef<SVGSVGElement>(null);
  const files = useRef<HTMLInputElement>(null);
  const [selection, select] = useState<Selection>();
  /** null means the next click starts a new piece. */
  const [drawn, draw] = useState<string | null | undefined>(pieces.length ? undefined : null);
  const [transient, preview] = useState<PlanPiece>();
  const [issue, report] = useState<Issue>();
  const [zoom, magnify] = useState(1);
  const [typed, type] = useState<number | null>(null);
  const [marks, mark] = useState<RoutePoint[]>();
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
  const current = pieces.find((p) => p.id === (active ?? selection?.piece)) ?? pieces.at(-1);
  const chosen = selection && current?.id === selection.piece ? selection : undefined;
  const open = line(current);
  const section = open && chosen?.kind === 'section' && open.sections[chosen.index] ? chosen.index : null;
  const corner = open && chosen?.kind === 'corner' && open.corners[chosen.index] ? chosen.index : null;

  // Frame the committed drawing only, so the canvas holds still during a drag.
  const view = useMemo(() => {
    const size = reference?.visible ? referenceSize(reference) : undefined;
    const all = fit(
      drawing,
      reference && size && { x: reference.x - size.w / 2, y: reference.y - size.h / 2, ...size },
    );
    if (zoom === 1) return all;
    const at =
      open && corner !== null
        ? open.corners[corner]!
        : open && section !== null
          ? pointOnSection(open, section, 0.5)
          : { x: all.x + all.w / 2, y: all.y + all.h / 2 };
    const w = all.w / zoom,
      h = all.h / zoom;
    return { x: at.x - w / 2, y: at.y - h / 2, w, h };
  }, [drawing, reference, zoom, open, corner, section]);
  const k = view.w / 480;
  const metric = unit === 'cm' || unit === 'mm';
  const snapTo = metric ? 10 : MM.in;
  const steps = metric ? gridSteps.metric : gridSteps.imperial;
  const grid = steps.find((s) => s / k >= 12) ?? steps.at(-1)!;

  const shown = pieces.map((p) => (p.id === transient?.id ? transient : p));
  const lights = useMemo(() => {
    const [only, ...more] = drawnPieces({ unit, pieces: shown });
    return leds !== null && only && !more.length ? ledPositions(tracePiece(only), leds) : [];
  }, [leds, shown]);
  const total = pieces.reduce((sum, p) => sum + pieceLength(p), 0);
  const corners = pieces.reduce((sum, p) => sum + (p.kind === 'line' ? p.corners.length : 0), 0);

  function commit(next: PlanPiece[]) {
    const b = drawingBounds({ unit, pieces: next });
    if (b && Math.max(-b.left, b.right, -b.bottom, b.top) > MAX_POSITION)
      return report({ message: 'Keep the drawing within 100 meters.', releases: [] });
    report(undefined);
    change({ ...drawing, pieces: next });
  }
  const replace = (next: PlanPiece) => commit(pieces.map((p) => (p.id === next.id ? next : p)));
  function explain(e: unknown, piece?: string) {
    report({
      message: e instanceof Error ? e.message : String(e),
      piece,
      releases: e instanceof DrawingConflict ? e.releases : [],
    });
  }
  /** Runs an edit on the selected line. A conflict leaves the drawing as it was. */
  function attempt(edit: (piece: PlanLine) => PlanPiece) {
    if (!open) return;
    try {
      const next = edit(open);
      if (next.kind === 'line' && next.corners.length >= MAX_CORNERS)
        throw Error('One line can have at most ' + (MAX_CORNERS - 1) + ' corners.');
      if (next !== open) replace(next);
      else report(undefined);
    } catch (e) {
      explain(e, open.id);
    }
  }
  function location(e: { clientX: number; clientY: number }, free = false): RoutePoint {
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.current!.getScreenCTM()!.inverse());
    const round = (v: number) => (snap && !free ? Math.round(v / snapTo) * snapTo : Math.round(v * 10) / 10) || 0;
    return { x: round(p.x), y: round(-p.y) };
  }
  function add(p: RoutePoint, locked = false) {
    const target = active === null ? undefined : line(current);
    if (!target || target.closed) {
      if (pieces.length >= 32) return explain(Error('A plan can have at most 32 pieces.'));
      const id = newId('piece');
      commit([...pieces, { kind: 'line', id, closed: false, corners: [{ ...p, fixed: false }], sections: [] }]);
      draw(id);
      select({ piece: id, kind: 'corner', index: 0 });
      return;
    }
    const [first] = target.corners;
    const near = Math.hypot(p.x - first!.x, p.y - first!.y) < 9 * k;
    if (!locked && near && target.corners.length > 2) {
      attempt((l) => closeLine(l, nextSectionName(drawing)));
      draw(undefined);
      return;
    }
    attempt((l) => appendCorner(l, p, nextSectionName(drawing), locked));
    select({ piece: target.id, kind: 'section', index: target.corners.length - 1 });
  }
  /** Adds a typed length in one of four directions, starting a new line at the origin if needed. */
  function extend(dx: number, dy: number) {
    if (typed === null) return report({ message: 'Enter the length of the next section first.', releases: [] });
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
  async function load(file: File | undefined) {
    if (!file) return;
    try {
      setReference(planId, await readReference(file, view));
      report(undefined);
    } catch (e) {
      explain(e);
    }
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
  let group = 0,
    ends = parts[0]?.leds ?? 0;
  return (
    <div className="planEditor">
      <div className="inline planTools">
        <button
          className={drawingNow ? 'active' : 'soft'}
          onClick={() => {
            draw(drawingNow ? undefined : null);
            mark(undefined);
          }}
        >
          {drawingNow ? 'Finish' : pieces.length ? 'Draw another piece' : 'Draw'}
        </button>
        <button className="soft" disabled={pieces.length >= 32} onClick={addOval}>
          Add oval
        </button>
        <label>
          Units{' '}
          <select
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
        </label>
        <Btn title="Zoom out" disabled={zoom <= 1} onClick={() => magnify(Math.max(1, zoom / 1.5))}>
          <ZoomOut />
        </Btn>
        <Btn title="Fit whole prop" disabled={zoom === 1} onClick={() => magnify(1)}>
          <Maximize />
        </Btn>
        <Btn title="Zoom to selection" disabled={zoom > 12} onClick={() => magnify(zoom * 1.5)}>
          <ZoomIn />
        </Btn>
      </div>
      <svg
        className="routeCanvas"
        aria-label="Draw the prop as the audience sees it"
        viewBox={[view.x, -view.y - view.h, view.w, view.h].join(' ')}
        ref={svg}
        onPointerDown={(e) => {
          if (marks) mark([...marks.slice(0, 1), location(e, true)]);
          else if (drawingNow) add(location(e));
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
        {reference?.visible && (
          <image
            href={reference.url}
            width={reference.width}
            height={reference.height}
            opacity={reference.opacity}
            pointerEvents="none"
            transform={`translate(${reference.x} ${-reference.y}) rotate(${reference.rotation}) scale(${reference.mmPerPixel}) translate(${-reference.width / 2} ${-reference.height / 2})`}
          />
        )}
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
                : piece.sections.map((s, i) =>
                    Array.from({ length: s.curve ? 33 : 2 }, (_, j) =>
                      pointOnSection(piece, i, j / (s.curve ? 32 : 1)),
                    ),
                  );
            const center = drawingBounds({ unit, pieces: [piece] })!;
            const start = tracePiece(piece)[0]!;
            return (
              <g key={piece.id}>
                {spans.map((points, i) => {
                  const picked = chosen?.piece === piece.id && chosen.kind === 'section' && chosen.index === i;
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
                        style={{ cursor: drawingNow ? undefined : 'move' }}
                        onPointerDown={(e) => {
                          if (drawingNow) return;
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
                        {text}
                      </text>
                    </g>
                  );
                })}
                {piece.kind === 'line' &&
                  piece.corners.map((c, i) => {
                    const picked = chosen?.piece === piece.id && chosen.kind === 'corner' && chosen.index === i;
                    const r = (picked ? 6 : 4.5) * k;
                    return (
                      <rect
                        key={i}
                        data-corner={i}
                        x={c.x - r}
                        y={-c.y - r}
                        width={2 * r}
                        height={2 * r}
                        rx={c.fixed ? 0 : r}
                        fill={picked ? '#f3f8ff' : c.fixed ? '#ffbc64' : '#111824'}
                        stroke={flagged(piece.id, 'corner', i) ? '#ff8b7a' : '#81c1ff'}
                        strokeWidth={1.8 * k}
                        style={{ cursor: 'grab' }}
                        onPointerDown={(e) => {
                          if (drawingNow) return;
                          select({ piece: piece.id, kind: 'corner', index: i });
                          follow(e, piece, (p) => moveCorner(piece, i, p));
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
          <g pointerEvents="none">
            {lights.map((p, i) => {
              while (i >= ends && group < parts.length - 1) ends += parts[++group]!.leds;
              const on = testing ? (head - i / lights.length + 1) % 1 < 0.11 : part === group;
              return (
                <circle
                  key={i}
                  cx={p.x}
                  cy={-p.y}
                  r={(on ? 2.8 : 2.3) * k}
                  fill={partColors[group % partColors.length]}
                  opacity={on ? 1 : testing ? 0.15 : 0.6}
                />
              );
            })}
          </g>
          {open && section !== null && !drawingNow && (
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
      <div className="between">
        <span>
          {pieces.length
            ? formatLength(total, unit) +
              (drawnPieces(drawing).length > 1 ? ' in ' + drawnPieces(drawing).length + ' pieces' : ' of path')
            : 'Nothing drawn'}
          {' · '}
          {leds === null ? 'LED count unknown' : leds + ' LEDs'}
        </span>
        <small>≈ marks a drawn length. Enter it to lock it.</small>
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
      {drawingNow && nextRow}
      {open && open.sections.length > 0 && (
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
      {open && section !== null && (
        <div className="planFields">
          <NameInput
            label="Section name"
            value={open.sections[section]!.name}
            onValue={(name) => attempt((l) => renameSection(l, section, name))}
          />
          <LengthInput
            label="Length"
            unit={unit}
            value={sectionLength(open, section)}
            onValue={(mm) => attempt((l) => setSectionLength(l, section, mm))}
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
              onValue={(deg) => attempt((l) => setSectionDirection(l, section, deg))}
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
              onValue={(deg) => attempt((l) => setSectionCurve(l, section, deg))}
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
          <button
            className="soft"
            onClick={() => {
              attempt((l) => splitSection(l, section, 0.5, nextSectionName(drawing)));
              select({ piece: open.id, kind: 'corner', index: section + 1 });
            }}
          >
            Add corner
          </button>
          {open.sections[section]!.curve !== 0 && (
            <small>
              {formatLength(straightLength(open, section), unit)} end to end ·{' '}
              {formatLength(sectionRadius(open, section)!, unit)} radius
            </small>
          )}
        </div>
      )}
      {open && corner !== null && (
        <div className="planFields">
          <LengthInput
            label="Right from origin"
            signed
            unit={unit}
            value={open.corners[corner]!.x}
            onValue={(x) => attempt((l) => placeCorner(l, corner, { x, y: l.corners[corner]!.y }))}
          />
          <LengthInput
            label="Up from origin"
            signed
            unit={unit}
            value={open.corners[corner]!.y}
            onValue={(y) => attempt((l) => placeCorner(l, corner, { x: l.corners[corner]!.x, y }))}
          />
          <label className="check">
            <input
              type="checkbox"
              checked={open.corners[corner]!.fixed}
              onChange={(e) => attempt((l) => setCorner(l, corner, { fixed: e.target.checked }))}
            />{' '}
            Fix in place
          </label>
          <button
            className="soft"
            onClick={() => {
              if (open.corners.length < 2) return remove(open.id);
              attempt((l) => removeCorner(l, corner));
              select(undefined);
            }}
          >
            <Trash2 />
            Delete corner {corner + 1}
          </button>
        </div>
      )}
      {current?.kind === 'oval' && (
        <div className="planFields">
          <NameInput label="Oval name" value={current.name} onValue={(name) => replace({ ...current, name })} />
          {(['width', 'height'] as const).map((key) => (
            <LengthInput
              key={key}
              label={key === 'width' ? 'Width' : 'Height'}
              unit={unit}
              value={current[key]}
              onValue={(mm) => replace({ ...current, [key]: mm })}
            />
          ))}
          {(['x', 'y'] as const).map((key) => (
            <LengthInput
              key={key}
              label={key === 'x' ? 'Center right' : 'Center up'}
              signed
              unit={unit}
              value={current[key]}
              onValue={(mm) => replace({ ...current, [key]: mm })}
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
      {!drawingNow && nextRow}
      {current && bounds && (
        <div className="inline planActions">
          <button className="soft" onClick={() => replace(reversePiece(current))}>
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
                attempt(mirrorJoin);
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
          <button className="danger" onClick={() => remove(current.id)}>
            Delete piece
          </button>
        </div>
      )}
      <div className="planReference">
        <h4>Reference picture</h4>
        <input
          ref={files}
          hidden
          type="file"
          aria-label="Reference picture file"
          accept={referenceTypes}
          onChange={(e) => {
            void load(e.target.files?.[0]);
            e.target.value = '';
          }}
        />
        {reference ? (
          <>
            <div className="inline">
              <label>
                <input
                  type="checkbox"
                  checked={reference.visible}
                  onChange={(e) => setReference(planId, { ...reference, visible: e.target.checked })}
                />{' '}
                Show
              </label>
              <input
                type="range"
                aria-label="Picture opacity"
                min={0.1}
                max={1}
                step={0.05}
                value={reference.opacity}
                onChange={(e) => setReference(planId, { ...reference, opacity: +e.target.value })}
              />
              <button
                className="soft"
                onClick={() => setReference(planId, { ...reference, rotation: (reference.rotation + 90) % 360 })}
              >
                Rotate
              </button>
              <button
                className={marks ? 'active' : 'soft'}
                onClick={() => {
                  draw(undefined);
                  mark(marks ? undefined : []);
                }}
              >
                {marks ? 'Cancel scale' : 'Set scale'}
              </button>
              <button
                className="soft"
                onClick={() => {
                  mark(undefined);
                  setReference(planId, undefined);
                }}
              >
                Remove picture
              </button>
            </div>
            {marks && (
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
                      } catch (e) {
                        explain(e);
                      }
                    }}
                  />
                )}
              </div>
            )}
          </>
        ) : (
          <button className="soft" onClick={() => files.current?.click()}>
            Trace a photo or drawing
          </button>
        )}
        <p>Pictures stay in this window. They are not saved with the show or sent anywhere.</p>
      </div>
    </div>
  );
}
