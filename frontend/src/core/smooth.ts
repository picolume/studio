import type { PropDesign, RoutePoint } from './model';

/**
 * Smooth lines through points somebody clicked or drew by hand. A smooth point
 * has the same direction on both sides. Any other point is a corner.
 */
export interface Knot extends RoutePoint {
  smooth?: boolean;
}
export type Cubic = [RoutePoint, RoutePoint, RoutePoint, RoutePoint];
/** Directions in radians at both ends of a span that already has its own shape. */
export type Heading = { from: number; to: number };

const apart = (a: RoutePoint, b: RoutePoint) => Math.hypot(b.x - a.x, b.y - a.y);
const heading = (a: RoutePoint, b: RoutePoint) => Math.atan2(b.y - a.y, b.x - a.x);
/** The same angle between -180 and 180 degrees. */
const turn = (rad: number) => Math.atan2(Math.sin(rad), Math.cos(rad));

/**
 * One curve per span, or undefined where the span is straight or has its own
 * shape. Hobby's method, from METAFONT, picks directions that keep the bend
 * changing slowly, so a few points already make a round shape.
 */
export function splines(
  knots: readonly Knot[],
  closed: boolean,
  own: (span: number) => Heading | undefined = () => undefined,
): (Cubic | undefined)[] {
  const n = knots.length;
  const spans = closed ? n : n - 1;
  if (n < 2) return [];
  const end = (i: number) => knots[(i + 1) % n]!;
  const lengths = Array.from({ length: spans }, (_, i) => apart(knots[i]!, end(i)));
  const angles = Array.from({ length: spans }, (_, i) => heading(knots[i]!, end(i)));
  const set = Array.from({ length: spans }, (_, i) => own(i));
  const free = set.map((h, i) => !h && lengths[i]! > 1e-9 && !!(knots[i]!.smooth || end(i).smooth));
  // How far each curve leaves and arrives beside its own chord.
  const out = new Array<number>(spans).fill(0),
    into = new Array<number>(spans).fill(0);
  const before = (i: number) => (i ? i - 1 : closed ? spans - 1 : -1);
  const after = (i: number) => (i + 1 < spans ? i + 1 : closed ? 0 : -1);
  for (let round = 0, moved = 1; round < 400 && moved > 1e-9; round++) {
    moved = 0;
    for (let i = 0; i < spans; i++) {
      if (!free[i]) continue;
      const a = before(i);
      let next = into[i]!; // An open end bends like the rest of its span.
      if (knots[i]!.smooth && a >= 0) {
        if (set[a]) next = turn(set[a].to - angles[i]!);
        else if (free[a]) {
          const bend = turn(angles[i]! - angles[a]!);
          next =
            (into[i]! / lengths[i]! - out[a]! / lengths[a]! - (2 * bend) / lengths[a]!) /
            (2 / lengths[a]! + 2 / lengths[i]!);
          into[a] = -bend - next;
        }
      }
      moved = Math.max(moved, Math.abs(next - out[i]!));
      out[i] = next;
      const b = after(i);
      if (end(i).smooth && b >= 0 && set[b]) into[i] = turn(angles[i]! - set[b].from);
      else if (!end(i).smooth || b < 0 || !free[b]) into[i] = out[i]!;
    }
  }
  return free.map((yes, i) => {
    if (!yes) return undefined;
    // A hairpin would otherwise throw a loop far outside the drawing.
    const limit = (v: number) => Math.max(-2.2, Math.min(2.2, v));
    const t = limit(out[i]!),
      f = limit(into[i]!);
    const a =
      Math.SQRT2 *
      (Math.sin(t) - Math.sin(f) / 16) *
      (Math.sin(f) - Math.sin(t) / 16) *
      (Math.cos(t) - Math.cos(f));
    const c = (3 - Math.sqrt(5)) / 2;
    const reach = (top: number, u: number, v: number) =>
      (lengths[i]! / 3) * Math.max(0.2, Math.min(3, top / (1 + (1 - c) * Math.cos(u) + c * Math.cos(v))));
    const p = knots[i]!,
      q = end(i);
    const r = reach(2 + a, t, f),
      s = reach(2 - a, f, t);
    const go = angles[i]! + t,
      stop = angles[i]! - f;
    return [
      { x: p.x, y: p.y },
      { x: p.x + r * Math.cos(go), y: p.y + r * Math.sin(go) },
      { x: q.x - s * Math.cos(stop), y: q.y - s * Math.sin(stop) },
      { x: q.x, y: q.y },
    ];
  });
}
export function onCubic([a, b, c, d]: Cubic, t: number): RoutePoint {
  const u = 1 - t;
  const mix = (k: 'x' | 'y') => u * u * u * a[k] + 3 * u * u * t * b[k] + 3 * u * t * t * c[k] + t * t * t * d[k];
  return { x: mix('x'), y: mix('y') };
}

// ------------------------------------------------------------ a route on the profile canvas

/** A route is closed when it ends exactly where it began. */
export const isLoop = (points: readonly RoutePoint[]) =>
  points.length > 3 && points[0]!.x === points.at(-1)!.x && points[0]!.y === points.at(-1)!.y;

/** Curves of a route, whose last point repeats the first when it is closed. */
export function routeCurves(knots: readonly Knot[]) {
  const loop = isLoop(knots);
  return splines(loop ? knots.slice(0, -1) : knots, loop);
}
/** The bend of a curve in radians, which says how many straight steps it needs. */
function bending([a, b, c, d]: Cubic) {
  const parts = [heading(a, b), heading(b, c), heading(c, d)];
  return Math.abs(turn(parts[1]! - parts[0]!)) + Math.abs(turn(parts[2]! - parts[1]!));
}
/** Straight steps along a route, with every knot among them. */
export function traceRoute(knots: readonly Knot[], limit = 128): RoutePoint[] {
  const curves = routeCurves(knots);
  const bends = curves.map((c) => (c ? bending(c) : 0));
  const sum = bends.reduce((a, b) => a + b, 0);
  const spare = Math.max(0, limit - knots.length);
  const points: RoutePoint[] = [];
  knots.forEach((k, i) => {
    points.push({ x: k.x, y: k.y });
    const curve = curves[i];
    if (!curve || !sum) return;
    const steps = 1 + Math.min(47, Math.floor((spare * bends[i]!) / sum));
    for (let j = 1; j < steps; j++) points.push(onCubic(curve, j / steps));
  });
  return points;
}
const size = { width: 480, height: 320 };
const tidy = (v: number, max: number) => Math.max(0, Math.min(max, +v.toFixed(2)));
/** What a profile saves: the outline that everything draws, and the few points somebody edits. */
export function routeDesign(knots: readonly Knot[]): Pick<PropDesign, 'points' | 'knots'> {
  const clean = knots.map((k): Knot => ({
    x: tidy(k.x, size.width),
    y: tidy(k.y, size.height),
    ...(k.smooth && { smooth: true }),
  }));
  if (!clean.some((k) => k.smooth)) return { points: clean };
  const points = traceRoute(clean).map((p) => ({ x: tidy(p.x, size.width), y: tidy(p.y, size.height) }));
  return { points, knots: clean };
}
/** The points to edit. An outline changed somewhere else since then is edited as it is. */
export function routeKnots(design: Pick<PropDesign, 'points' | 'knots'>): Knot[] {
  const { knots, points } = design;
  if (!knots) return points;
  const drawn = routeDesign(knots).points;
  return drawn.length === points.length && drawn.every((p, i) => apart(p, points[i]!) < 0.05) ? knots : points;
}
/** Fills the canvas without stretching. */
export function fillCanvas(knots: readonly Knot[], margin = 20): Knot[] {
  const all = traceRoute(knots);
  const xs = all.map((p) => p.x),
    ys = all.map((p) => p.y);
  const left = Math.min(...xs),
    right = Math.max(...xs),
    top = Math.min(...ys),
    bottom = Math.max(...ys);
  const scale = Math.min(
    (size.width - 2 * margin) / Math.max(right - left, 1e-6),
    (size.height - 2 * margin) / Math.max(bottom - top, 1e-6),
  );
  return knots.map((k) => ({
    ...k,
    x: size.width / 2 + (k.x - (left + right) / 2) * scale,
    y: size.height / 2 + (k.y - (top + bottom) / 2) * scale,
  }));
}

// ------------------------------------------------------------ freehand

/** Points an even step apart along a line, with both ends. */
function even(points: readonly RoutePoint[], step: number): RoutePoint[] {
  const out = [points[0]!];
  let left = step;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!,
      b = points[i]!;
    const length = apart(a, b);
    let at = left;
    for (; at <= length; at += step)
      out.push({ x: a.x + ((b.x - a.x) * at) / length, y: a.y + ((b.y - a.y) * at) / length });
    left = at - length;
  }
  if (apart(out.at(-1)!, points.at(-1)!) > step / 4) out.push(points.at(-1)!);
  return out;
}
/** Averages out a shaky hand. The window shrinks toward each end, so the ends stay put. */
function calm(points: RoutePoint[], reach: number): RoutePoint[] {
  return points.map((p, i) => {
    const r = Math.min(reach, i, points.length - 1 - i);
    if (!r) return p;
    let x = 0,
      y = 0;
    for (let j = i - r; j <= i + r; j++) {
      x += points[j]!.x;
      y += points[j]!.y;
    }
    return { x: x / (2 * r + 1), y: y / (2 * r + 1) };
  });
}
function toSegment(p: RoutePoint, a: RoutePoint, b: RoutePoint) {
  const dx = b.x - a.x,
    dy = b.y - a.y;
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(p.x - a.x - dx * t, p.y - a.y - dy * t);
}

/**
 * The fewest points whose smooth line stays within tolerance of a stroke drawn
 * by hand. Sharp turns become corners. A stroke that ends near its start is closed.
 */
export function fitStroke(raw: readonly RoutePoint[], tolerance: number, most = 48): Knot[] {
  const given = raw.filter((p, i) => !i || apart(p, raw[i - 1]!) > 1e-9);
  if (given.length < 2) return given.map(({ x, y }) => ({ x, y }));
  const total = given.reduce((sum, p, i) => sum + (i ? apart(given[i - 1]!, p) : 0), 0);
  const step = Math.max(tolerance / 2, total / 600);
  const line = calm(even(given, step), 1);
  const last = line.length - 1;
  const loop = last > 12 && total > 12 * tolerance && apart(line[0]!, line[last]!) < 4 * tolerance;
  if (loop) line[last] = { ...line[0]! };

  // A corner turns a lot within a short distance.
  const w = Math.max(2, Math.round((4 * tolerance) / step));
  const sharp = line.map((p, i) =>
    i < w || i > last - w ? 0 : Math.abs(turn(heading(p, line[i + w]!) - heading(line[i - w]!, p))),
  );
  const corners = sharp.flatMap((v, i) =>
    v > 1.05 && sharp.slice(i - w, i).every((o) => o < v) && sharp.slice(i + 1, i + w + 1).every((o) => o <= v)
      ? [i]
      : [],
  );
  const around = loop ? Math.abs(turn(heading(line[0]!, line[w]!) - heading(line[last - w]!, line[0]!))) : 0;
  const cornerStart = around > 1.05;
  const cuts = [0, ...corners, last];
  const path = cuts.slice(1).flatMap((to, i) => {
    const part = calm(calm(line.slice(cuts[i]!, to + 1), 3), 3);
    return i ? part.slice(1) : part;
  });

  const isCorner = new Set(corners);
  const build = (at: number[]) =>
    at.map((i): Knot => {
      const corner = isCorner.has(i) || ((i === 0 || i === last) && loop && cornerStart);
      return { ...path[i]!, ...(!corner && { smooth: true }) };
    });
  /** The largest miss of each span, and where it is. */
  function misses(at: number[]) {
    const knots = build(at);
    if (loop) knots[knots.length - 1] = { ...knots[0]! };
    const curves = routeCurves(knots);
    return at.slice(1).map((to, i) => {
      const curve = curves[i];
      const steps = curve ? 20 : 1;
      const line = Array.from({ length: steps + 1 }, (_, j) =>
        curve ? onCubic(curve, j / steps) : knots[i + j]!,
      );
      let worst = 0,
        where = -1;
      for (let j = at[i]! + 1; j < to; j++) {
        let near = Infinity;
        for (let s = 1; s <= steps; s++) near = Math.min(near, toSegment(path[j]!, line[s - 1]!, line[s]!));
        if (near > worst) [worst, where] = [near, j];
      }
      return { worst, where };
    });
  }
  let at = [...new Set([...cuts, ...(loop && cuts.length < 4 ? [last / 3, (2 * last) / 3].map(Math.round) : [])])];
  at.sort((a, b) => a - b);
  while (at.length < most) {
    const bad = misses(at).reduce((a, b) => (b.worst > a.worst ? b : a));
    if (bad.worst <= tolerance || bad.where < 0) break;
    at = [...at, bad.where].sort((a, b) => a - b);
  }
  // A point added early may no longer be needed.
  for (let i = at.length - 2; i > 0; i--) {
    if (isCorner.has(at[i]!) || at.length <= (loop ? 4 : 2)) continue;
    const without = at.filter((_, k) => k !== i);
    if (misses(without).every((m) => m.worst <= tolerance)) at = without;
  }
  const knots = build(at);
  if (loop) knots[knots.length - 1] = { ...knots[0]! };
  return knots;
}
