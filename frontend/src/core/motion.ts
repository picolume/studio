import { drawnPieces, tracePiece } from './drawing';
import type { Light } from './installation';
import type { PlanDrawing, PlanSelection, PlanStroke, RoutePoint } from './model';

/**
 * Previews how light would travel over one prop. A sweep uses where lights are.
 * A path uses the order somebody chose. Neither changes wiring or addresses, and
 * current receivers cannot play a sweep, so nothing here reaches an export.
 */
export type MotionLight = Pick<Light, 'address' | 'run' | 'dark' | 'distance' | 'point'>;

export interface Motion {
  kind: 'sweep' | 'path';
  /** Travel direction in degrees, counterclockwise from the audience's right. 90 is up. */
  angle: number;
  /** Height of the moving band in millimeters. */
  width: number;
  /** Travel between the outermost chosen lights instead of across the whole prop. */
  fit: boolean;
  order: 'sequence' | 'together' | 'inward' | 'outward';
  /** Whether paths of different lengths finish together or move at one speed. */
  pace: 'arrive' | 'speed';
  /** Lights in a path's head and tail. */
  trail: number;
  /** Leave lights on once the motion has passed. */
  fill: boolean;
  end: 'clear' | 'hold' | 'repeat' | 'bounce';
  counts: number;
}
/** An unspecified “up” is a level sweep over the whole prop. */
export const upwardSweep: Motion = {
  kind: 'sweep',
  angle: 90,
  width: 50.8,
  fit: false,
  order: 'sequence',
  pace: 'arrive',
  trail: 3,
  fill: false,
  end: 'clear',
  counts: 4,
};
const EPS = 0.01;

// ------------------------------------------------------------ choosing lights

export const strokeAddresses = ({ from, to }: PlanStroke) =>
  Array.from({ length: Math.abs(to - from) + 1 }, (_, i) => from + (to < from ? -i : i));
export const reverseStroke = ({ from, to }: PlanStroke): PlanStroke => ({ from: to, to: from });

/** Short text such as “9–10, 39–40”. */
export function describeAddresses(addresses: Iterable<number>) {
  const sorted = [...new Set(addresses)].sort((a, b) => a - b);
  const spans: [number, number][] = [];
  for (const a of sorted) {
    const last = spans.at(-1);
    if (last && a === last[1] + 1) last[1] = a;
    else spans.push([a, a]);
  }
  return spans.map(([a, b]) => (a === b ? a : a + '–' + b)).join(', ');
}

/** Adds stretches, joining any that continue one already there in the same direction. */
export function addStrokes(strokes: PlanStroke[], added: PlanStroke[], lights: MotionLight[]): PlanStroke[] {
  const run = new Map(lights.map((l) => [l.address, l.run]));
  const way = ({ from, to }: PlanStroke) => Math.sign(to - from);
  const out = [...strokes];
  for (let next of added) {
    const have = new Set(out.flatMap(strokeAddresses));
    if (strokeAddresses(next).every((a) => have.has(a))) continue;
    for (let i = 0; i < out.length; i++) {
      const old = out[i]!;
      const turn = way(old) || way(next) || 1;
      if ((way(next) || turn) !== turn || run.get(old.from) !== run.get(next.from)) continue;
      if (next.from === old.to + turn) next = { from: old.from, to: next.to };
      else if (old.from === next.to + turn) next = { from: next.from, to: old.to };
      else continue;
      out.splice(i, 1, next);
      next = out[i]!;
      break;
    }
    if (!out.includes(next)) out.push(next);
  }
  return out;
}
/** Takes lights out, splitting a stretch that loses its middle. */
export function removeLights(strokes: PlanStroke[], addresses: Iterable<number>): PlanStroke[] {
  const gone = new Set(addresses);
  return strokes.flatMap((s) => {
    const out: PlanStroke[] = [];
    let open = false;
    for (const a of strokeAddresses(s)) {
      if (gone.has(a)) open = false;
      else if (open) out.at(-1)!.to = a;
      else {
        out.push({ from: a, to: a });
        open = true;
      }
    }
    return out;
  });
}
/** Turns each stretch so it starts at its lower end. */
export function startLow(strokes: PlanStroke[], lights: MotionLight[]): PlanStroke[] {
  const height = new Map(lights.map((l) => [l.address, l.point?.y]));
  return strokes.map((s) => ((height.get(s.from) ?? 0) > (height.get(s.to) ?? 0) + EPS ? reverseStroke(s) : s));
}

export interface Choice {
  /** Each light once, however many selections share it. */
  lights: MotionLight[];
  /** Active lights left out. */
  outside: number;
  /** Named, but kept dark in every show. */
  dark: number[];
  /** Named, but not on this strip. */
  absent: number[];
}
/** Null chooses every active light. */
export function chooseLights(lights: MotionLight[], strokes: PlanStroke[] | null): Choice {
  const active = lights.filter((l) => !l.dark);
  if (!strokes) return { lights: active, outside: 0, dark: [], absent: [] };
  const wanted = new Set(strokes.flatMap(strokeAddresses));
  const known = new Set(lights.map((l) => l.address));
  const chosen = active.filter((l) => wanted.has(l.address));
  return {
    lights: chosen,
    outside: active.length - chosen.length,
    dark: lights.filter((l) => l.dark && wanted.has(l.address)).map((l) => l.address),
    absent: [...wanted].filter((a) => !known.has(a)),
  };
}
/** One stroke per lit run, in signal order. */
export function runStrokes(lights: MotionLight[]): PlanStroke[] {
  const out: (PlanStroke & { run: string })[] = [];
  for (const { address, run, dark } of lights) {
    if (dark) continue;
    const last = out.at(-1);
    if (last && last.run === run && last.to === address - 1) last.to = address;
    else out.push({ from: address, to: address, run });
  }
  return out.map(({ from, to }) => ({ from, to }));
}

// ------------------------------------------------------------ paths

interface Path {
  lights: MotionLight[];
  /** Distance of each light from the start, or its position in the order. */
  at: number[];
  measured: boolean;
}
function layPath(lights: MotionLight[]): Path {
  const joined = lights.map((l, i) => {
    const before = lights[i - 1];
    return !!before && before.run === l.run && Math.abs(before.address - l.address) === 1;
  });
  const measured = lights.length > 0 && lights.every((l) => l.distance !== null);
  const gaps = lights.map((l, i) =>
    measured && joined[i] ? Math.abs(l.distance! - lights[i - 1]!.distance!) : null,
  );
  const known = gaps.filter((g) => g !== null).sort((a, b) => a - b);
  // Between separate pieces the head jumps. It takes as long as one ordinary step.
  const step = known[known.length >> 1] || 1;
  let at = 0;
  return { lights, measured, at: lights.map((_, i) => (i ? (at += gaps[i] ?? step) : 0)) };
}
/** The routes a path motion follows. Dark and absent lights are passed over. */
export function layPaths(lights: MotionLight[], strokes: PlanStroke[] | null, order: Motion['order']): Path[] {
  const active = new Map(lights.filter((l) => !l.dark).map((l) => [l.address, l]));
  const routes = (strokes ?? runStrokes(lights))
    .map((s) => strokeAddresses(s).flatMap((a) => active.get(a) ?? []))
    .filter((r) => r.length);
  if (!routes.length) return [];
  if (order === 'together') return routes.map(layPath);
  const all = [...new Set(routes.flat())];
  if (order === 'sequence') return [layPath(all)];
  const half = Math.ceil(all.length / 2);
  const ends = [all.slice(0, half), all.slice(-half).reverse()];
  return ends.map((r) => layPath(order === 'inward' ? r : r.reverse()));
}
/** Index of the light nearest the head. Halfway between two counts as the later one. */
function headIndex({ at }: Path, progress: number) {
  const want = progress * (at.at(-1) ?? 0);
  let best = 0;
  at.forEach((d, i) => {
    if (Math.abs(d - want) <= Math.abs(at[best]! - want) + 1e-9) best = i;
  });
  return best;
}
/** The first, middle and last lights of each stroke, to check on the real prop. */
export function checkpoints(lights: MotionLight[], strokes: PlanStroke[]) {
  const paths = layPaths(lights, strokes, 'together');
  return [0, 0.5, 1].map((p) => paths.map((path) => path.lights[headIndex(path, p)]!.address));
}

// ------------------------------------------------------------ one moment

/** How far along the motion is, or null after it clears. */
export function motionProgress({ counts, end }: Motion, count: number): number | null {
  const p = Math.max(0, count) / counts;
  if (end === 'repeat') return p % 1;
  if (end === 'bounce') return p % 2 <= 1 ? p % 2 : 2 - (p % 2);
  if (p <= 1 + 1e-9) return Math.min(1, p);
  return end === 'hold' ? 1 : null;
}
/** Long enough to see how the motion ends. */
export const previewCounts = ({ counts, end }: Motion) =>
  end === 'repeat' || end === 'bounce' ? counts * 2 : counts + 1;

const along = (p: RoutePoint, angle: number) => {
  const a = (angle * Math.PI) / 180;
  return p.x * Math.cos(a) + p.y * Math.sin(a);
};
function extent(values: number[]) {
  let from = Infinity,
    to = -Infinity;
  for (const v of values) {
    from = Math.min(from, v);
    to = Math.max(to, v);
  }
  return from <= to ? { from, to } : null;
}
/** Where a sweep's guide starts and stops, measured along the travel direction. */
export function sweepTravel(drawing: PlanDrawing, chosen: MotionLight[], { angle, fit }: Motion) {
  const placed = chosen.flatMap((l) => l.point ?? []);
  const outline = drawnPieces(drawing).flatMap((p) => tracePiece(p));
  return extent((fit ? placed : [...outline, ...placed]).map((p) => along(p, angle)));
}

export interface Frame {
  progress: number | null;
  /** Brightness by address. Lights not listed are unlit by this motion. */
  lit: Map<number, number>;
  /** Position of a sweep's guide along its direction. */
  guide: number | null;
  heads: number[];
}
export function motionFrame(
  drawing: PlanDrawing,
  lights: MotionLight[],
  strokes: PlanStroke[] | null,
  motion: Motion,
  count: number,
): Frame {
  const progress = motionProgress(motion, count);
  const lit = new Map<number, number>();
  const out: Frame = { progress, lit, guide: null, heads: [] };
  if (progress === null) return out;
  if (motion.kind === 'sweep') {
    const chosen = chooseLights(lights, strokes).lights;
    const travel = sweepTravel(drawing, chosen, motion);
    if (!travel) return out;
    const guide = (out.guide = travel.from + (travel.to - travel.from) * progress);
    for (const l of chosen) {
      if (!l.point) continue;
      const ahead = along(l.point, motion.angle) - guide;
      if (ahead <= motion.width / 2 + EPS && (motion.fill || -ahead <= motion.width / 2 + EPS))
        lit.set(l.address, 1);
    }
    return out;
  }
  const paths = layPaths(lights, strokes, motion.order);
  const longest = Math.max(0, ...paths.map((p) => p.at.at(-1)!));
  for (const path of paths) {
    const length = path.at.at(-1)!;
    const own = motion.pace === 'speed' && length ? Math.min(1, (progress * longest) / length) : progress;
    const head = headIndex(path, own);
    out.heads.push(path.lights[head]!.address);
    for (let i = motion.fill ? 0 : Math.max(0, head - motion.trail + 1); i <= head; i++) {
      const { address } = path.lights[i]!;
      lit.set(address, Math.max(lit.get(address) ?? 0, motion.fill ? 1 : 1 - (head - i) / motion.trail));
    }
  }
  return out;
}

/** What the preview cannot show, or shows in a way that may surprise someone. */
export function motionNotes(
  drawing: PlanDrawing,
  lights: MotionLight[],
  strokes: PlanStroke[] | null,
  motion: Motion,
  show: (mm: number) => string,
): string[] {
  const { lights: chosen, dark, absent } = chooseLights(lights, strokes);
  const notes: string[] = [];
  const name = (list: number[]) => (list.length === 1 ? 'Light ' : 'Lights ') + describeAddresses(list);
  if (absent.length) notes.push(name(absent) + (absent.length === 1 ? ' is' : ' are') + ' not on this strip.');
  if (dark.length) notes.push(name(dark) + (dark.length === 1 ? ' stays' : ' stay') + ' dark in every show.');
  if (motion.kind === 'path') {
    const paths = layPaths(lights, strokes, motion.order);
    if (motion.order === 'together' && motion.pace === 'speed' && paths.some((p) => !p.measured))
      notes.push('Some distances are unknown, so speed is counted in lights.');
    return notes;
  }
  const unplaced = chosen.filter((l) => !l.point).map((l) => l.address);
  if (unplaced.length)
    notes.push(
      name(unplaced) +
        (unplaced.length === 1
          ? ' has no drawn position, so the sweep leaves it out.'
          : ' have no drawn position, so the sweep leaves them out.'),
    );
  const travel = sweepTravel(drawing, chosen, motion);
  const heights = chosen.flatMap((l) => (l.point ? along(l.point, motion.angle) : [])).sort((a, b) => a - b);
  if (!travel || !heights.length) return notes;
  if (heights.at(-1)! - heights[0]! < 1 && heights.length > 1)
    notes.push(
      'These lights are level with the band, so they all light together. Try another direction to see travel.',
    );
  let gap = 0;
  heights.forEach((h, i) => (gap = Math.max(gap, i ? h - heights[i - 1]! : 0)));
  if (!motion.fill && gap > motion.width + EPS)
    notes.push(
      'The band is narrower than a ' + show(gap) + ' gap between lights, so the prop goes dark at times.',
    );
  return notes;
}

// ------------------------------------------------------------ keeping selections honest

/** Clears a selection's build check when any light in it moved, went dark or disappeared. */
export function recheckSelections(
  selections: PlanSelection[],
  before: MotionLight[],
  after: MotionLight[],
): PlanSelection[] {
  if (!selections.some((s) => s.checked)) return selections;
  const old = new Map(before.map((l) => [l.address, l])),
    now = new Map(after.map((l) => [l.address, l]));
  const same = (address: number) => {
    const a = old.get(address),
      b = now.get(address);
    if (!a || !b) return a === b;
    if (a.dark !== b.dark || !a.point !== !b.point) return false;
    return !a.point || Math.hypot(a.point.x - b.point!.x, a.point.y - b.point!.y) < 1;
  };
  return selections.map((s) =>
    s.checked && !s.path.flatMap(strokeAddresses).every(same) ? { ...s, checked: false } : s,
  );
}

/** Even dots along a drawing whose strip is unknown, so a rough shape can still show a motion. */
export function practiceDots(drawing: PlanDrawing): MotionLight[] {
  const pieces = drawnPieces(drawing).map((p) => tracePiece(p));
  const lengths = pieces.map((points) =>
    points.reduce((n, p, i) => (i ? n + Math.hypot(p.x - points[i - 1]!.x, p.y - points[i - 1]!.y) : 0), 0),
  );
  const step = lengths.reduce((a, b) => a + b, 0) / 60;
  const out: MotionLight[] = [];
  pieces.forEach((points, k) => {
    const n = Math.max(2, Math.round(lengths[k]! / step));
    let i = 1,
      passed = 0;
    for (let j = 0; j < n; j++) {
      const want = ((j + 0.5) / n) * lengths[k]!;
      let from = points[i - 1]!,
        to = points[i]!,
        span = Math.hypot(to.x - from.x, to.y - from.y);
      while (passed + span < want && i < points.length - 1) {
        passed += span;
        from = points[i]!;
        to = points[++i]!;
        span = Math.hypot(to.x - from.x, to.y - from.y);
      }
      const t = span ? (want - passed) / span : 0;
      out.push({
        address: out.length + 1,
        run: 'piece' + k,
        dark: false,
        distance: want,
        point: { x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t },
      });
    }
  });
  return out;
}
