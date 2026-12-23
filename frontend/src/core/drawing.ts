import { isDraft } from 'immer';
import { newId } from './ids';
import type {
  LengthUnit,
  PlanCorner,
  PlanDrawing,
  PlanLine,
  PlanOval,
  PlanPiece,
  PlanSection,
  PropDesign,
  RoutePoint,
} from './model';
import { onCubic, splines, type Knot } from './smooth';

/** Geometry for prop plans. Every edit returns a new piece and leaves the original alone. */

export const MM: Record<LengthUnit, number> = { in: 25.4, ft: 304.8, cm: 10, mm: 1 };
export const MAX_CURVE = 330;
export const MAX_CORNERS = 128;
/** 100 meters from the origin. */
export const MAX_POSITION = 100_000;
/** Shorter sections have no usable direction. */
export const MIN_LENGTH = 0.1;
const NEAR = 0.01;
const radians = (deg: number) => (deg * Math.PI) / 180;
const degrees = (rad: number) => (rad * 180) / Math.PI;

// ------------------------------------------------------------ typed lengths

const unitNames: Record<string, LengthUnit> = {
  '"': 'in',
  '”': 'in',
  in: 'in',
  inch: 'in',
  inches: 'in',
  "'": 'ft',
  '’': 'ft',
  ft: 'ft',
  foot: 'ft',
  feet: 'ft',
  cm: 'cm',
  mm: 'mm',
};
const amount = String.raw`(?:(\d+(?:\.\d+)?|\.\d+)(?![\d.]*\s*/))?(?:(?:\s+|^)(\d+)\s*/\s*(\d+))?`;
const term = new RegExp(String.raw`^\s*${amount}\s*("|”|'|’|[a-z]+)?\s*`, 'i');

/** Reads “36”, “3 ft 2 1/2 in”, 3'2" or “914 mm”. Returns null for anything else. */
export function parseLength(text: string, unit: LengthUnit): number | null {
  let rest = text.trim();
  const negative = rest.startsWith('-');
  if (negative) rest = rest.slice(1).trim();
  let total = 0;
  let previous: LengthUnit | undefined;
  for (let i = 0; rest; i++) {
    const m = term.exec(rest);
    if (!m || (m[1] === undefined && m[2] === undefined) || i > 1) return null;
    const named = m[4] === undefined ? undefined : unitNames[m[4].toLowerCase()];
    if (m[4] !== undefined && !named) return null;
    // Two numbers only make sense as feet followed by inches.
    if (i && (previous !== 'ft' || (named && named !== 'in'))) return null;
    const value = Number(m[1] ?? 0) + (m[2] ? Number(m[2]) / Number(m[3]) : 0);
    if (!Number.isFinite(value)) return null;
    previous = named ?? (i ? 'in' : unit);
    total += value * MM[previous];
    rest = rest.slice(m[0].length);
    // “3 4” is ambiguous without a feet mark.
    if (rest && !named) return null;
  }
  return text.trim() === '' || text.trim() === '-' ? null : negative ? -total : total;
}

const trim = (n: number, digits: number) => String(+n.toFixed(digits) || 0);
export function formatLength(mm: number, unit: LengthUnit): string {
  if (unit !== 'ft') return trim(mm / MM[unit], unit === 'mm' ? 1 : unit === 'cm' ? 2 : 3) + ' ' + unit;
  const inches = +(Math.abs(mm) / MM.in).toFixed(3);
  const feet = Math.floor(inches / 12);
  const rest = trim(inches - feet * 12, 3);
  const text = !feet ? rest + ' in' : rest === '0' ? feet + ' ft' : feet + ' ft ' + rest + ' in';
  return mm < 0 && inches ? '-' + text : text;
}

// ------------------------------------------------------------ measuring

const distance = (a: RoutePoint, b: RoutePoint) => Math.hypot(b.x - a.x, b.y - a.y);
/** Length along an arc divided by the straight distance between its ends. */
function arcRatio(curve: number) {
  const half = radians(Math.abs(curve)) / 2;
  return half ? half / Math.sin(half) : 1;
}
export function sectionEnds(line: PlanLine, i: number): [PlanCorner, PlanCorner] {
  return [line.corners[i]!, line.corners[(i + 1) % line.corners.length]!];
}
type Shape = { points: RoutePoint[]; lengths: number[] };
const SHAPE_STEPS = 48;
const shapes = new WeakMap<PlanLine, (Shape | undefined)[]>();
/** Every section that a smooth corner shapes, as a fine outline. Lines never change in place, so one look is enough. */
function smoothShapes(line: PlanLine): (Shape | undefined)[] {
  if (!line.corners.some((c) => c.smooth)) return [];
  const known = shapes.get(line);
  if (known) return known;
  const made = splines(line.corners, line.closed, (i) => {
    const { curve, locked } = line.sections[i]!;
    if (!curve && !locked) return undefined;
    const [a, b] = sectionEnds(line, i);
    const way = Math.atan2(b.y - a.y, b.x - a.x);
    return { from: way - radians(curve) / 2, to: way + radians(curve) / 2 };
  }).map((c) => {
    if (!c) return undefined;
    const points = Array.from({ length: SHAPE_STEPS + 1 }, (_, j) => onCubic(c, j / SHAPE_STEPS));
    return { points, lengths: routeLength(points) };
  });
  if (!isDraft(line)) shapes.set(line, made);
  return made;
}
/** A section that follows its smooth corners has no curve or length of its own. */
export const isSmooth = (line: PlanLine, i: number) => !!smoothShapes(line)[i];
/** Needs more than one straight step to draw. */
export const isBent = (line: PlanLine, i: number) => !!line.sections[i]!.curve || isSmooth(line, i);
export function sectionLength(line: PlanLine, i: number) {
  const shape = smoothShapes(line)[i];
  if (shape) return shape.lengths.at(-1)!;
  const [a, b] = sectionEnds(line, i);
  return distance(a, b) * arcRatio(line.sections[i]!.curve);
}
/** Distance from the first point to each later one. */
export function routeLength(points: RoutePoint[]) {
  let length = 0;
  return points.map((p, i) => {
    if (i) length += Math.hypot(p.x - points[i - 1]!.x, p.y - points[i - 1]!.y);
    return length;
  });
}
// Sample by physical distance, independent of how many corners the user drew.
export function ledPositions(points: RoutePoint[], count: number) {
  if (!points.length) return [];
  const lengths = routeLength(points);
  const total = lengths.at(-1)!;
  const closed =
    points.length > 2 && !Math.hypot(points[0]!.x - points.at(-1)!.x, points[0]!.y - points.at(-1)!.y);
  let j = 1;
  return Array.from({ length: count }, (_, i) => {
    const d = (total * i) / Math.max(1, closed ? count : count - 1);
    while (j < points.length - 1 && lengths[j]! < d) j++;
    const a = points[j - 1]!,
      b = points[j] ?? a;
    const t = (d - lengths[j - 1]!) / (lengths[j]! - lengths[j - 1]! || 1);
    return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
  });
}
export const straightLength = (line: PlanLine, i: number) => distance(...sectionEnds(line, i));
/** Direction between the ends. 0 points right and 90 points up. */
export function sectionDirection(line: PlanLine, i: number) {
  const [a, b] = sectionEnds(line, i);
  const deg = degrees(Math.atan2(b.y - a.y, b.x - a.x));
  return deg < -1e-9 ? deg + 360 : Math.abs(deg);
}
export function sectionRadius(line: PlanLine, i: number) {
  const { curve } = line.sections[i]!;
  return curve ? straightLength(line, i) / (2 * Math.sin(radians(Math.abs(curve)) / 2)) : null;
}

/** A point this share of the way along a section, by distance. */
export function pointOnSection(line: PlanLine, i: number, t: number): RoutePoint {
  const shape = smoothShapes(line)[i];
  if (shape) {
    const { points, lengths } = shape;
    const want = Math.max(0, Math.min(1, t)) * lengths.at(-1)!;
    const j = Math.max(
      1,
      Math.min(
        SHAPE_STEPS,
        lengths.findIndex((d, k) => k > 0 && d >= want),
      ),
    );
    const [a, b] = [points[j - 1]!, points[j]!];
    const u = (want - lengths[j - 1]!) / (lengths[j]! - lengths[j - 1]! || 1);
    return { x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u };
  }
  const [a, b] = sectionEnds(line, i);
  const { curve } = line.sections[i]!;
  if (!curve) return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
  const turn = radians(curve);
  const radius = distance(a, b) / (2 * Math.sin(turn / 2));
  const from = Math.atan2(b.y - a.y, b.x - a.x) - turn / 2;
  return {
    x: a.x + radius * (Math.sin(from + turn * t) - Math.sin(from)),
    y: a.y - radius * (Math.cos(from + turn * t) - Math.cos(from)),
  };
}
export function ovalPoint(oval: PlanOval, t: number): RoutePoint {
  const angle = radians(oval.start) + (oval.clockwise ? -1 : 1) * 2 * Math.PI * t;
  const r = radians(oval.rotation);
  const x = (Math.cos(angle) * oval.width) / 2,
    y = (Math.sin(angle) * oval.height) / 2;
  return { x: oval.x + x * Math.cos(r) - y * Math.sin(r), y: oval.y + x * Math.sin(r) + y * Math.cos(r) };
}

/** Straight steps along the path. A closed piece repeats its first point at the end. */
export function tracePiece(piece: PlanPiece, limit = 512): RoutePoint[] {
  if (piece.kind === 'oval') {
    const n = Math.min(120, limit - 1);
    const points = Array.from({ length: n }, (_, i) => ovalPoint(piece, i / n));
    return [...points, points[0]!];
  }
  const [first] = piece.corners;
  if (!first) return [];
  const curved = piece.sections.filter((_, i) => isBent(piece, i)).length;
  const steps = curved
    ? Math.max(1, Math.min(48, 1 + Math.floor((limit - 1 - piece.sections.length) / curved)))
    : 1;
  const points: RoutePoint[] = [{ x: first.x, y: first.y }];
  piece.sections.forEach((_, i) => {
    for (let k = 1; isBent(piece, i) && k < steps; k++) points.push(pointOnSection(piece, i, k / steps));
    const [, end] = sectionEnds(piece, i);
    points.push({ x: end.x, y: end.y });
  });
  return points;
}
export function pieceLength(piece: PlanPiece) {
  if (piece.kind === 'line') return piece.sections.reduce((sum, _, i) => sum + sectionLength(piece, i), 0);
  // Ramanujan's approximation. Exact for a circle.
  const a = piece.width / 2,
    b = piece.height / 2;
  const h = ((a - b) / (a + b)) ** 2;
  return Math.PI * (a + b) * (1 + (3 * h) / (10 + Math.sqrt(4 - 3 * h)));
}
/** A piece with one corner is only a starting point. */
export const drawnPieces = (drawing: PlanDrawing) =>
  drawing.pieces.filter((p) => p.kind === 'oval' || p.sections.length > 0);
export function drawingBounds(drawing: PlanDrawing) {
  const points = drawing.pieces.flatMap((p) => tracePiece(p));
  if (!points.length) return null;
  const xs = points.map((p) => p.x),
    ys = points.map((p) => p.y);
  return { left: Math.min(...xs), right: Math.max(...xs), bottom: Math.min(...ys), top: Math.max(...ys) };
}

// ------------------------------------------------------------ edits that respect locks

export interface Release {
  kind: 'corner' | 'section';
  index: number;
}
/** An edit that cannot keep every lock. Lists the locks a person could release. */
export class DrawingConflict extends Error {
  constructor(
    message: string,
    readonly releases: Release[],
  ) {
    super(message);
  }
}
const wrap = (line: PlanLine, i: number) => (i + line.corners.length) % line.corners.length;
const fixedIn = (line: PlanLine, moved: number[]): Release[] =>
  moved.filter((i) => line.corners[i]!.fixed).map((index) => ({ kind: 'corner', index }));

function checked(line: PlanLine): PlanLine {
  if (line.corners.some((c) => !(Math.abs(c.x) <= MAX_POSITION && Math.abs(c.y) <= MAX_POSITION)))
    throw Error('Keep the drawing within 100 meters.');
  if (line.sections.some((_, i) => straightLength(line, i) < MIN_LENGTH))
    throw Error('A section needs two separate ends.');
  return line;
}
function shift(line: PlanLine, moved: number[], dx: number, dy: number): PlanLine {
  const set = new Set(moved);
  return checked({
    ...line,
    corners: line.corners.map((c, i) => (set.has(i) ? { ...c, x: c.x + dx, y: c.y + dy } : c)),
  });
}
const withSection = (line: PlanLine, i: number, patch: Partial<PlanSection>): PlanLine => ({
  ...line,
  sections: line.sections.map((s, j) => (i === j ? { ...s, ...patch } : s)),
});

/**
 * Points section i along a new vector. The start stays put and everything after
 * it moves as one unit, so later lengths and directions are kept. On a closed
 * line one unlocked section must absorb the change. The most parallel one keeps
 * the shape closest to what was drawn.
 */
function redirect(line: PlanLine, i: number, dx: number, dy: number): PlanLine {
  const [a, b] = sectionEnds(line, i);
  const mx = a.x + dx - b.x,
    my = a.y + dy - b.y;
  if (Math.hypot(mx, my) < 1e-9) return line;
  if (!line.closed) {
    const moved = line.corners.map((_, k) => k).slice(i + 1);
    const blocked = fixedIn(line, moved);
    if (blocked.length) throw new DrawingConflict('This change moves a corner that is fixed in place.', blocked);
    return shift(line, moved, mx, my);
  }
  const n = line.corners.length;
  const options: { moved: number[]; score: number }[] = [];
  const blocked: Release[] = [];
  for (let step = 1; step < n; step++) {
    const k = wrap(line, i + step);
    const moved = Array.from({ length: step }, (_, j) => wrap(line, i + 1 + j));
    const stops = fixedIn(line, moved);
    const release: Release[] = line.sections[k]!.locked ? [{ kind: 'section', index: k }] : [];
    if (stops.length || release.length) {
      blocked.push(...stops, ...release);
      continue;
    }
    const [c, d] = sectionEnds(line, k);
    options.push({ moved, score: Math.abs((d.x - c.x) * mx + (d.y - c.y) * my) / distance(c, d) });
  }
  if (!options.length) {
    const unique = blocked.filter(
      (r, j) => blocked.findIndex((o) => o.kind === r.kind && o.index === r.index) === j,
    );
    throw new DrawingConflict('Every other side of this closed shape is locked or fixed.', unique);
  }
  const best = options.reduce((a, b) => (b.score > a.score + 1e-6 ? b : a));
  return shift(line, best.moved, mx, my);
}

/** Sets the length along a section and locks it. */
export function setSectionLength(line: PlanLine, i: number, length: number): PlanLine {
  if (!(length >= MIN_LENGTH)) throw Error('Enter a length greater than zero.');
  if (isSmooth(line, i))
    throw Error('This section follows its smooth points. Make them corners to give it a length.');
  const scale = length / sectionLength(line, i);
  const [a, b] = sectionEnds(line, i);
  return withSection(redirect(line, i, (b.x - a.x) * scale, (b.y - a.y) * scale), i, { locked: true });
}
export function setSectionDirection(line: PlanLine, i: number, deg: number): PlanLine {
  const length = straightLength(line, i),
    angle = radians(deg);
  return redirect(line, i, Math.cos(angle) * length, Math.sin(angle) * length);
}
/** A locked section keeps its length along the curve, so its ends move closer together. */
export function setSectionCurve(line: PlanLine, i: number, curve: number): PlanLine {
  if (!(Math.abs(curve) <= MAX_CURVE)) throw Error('Curve must be between -330 and 330 degrees.');
  const next = withSection(line, i, { curve });
  if (!line.sections[i]!.locked) return next;
  const [a, b] = sectionEnds(line, i);
  const scale = arcRatio(line.sections[i]!.curve) / arcRatio(curve);
  return redirect(next, i, (b.x - a.x) * scale, (b.y - a.y) * scale);
}
/** The curve whose middle passes closest to a dragged point. */
export function curveThrough(line: PlanLine, i: number, p: RoutePoint) {
  const [a, b] = sectionEnds(line, i);
  const chord = distance(a, b);
  const mx = (a.x + b.x) / 2,
    my = (a.y + b.y) / 2;
  // Distance to the right of travel. A left turn bulges right.
  const depth = ((p.x - mx) * (b.y - a.y) - (p.y - my) * (b.x - a.x)) / chord;
  const curve = Math.round(degrees(4 * Math.atan((2 * depth) / chord)));
  return Math.abs(curve) < 4 ? 0 : Math.max(-MAX_CURVE, Math.min(MAX_CURVE, curve));
}
export const toggleSectionLock = (line: PlanLine, i: number) =>
  withSection(line, i, { locked: !line.sections[i]!.locked });
export const renameSection = (line: PlanLine, i: number, name: string) => withSection(line, i, { name });
export const setCorner = (line: PlanLine, i: number, patch: Partial<PlanCorner>): PlanLine => ({
  ...line,
  corners: line.corners.map((c, j) => (i === j ? { ...c, ...patch } : c)),
});

/**
 * Moves a corner toward a point while keeping every locked length. With one
 * locked neighbor it swings around that neighbor. With two, it swings and
 * carries the locked run beyond it.
 */
export function moveCorner(line: PlanLine, i: number, target: RoutePoint): PlanLine {
  const here = line.corners[i]!;
  if (here.fixed) throw new DrawingConflict('This corner is fixed in place.', [{ kind: 'corner', index: i }]);
  const n = line.corners.length;
  const before = i > 0 || line.closed ? wrap(line, i - 1) : null;
  const after = i < n - 1 || line.closed ? i : null;
  const lockedBefore = before !== null && !!line.sections[before]?.locked;
  const lockedAfter = after !== null && !!line.sections[after]?.locked;
  function swing(pivot: number, moved: number[]) {
    const p = line.corners[pivot]!;
    const radius = distance(p, here);
    const reach = distance(p, target);
    const toward = reach < 1e-6 ? here : target;
    const scale = radius / distance(p, toward);
    return shift(line, moved, p.x + (toward.x - p.x) * scale - here.x, p.y + (toward.y - p.y) * scale - here.y);
  }
  if (!lockedBefore && !lockedAfter) return shift(line, [i], target.x - here.x, target.y - here.y);
  if (lockedBefore !== lockedAfter) return swing(lockedBefore ? before! : wrap(line, i + 1), [i]);

  const releases: Release[] = [
    { kind: 'section', index: before! },
    { kind: 'section', index: after! },
  ];
  for (const dir of [1, -1]) {
    const pivot = wrap(line, i - dir);
    const moved = [i];
    let blocked = false;
    for (let k = i; ;) {
      if (!line.closed && (dir > 0 ? k === n - 1 : k === 0)) break;
      if (!line.sections[dir > 0 ? k : wrap(line, k - 1)]!.locked) break;
      k = wrap(line, k + dir);
      if (k === pivot || moved.includes(k)) {
        blocked = true;
        break;
      }
      moved.push(k);
    }
    const stops = fixedIn(line, moved);
    releases.push(...stops);
    if (!blocked && !stops.length) return swing(pivot, moved);
  }
  throw new DrawingConflict('The lengths on both sides are locked, so this corner cannot move.', releases);
}

/** Typed coordinates must land exactly, unlike a drag. */
export function placeCorner(line: PlanLine, i: number, target: RoutePoint): PlanLine {
  const next = moveCorner(line, i, target);
  if (distance(next.corners[i]!, target) <= NEAR) return next;
  const releases: Release[] = [];
  for (const s of [line.closed ? wrap(line, i - 1) : i - 1, i])
    if (line.sections[s]?.locked) releases.push({ kind: 'section', index: s });
  throw new DrawingConflict('A locked length does not reach that position.', releases);
}

// ------------------------------------------------------------ building pieces

/** Free section names, one after another. */
export function sectionNames(drawing: PlanDrawing) {
  const used = new Set(
    drawing.pieces
      .flatMap((p) => (p.kind === 'oval' ? [p.name] : p.sections.map((s) => s.name)))
      .map((s) => s.trim().toLowerCase()),
  );
  let n = 0;
  return () => {
    do n++;
    while (used.has('section ' + n));
    return 'Section ' + n;
  };
}
export const nextSectionName = (drawing: PlanDrawing) => sectionNames(drawing)();
export function appendCorner(line: PlanLine, p: Knot, name: string, locked = false): PlanLine {
  if (line.closed) throw Error('Open this shape before adding to it.');
  return checked({
    ...line,
    corners: [...line.corners, { x: p.x, y: p.y, fixed: false, ...(p.smooth && { smooth: true }) }],
    sections: line.corners.length
      ? [...line.sections, { id: newId('section'), name, curve: 0, locked }]
      : line.sections,
  });
}
/** Splits without moving the path, so any planned light position is unchanged. A smooth line may settle slightly. */
export function splitSection(line: PlanLine, i: number, t: number, name: string): PlanLine {
  const s = line.sections[i]!;
  const p = pointOnSection(line, i, t);
  const corners = line.corners.slice();
  corners.splice(i + 1, 0, { ...p, fixed: false, ...(isSmooth(line, i) && { smooth: true }) });
  const sections = line.sections.slice();
  sections.splice(
    i,
    1,
    { ...s, curve: s.curve * t },
    { ...s, id: newId('section'), name, curve: s.curve * (1 - t) },
  );
  return checked({ ...line, corners, sections });
}
/** Joins the sections on either side with a new unlocked straight one. */
export function removeCorner(line: PlanLine, i: number): PlanLine {
  const n = line.corners.length;
  const corners = line.corners.filter((_, k) => k !== i);
  if (!line.closed && (i === 0 || i === n - 1))
    return { ...line, corners, sections: i ? line.sections.slice(0, -1) : line.sections.slice(1) };
  if (line.closed && n === 3) return removeCorner(openLine(line), i);
  const before = line.closed ? wrap(line, i - 1) : i - 1;
  const sections = line.sections
    .map((s, k) => (k === before ? { ...s, id: newId('section'), curve: 0, locked: false } : s))
    .filter((_, k) => k !== i);
  return checked({ ...line, corners, sections });
}
export function closeLine(line: PlanLine, name: string): PlanLine {
  if (line.closed) return line;
  const last = line.corners.length - 1;
  const joined = last > 0 && distance(line.corners[0]!, line.corners[last]!) < MIN_LENGTH;
  if (last + (joined ? 0 : 1) < 3) throw Error('Draw at least three corners before closing the shape.');
  return joined
    ? { ...line, closed: true, corners: line.corners.slice(0, -1) }
    : {
        ...line,
        closed: true,
        sections: [...line.sections, { id: newId('section'), name, curve: 0, locked: false }],
      };
}
/** Removes the last side. */
export const openLine = (line: PlanLine): PlanLine =>
  line.closed ? { ...line, closed: false, sections: line.sections.slice(0, -1) } : line;

/** Makes one corner smooth or sharp again. */
export const setSmooth = (line: PlanLine, i: number, smooth: boolean): PlanLine =>
  setCorner(line, i, { smooth: smooth || undefined });
export const smoothAll = (line: PlanLine, smooth: boolean): PlanLine => ({
  ...line,
  corners: line.corners.map((c) => ({ ...c, smooth: smooth || undefined })),
});
/** Resizes everything about the lower left of the shape. A length somebody measured cannot follow. */
export function scalePiece(line: PlanLine, scale: number): PlanLine {
  if (!(scale > 0 && Number.isFinite(scale))) throw Error('Enter a size greater than zero.');
  const releases: Release[] = [
    ...line.sections.flatMap((s, index) => (s.locked ? [{ kind: 'section' as const, index }] : [])),
    ...line.corners.flatMap((c, index) => (c.fixed ? [{ kind: 'corner' as const, index }] : [])),
  ];
  if (releases.length)
    throw new DrawingConflict('A locked length or corner keeps this from being resized.', releases);
  const b = drawingBounds({ unit: 'mm', pieces: [line] })!;
  return checked({
    ...line,
    corners: line.corners.map((c) => ({
      ...c,
      x: b.left + (c.x - b.left) * scale,
      y: b.bottom + (c.y - b.bottom) * scale,
    })),
  });
}
/** Adds a stroke drawn by hand to an open line, or starts a new one. */
export function appendStroke(line: PlanLine | undefined, knots: Knot[], name: () => string): PlanLine {
  let next: PlanLine = line ?? { kind: 'line', id: newId('piece'), closed: false, corners: [], sections: [] };
  const [first, last] = [knots[0]!, knots.at(-1)!];
  const loop = !line && knots.length > 3 && first.x === last.x && first.y === last.y;
  const from = next.corners.at(-1);
  // A stroke that starts where the line ends continues it.
  const joined = !!from && distance(from, first) < 0.01;
  if (joined && first.smooth && line!.corners.length > 1 && !from.fixed)
    next = setSmooth(next, next.corners.length - 1, true);
  for (const k of knots.slice(joined ? 1 : 0, loop ? -1 : undefined))
    next = appendCorner(next, k, next.corners.length ? name() : '');
  return loop ? closeLine(next, name()) : next;
}

export function reversePiece(piece: PlanPiece): PlanPiece {
  if (piece.kind === 'oval') return { ...piece, clockwise: !piece.clockwise };
  const back = piece.sections.map((s) => ({ ...s, curve: -s.curve || 0 })).reverse();
  // Keep a closed shape starting at the same corner.
  if (piece.closed) {
    const [first, ...rest] = piece.corners;
    return { ...piece, corners: [first!, ...rest.reverse()], sections: back };
  }
  return { ...piece, corners: [...piece.corners].reverse(), sections: back };
}
/** Reflects the shape left to right around x. Travel order stays the same. */
export function flipPiece(piece: PlanPiece, x: number): PlanPiece {
  if (piece.kind === 'oval')
    return {
      ...piece,
      x: 2 * x - piece.x,
      rotation: -piece.rotation || 0,
      start: (((180 - piece.start) % 360) + 360) % 360,
      clockwise: !piece.clockwise,
    };
  return {
    ...piece,
    corners: piece.corners.map((c) => ({ ...c, x: 2 * x - c.x })),
    sections: piece.sections.map((s) => ({ ...s, curve: -s.curve || 0 })),
  };
}
const mirrored = (name: string) => name.slice(0, 32 - 7).trimEnd() + ' mirror';
/** A separate mirrored piece beside the original. Its wiring is still undecided. */
export function mirrorCopy(piece: PlanPiece, x: number, id: string): PlanPiece {
  const copy = flipPiece(piece, x);
  if (copy.kind === 'oval') return { ...copy, id, name: mirrored(copy.name) };
  return {
    ...copy,
    id,
    corners: copy.corners.map((c) => ({ ...c, fixed: false })),
    sections: copy.sections.map((s) => ({ ...s, id: newId('section'), name: mirrored(s.name) })),
  };
}
/** Continues one open line down its mirrored side, joined at the last corner. */
export function mirrorJoin(line: PlanLine): PlanLine {
  if (line.closed || line.corners.length < 2) throw Error('Draw one open side before mirroring it.');
  const x = line.corners.at(-1)!.x;
  const side = reversePiece(mirrorCopy(line, x, line.id)) as PlanLine;
  return checked({
    ...line,
    corners: [...line.corners, ...side.corners.slice(1)],
    sections: [...line.sections, ...side.sections],
  });
}

// ------------------------------------------------------------ hardware profiles

const canvas = { width: 480, height: 320, margin: 20 };
/** Fits drawing points into the profile canvas, which has no physical units. */
export function canvasFit(points: RoutePoint[]) {
  const xs = points.map((p) => p.x),
    ys = points.map((p) => p.y);
  const left = Math.min(...xs),
    right = Math.max(...xs),
    bottom = Math.min(...ys),
    top = Math.max(...ys);
  const scale = Math.min(
    (canvas.width - 2 * canvas.margin) / Math.max(right - left, 1e-6),
    (canvas.height - 2 * canvas.margin) / Math.max(top - bottom, 1e-6),
  );
  return (p: RoutePoint): RoutePoint => ({
    x: canvas.width / 2 + (p.x - (left + right) / 2) * scale,
    y: canvas.height / 2 - (p.y - (bottom + top) / 2) * scale,
  });
}
export function canvasRoute(drawing: PlanDrawing): RoutePoint[] {
  const pieces = drawnPieces(drawing);
  const [piece] = pieces;
  if (!piece || pieces.length !== 1) throw Error('Draw one connected route first.');
  const route = tracePiece(piece, 128);
  return route.map(canvasFit(route));
}

/** Format 3 plans from milestone 2A used canvas points. Every length stays a drawn estimate. */
export function sketchDrawing(points: RoutePoint[], id: string): PlanDrawing {
  const scale = MM.in / 10;
  const corners = points
    .map((p) => ({ x: p.x * scale, y: (canvas.height - p.y) * scale, fixed: false }))
    .filter((p, i, all) => !i || distance(p, all[i - 1]!) >= MIN_LENGTH);
  if (!corners.length) return { unit: 'in', pieces: [] };
  const line: PlanLine = {
    kind: 'line',
    id,
    closed: false,
    corners,
    sections: corners
      .slice(1)
      .map((_, i) => ({ id: id + '-' + i, name: 'Section ' + (i + 1), curve: 0, locked: false })),
  };
  const ends = corners.length > 3 && distance(corners[0]!, corners.at(-1)!) < MIN_LENGTH;
  return { unit: 'in', pieces: [ends ? closeLine(line, '') : line] };
}

/** One position per light on a profile. Null means nobody has drawn where that light is. */
export function profileLights(design: PropDesign, count: number): (RoutePoint | null)[] {
  return design.lights?.length === count ? design.lights : ledPositions(design.points, count);
}
