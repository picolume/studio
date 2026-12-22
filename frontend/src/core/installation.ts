import {
  drawnPieces,
  formatLength,
  MIN_LENGTH,
  ovalPoint,
  pieceLength,
  pointOnSection,
  routeLength,
  sectionLength,
  straightLength,
} from './drawing';
import type { PlanDrawing, PlanInstallation, PlanLeg, PlanPiece, PlanPin, PlanRun, RoutePoint } from './model';

/**
 * Works out where each light sits. A drawing says where the prop is. An
 * installation says which strip follows it, in signal order. Addresses are
 * one-based, as a builder counts them.
 */

export const MAX_LIGHTS = 4096;
const EPS = 0.01;

// ------------------------------------------------------------ sections

export interface SectionPath {
  id: string;
  name: string;
  length: number;
  /** A point this far along the section, measured in drawing direction. */
  at: (distance: number) => RoutePoint;
}
/** Every section by its lasting ID. An oval is one section. */
export function sectionPaths(drawing: PlanDrawing): Map<string, SectionPath> {
  const out = new Map<string, SectionPath>();
  for (const piece of drawing.pieces) {
    if (piece.kind === 'line') {
      piece.sections.forEach((s, i) => {
        const length = sectionLength(piece, i);
        out.set(s.id, { id: s.id, name: s.name, length, at: (d) => pointOnSection(piece, i, d / length) });
      });
      continue;
    }
    // Equal angles are not equal distances, so measure along a fine outline.
    const n = 720;
    const outline = Array.from({ length: n + 1 }, (_, i) => ovalPoint(piece, i / n));
    const lengths = routeLength(outline);
    const length = pieceLength(piece);
    out.set(piece.id, {
      id: piece.id,
      name: piece.name,
      length,
      at: (d) => {
        const want = (Math.max(0, Math.min(length, d)) / length) * lengths[n]!;
        let lo = 0,
          hi = n;
        while (hi - lo > 1) {
          const mid = (lo + hi) >> 1;
          if (lengths[mid]! <= want) lo = mid;
          else hi = mid;
        }
        return ovalPoint(piece, (lo + (want - lengths[lo]!) / (lengths[hi]! - lengths[lo]!)) / n);
      },
    });
  }
  return out;
}
export const pieceSections = (piece: PlanPiece) =>
  piece.kind === 'oval' ? [piece.id] : piece.sections.map((s) => s.id);

// ------------------------------------------------------------ the light map

export interface Light {
  address: number;
  run: string;
  dark: boolean;
  back: boolean;
  pinned: boolean;
  /** Along the run from where it starts. Null without a drawn path or beyond its end. */
  distance: number | null;
  section: string | null;
  /** Sits where two sections meet, so either one could own it. */
  corner: boolean;
  point: RoutePoint | null;
}
export interface SectionLights {
  id: string;
  name: string;
  length: number;
  /** First and last centers from the start of the run. */
  from: number | null;
  to: number | null;
  first: number | null;
  last: number | null;
  count: number;
}
export interface RunMap {
  run: PlanRun;
  /** Null when an earlier count is unknown. */
  first: number | null;
  last: number | null;
  /** Null when neither a count nor a spacing is known. A wire has none. */
  count: number | null;
  /** The count is a prediction from spacing. Nobody has counted it. */
  estimated: boolean;
  length: number;
  /** Lights that would fit at the recorded spacing. */
  fits: number | null;
  /** Path left after the last light. */
  tail: number | null;
  /** Center to center where no spacing was recorded. */
  implied: number | null;
  sections: SectionLights[];
}
export interface MapIssue {
  /** A conflict must be settled before the map can drive hardware. */
  kind: 'conflict' | 'note';
  message: string;
  run?: string;
  address?: number;
}
export interface LightMap {
  runs: RunMap[];
  lights: Light[];
  /** Highest address in use. Null while any count before it is unknown. */
  total: number | null;
  /** Some counts are predictions. */
  estimated: boolean;
  active: number;
  dark: number;
  issues: MapIssue[];
}

const range = (a: number, b: number) => (a === b ? 'Light ' + a : 'Lights ' + a + '–' + b);
const many = (n: number, what: string) => n + ' ' + what + (n === 1 ? '' : 's');

interface Placed {
  leg: PlanLeg;
  path: SectionPath;
  start: number;
}
function layOut(run: PlanRun, paths: Map<string, SectionPath>) {
  const legs: Placed[] = [];
  let length = 0;
  for (const leg of run.path) {
    const path = paths.get(leg.section);
    if (!path) continue;
    legs.push({ leg, path, start: length });
    length += path.length;
  }
  return { legs, length };
}
const onLeg = ({ leg, path }: Placed, d: number) => path.at(leg.reverse ? path.length - d : d);
const apart = (a: RoutePoint, b: RoutePoint) => Math.hypot(a.x - b.x, a.y - b.y);

/** Distance along the run for a recorded light. */
function pinDistance(pin: PlanPin, legs: Placed[]) {
  const placed = legs.find((l) => l.path.id === pin.section);
  if (!placed) return null;
  const along = pin.from === 'start' ? pin.at : placed.path.length - pin.at;
  return placed.start + (placed.leg.reverse ? placed.path.length - along : along);
}

export function mapInstallation(
  drawing: PlanDrawing,
  installation: PlanInstallation,
  ledCount: number | null,
): LightMap {
  const paths = sectionPaths(drawing);
  const show = (mm: number) => formatLength(mm, drawing.unit);
  const issues: MapIssue[] = [];
  const runs: RunMap[] = [];
  const lights: Light[] = [];
  const claimed = new Set<PlanPin>();
  let next: number | null = 1;
  let previous = '';

  for (const run of installation.runs) {
    const conflict = (message: string, address?: number) =>
      issues.push({ kind: 'conflict', message, run: run.id, address });
    const note = (message: string, address?: number) =>
      issues.push({ kind: 'note', message, run: run.id, address });
    const { legs, length } = layOut(run, paths);
    const ends = legs.length ? [onLeg(legs[0]!, 0), onLeg(legs.at(-1)!, legs.at(-1)!.path.length)] : [];
    legs.slice(1).forEach((leg, i) => {
      const before = legs[i]!;
      if (apart(onLeg(before, before.path.length), onLeg(leg, 0)) > 1)
        conflict(
          `${before.path.name} does not meet ${leg.path.name} in ${run.name}. Reverse one, or use separate runs with a wire between them.`,
        );
    });
    const blank = { run, first: null, last: null, count: null, estimated: false, length };
    const bare = { fits: null, tail: null, implied: null, sections: [] };
    if (run.use === 'wire') {
      runs.push({ ...blank, count: 0, ...bare });
      continue;
    }

    const first: number | null = run.first ?? next;
    if (run.first !== null && next !== null && run.first !== next) {
      if (run.first < next)
        conflict(
          `${previous} reaches ${next - 1}, but ${run.name} starts at ${run.first}. Check which boundary was counted.`,
          run.first,
        );
      else
        conflict(
          `${range(next, run.first - 1)} ${run.first - next === 1 ? 'is' : 'are'} not in any run. Add a dark run if ${run.first - next === 1 ? 'it exists' : 'they exist'}.`,
          next,
        );
    }

    const here =
      first === null
        ? []
        : installation.pins.filter((pin) => {
            if (claimed.has(pin) || pin.address < first) return false;
            return run.leds === null
              ? legs.some((l) => l.path.id === pin.section)
              : pin.address < first + run.leds;
          });
    const anchors: [number, number][] = [];
    for (const pin of here) {
      claimed.add(pin);
      const path = paths.get(pin.section);
      const d = pinDistance(pin, legs);
      if (!path)
        conflict(`Light ${pin.address} was recorded on a section that is gone. Record it again.`, pin.address);
      else if (d === null)
        conflict(`Light ${pin.address} was recorded on ${path.name}, which is not in ${run.name}.`, pin.address);
      else if (pin.at > path.length + EPS)
        conflict(
          `Light ${pin.address} was recorded ${show(pin.at)} along ${path.name}, which is only ${show(path.length)} long.`,
          pin.address,
        );
      else anchors.push([pin.address - first!, d]);
    }
    const pinned = new Set(anchors.map(([i]) => i));
    anchors.sort((a, b) => a[0] - b[0]);
    anchors.forEach(([i, d], j) => {
      const [i0, d0] = anchors[j - 1] ?? [];
      if (d0 !== undefined && d <= d0 + EPS)
        conflict(
          `Light ${first! + i} was recorded before light ${first! + i0!} along ${run.name}. Check the numbers and the direction.`,
          first! + i,
        );
    });

    const { spacing } = run;
    if (length && !pinned.has(0)) anchors.unshift([0, run.start]);
    const [lastIndex, lastDistance] = anchors.at(-1) ?? [0, 0];
    const room = (from: number) => Math.floor((length - run.end - from) / spacing! + 1e-6);
    const fits = length && spacing ? Math.max(0, lastIndex + 1 + room(lastDistance)) : null;
    const count = run.leds ?? fits;
    const estimated = run.leds === null && count !== null;
    if (count === null) {
      runs.push({ ...blank, first, ...bare });
      previous = run.name;
      next = null;
      continue;
    }

    // One complete loop has a space between its last and first lights.
    const loop = ends.length === 2 && apart(ends[0]!, ends[1]!) < MIN_LENGTH && !run.end;
    if (length && !spacing && count > 1) {
      if (loop) anchors.push([count, anchors[0]![1] + length]);
      else if (!pinned.has(count - 1)) anchors.push([count - 1, length - run.end]);
    }
    // A tenth of a space is within tape measure error. More is worth another look.
    const fitsBetween = (gap: number, spaces: number) =>
      Math.abs(gap - spaces * spacing!) <= Math.max(1, spacing! / 10) + EPS;
    let implied: number | null = null;
    anchors.slice(1).forEach(([i, d], j) => {
      const [i0, d0] = anchors[j]!;
      const gap = (d - d0) / (i - i0);
      if (!spacing) implied = anchors.length === 2 ? gap : null;
      else if (d > d0 && !fitsBetween(d - d0, i - i0))
        conflict(
          `Lights ${first! + i0} and ${first! + i} are ${show(d - d0)} apart. At ${show(spacing)} spacing they would be ${show((i - i0) * spacing)} apart. Check the route, or measure light ${first! + i} again.`,
          first! + i,
        );
    });
    function distance(i: number) {
      if (!length) return null;
      const after = anchors.findIndex(([k]) => k >= i);
      if (after === -1) {
        const [k, d] = anchors.at(-1)!;
        return d + (i - k) * (spacing ?? 0);
      }
      const [k, d] = anchors[after]!;
      if (k === i || !after) return d;
      const [k0, d0] = anchors[after - 1]!;
      // A real strip does not stretch. Leave the disagreement at the recorded light.
      if (spacing && !fitsBetween(d - d0, k - k0)) return Math.min(d, d0 + (i - k0) * spacing);
      return d0 + ((d - d0) * (i - k0)) / (k - k0);
    }

    const sections: SectionLights[] = legs.map(({ path }) => ({
      id: path.id,
      name: path.name,
      length: path.length,
      from: null,
      to: null,
      first: null,
      last: null,
      count: 0,
    }));
    let end: number | null = null;
    let missing = 0;
    const shared: number[] = [];
    for (let i = 0; i < count; i++) {
      let d = distance(i);
      if (d !== null && loop && !spacing) d %= length;
      const address = first === null ? null : first + i;
      if (d !== null) end = Math.max(end ?? d, d);
      const inside = d !== null && d >= -EPS && d <= length + EPS;
      if (!inside && length) missing++;
      const j = inside ? legs.findIndex((l) => d! <= l.start + l.path.length + EPS) : -1;
      const leg = legs[j];
      const corner = !!leg && j < legs.length - 1 && Math.abs(leg.start + leg.path.length - d!) <= EPS;
      const s = sections[j];
      if (s) {
        s.count++;
        s.from ??= d;
        s.to = d;
        s.first ??= address;
        s.last = address;
      }
      if (address === null) continue;
      if (corner) shared.push(address);
      lights.push({
        address,
        run: run.id,
        dark: run.use === 'dark',
        back: run.back,
        pinned: pinned.has(i),
        distance: inside ? d : null,
        section: leg?.path.id ?? null,
        corner,
        point: leg ? onLeg(leg, Math.max(0, Math.min(leg.path.length, d! - leg.start))) : null,
      });
    }
    const tail = end === null || (loop && !spacing) ? null : length - end;
    if (missing) {
      const last = first === null ? null : first + count - 1;
      conflict(
        `${many(missing, 'light')} in ${run.name} ${missing === 1 ? 'does' : 'do'} not fit on the drawn path. The last light would be ${show(end!)} along a ${show(length)} path.`,
        last ?? undefined,
      );
    } else if (tail !== null && tail < run.end - EPS)
      conflict(`${run.name} leaves ${show(tail)} after its last light. ${show(run.end)} should stay clear.`);
    if (!length)
      note(`${run.name} has no drawn path, so ${count === 1 ? 'its light has' : 'its lights have'} no position.`);
    if (run.leds !== null && fits !== null && fits > run.leds)
      note(`${fits} lights would fit in ${run.name}. It has ${run.leds}, which leaves ${show(tail!)} at the end.`);
    for (const a of shared) note(`Light ${a} sits on a corner. Decide which part it belongs to.`, a);

    const last = first === null || !count ? null : first + count - 1;
    runs.push({
      run,
      first: count ? first : null,
      last,
      count,
      estimated,
      length,
      fits,
      tail,
      implied,
      sections,
    });
    if (count) previous = run.name;
    next = first === null ? null : first + count;
  }

  for (const pin of installation.pins)
    if (!claimed.has(pin)) {
      const path = paths.get(pin.section);
      issues.push({
        kind: 'conflict',
        address: pin.address,
        message: `Light ${pin.address} was recorded on ${path?.name ?? 'a section that is gone'}, but no run there has a light ${pin.address}.`,
      });
    }
  const counts = runs.every((r) => r.count !== null && (r.run.use === 'wire' || !r.count || r.last !== null));
  const total = counts && runs.length ? Math.max(0, ...runs.map((r) => r.last ?? 0)) : null;
  const estimated = runs.some((r) => r.estimated);
  if (total !== null && total > MAX_LIGHTS)
    issues.push({ kind: 'conflict', message: `The runs reach light ${total}. One strip can have ${MAX_LIGHTS}.` });
  if (total !== null && !estimated && ledCount !== null && total !== ledCount)
    issues.push({ kind: 'conflict', message: `The runs end at ${total}, but the LED count is ${ledCount}.` });
  const used = new Set(installation.runs.flatMap((r) => r.path.map((l) => l.section)));
  const guides = installation.runs.length ? [...paths.values()].filter((p) => !used.has(p.id)) : [];
  if (guides.length)
    issues.push({
      kind: 'note',
      message: `No lights on ${guides.map((g) => g.name).join(', ')}. Add ${guides.length === 1 ? 'it' : 'them'} to a run if that is wrong.`,
    });
  const active = new Set(lights.filter((l) => !l.dark).map((l) => l.address));
  const dark = new Set(lights.filter((l) => l.dark).map((l) => l.address));
  return { runs, lights, total, estimated, active: active.size, dark: dark.size, issues };
}

/** What still stops the map from describing real hardware. */
export function unresolvedMap(map: LightMap): string[] {
  const missing: string[] = [];
  if (map.runs.some((r) => r.count === null || r.estimated)) missing.push('counted lights in every run');
  if (!map.runs.some((r) => r.length && r.run.use !== 'wire')) missing.push('path for the runs');
  if (map.issues.some((i) => i.kind === 'conflict')) missing.push('answers to the light map conflicts');
  return missing;
}

export interface Move {
  first: number;
  last: number;
  from: string | null;
  to: string | null;
}
/**
 * Lights that ended up on a different section after an edit. Splitting a
 * section renames where a light sits without moving it, so that is not a move.
 */
export function movedLights(before: LightMap, after: LightMap): Move[] {
  const old = new Map(before.lights.map((l) => [l.address, l]));
  const moves: Move[] = [];
  for (const l of after.lights) {
    const was = old.get(l.address);
    if (!was || was.section === l.section) continue;
    if (was.point && l.point && apart(was.point, l.point) < 1) continue;
    const last = moves.at(-1);
    if (last && last.last === l.address - 1 && last.from === was.section && last.to === l.section)
      last.last = l.address;
    else moves.push({ first: l.address, last: l.address, from: was.section, to: l.section });
  }
  return moves;
}
export function describeMove(move: Move, before: PlanDrawing, after: PlanDrawing) {
  const name = (id: string | null, drawing: PlanDrawing) => (id && sectionPaths(drawing).get(id)?.name) || null;
  const to = name(move.to, after);
  const from = name(move.from, before);
  const lights = range(move.first, move.last);
  if (!to) return `${lights} no longer ${move.first === move.last ? 'has' : 'have'} a place on the drawing.`;
  return `${lights} moved ${from ? 'from ' + from + ' ' : ''}to ${to}.`;
}

// ------------------------------------------------------------ editing

export const emptyInstallation = (): PlanInstallation => ({ runs: [], pins: [] });
const newRun = (id: string, name: string, path: PlanLeg[]): PlanRun => ({
  id,
  name,
  use: 'show',
  back: false,
  first: null,
  leds: null,
  spacing: null,
  start: 0,
  end: 0,
  path,
});
/** The first run follows the first piece in drawing order. Later ones start empty. */
export function addRun(installation: PlanInstallation, drawing: PlanDrawing, id: string): PlanInstallation {
  const piece = installation.runs.length ? undefined : drawnPieces(drawing)[0];
  const names = new Set(installation.runs.map((r) => r.name.toLowerCase()));
  let n = installation.runs.length + 1;
  while (names.has('run ' + n)) n++;
  const path = (piece ? pieceSections(piece) : []).map((section) => ({ section, reverse: false }));
  return { ...installation, runs: [...installation.runs, newRun(id, 'Run ' + n, path)] };
}
export const editRun = (
  installation: PlanInstallation,
  id: string,
  patch: Partial<PlanRun>,
): PlanInstallation => ({
  ...installation,
  runs: installation.runs.map((r) => (r.id === id ? { ...r, ...patch } : r)),
});
export function moveRun(installation: PlanInstallation, id: string, by: -1 | 1): PlanInstallation {
  const runs = installation.runs.slice();
  const i = runs.findIndex((r) => r.id === id);
  const j = i + by;
  if (i < 0 || j < 0 || j >= runs.length) return installation;
  [runs[i], runs[j]] = [runs[j]!, runs[i]!];
  return { ...installation, runs };
}
/**
 * Adds connected sections, turned to continue from where the run ends. An empty
 * run continues from the run before it, so a return trip starts at the far end.
 */
export function addLegs(
  installation: PlanInstallation,
  id: string,
  drawing: PlanDrawing,
  sections: string[],
): PlanInstallation {
  const paths = sectionPaths(drawing);
  const i = installation.runs.findIndex((r) => r.id === id);
  const run = installation.runs[i];
  const added = sections.filter((s) => paths.has(s) && !run?.path.some((l) => l.section === s));
  if (!run || !added.length) return installation;
  const last = installation.runs
    .slice(0, i + 1)
    .map((r) => layOut(r, paths).legs.at(-1))
    .filter((leg) => leg)
    .at(-1);
  const end = last && onLeg(last, last.path.length);
  const first = paths.get(added[0]!)!,
    final = paths.get(added.at(-1)!)!;
  const back = !!end && apart(end, final.at(final.length)) < apart(end, first.at(0)) - EPS;
  const legs = added.map((section) => ({ section, reverse: false }));
  return editRun(installation, id, { path: [...run.path, ...(back ? reverseLegs(legs) : legs)] });
}
/** Feeds the strip from the other end. The drawing and recorded lights stay put. */
export const reverseLegs = (path: PlanLeg[]): PlanLeg[] =>
  path.map((l) => ({ ...l, reverse: !l.reverse })).reverse();
/** Splits the spare length evenly between both ends. */
export function centerRun(map: RunMap): Partial<PlanRun> | null {
  const { spacing } = map.run;
  if (!spacing || !map.count || !map.length) return null;
  const spare = map.length - (map.count - 1) * spacing;
  return spare < 0 ? null : { start: spare / 2, end: Math.min(map.run.end, spare / 2) };
}
export function setPin(installation: PlanInstallation, pin: PlanPin): PlanInstallation {
  const pins = [...installation.pins.filter((p) => p.address !== pin.address), pin];
  return { ...installation, pins: pins.sort((a, b) => a.address - b.address) };
}
export const removePin = (installation: PlanInstallation, address: number): PlanInstallation => ({
  ...installation,
  pins: installation.pins.filter((p) => p.address !== address),
});

// ------------------------------------------------------------ following the drawing

const flip = (from: PlanPin['from']): PlanPin['from'] => (from === 'start' ? 'end' : 'start');
/**
 * Keeps an installation on the same physical path after the drawing's sections
 * change. Recorded lights whose section is gone are kept, so the review can ask
 * about them.
 */
export function followDrawing(
  installation: PlanInstallation,
  before: PlanDrawing,
  after: PlanDrawing,
  edit?: 'reverse' | 'split' | 'join',
): PlanInstallation {
  if (!installation.runs.length && !installation.pins.length) return installation;
  const old = sectionPaths(before),
    now = sectionPaths(after);
  const added = [...now.keys()].filter((id) => !old.has(id)),
    gone = [...old.keys()].filter((id) => !now.has(id));
  let { runs, pins } = installation;
  const legs = (change: (path: PlanLeg[]) => PlanLeg[]) => {
    runs = runs.map((r) => {
      const path = change(r.path);
      return path.length === r.path.length && path.every((l, i) => l === r.path[i]) ? r : { ...r, path };
    });
  };
  if (edit === 'reverse') {
    const turned = new Set(
      after.pieces.filter((p) => !before.pieces.includes(p)).flatMap((p) => pieceSections(p)),
    );
    legs((path) => path.map((l) => (turned.has(l.section) ? { ...l, reverse: !l.reverse } : l)));
    pins = pins.map((p) => (turned.has(p.section) ? { ...p, from: flip(p.from) } : p));
  }
  if (edit === 'split' && added.length === 1) {
    const second = added[0]!;
    const ids = [...now.keys()];
    const first = ids[ids.indexOf(second) - 1]!;
    const a = now.get(first)!.length,
      b = now.get(second)!.length;
    legs((path) =>
      path.flatMap((l) => {
        if (l.section !== first) return [l];
        const other = { ...l, section: second };
        return l.reverse ? [other, l] : [l, other];
      }),
    );
    pins = pins.map((p) => {
      if (p.section !== first) return p;
      if (p.from === 'start') return p.at <= a + EPS ? p : { ...p, section: second, at: p.at - a };
      return p.at <= b + EPS ? { ...p, section: second } : { ...p, at: p.at - b };
    });
  }
  // Removing a corner replaces two sections with one straight line.
  if (edit === 'join' && added.length === 1 && gone.length === 2)
    legs((path) =>
      gone.every((id) => path.some((l) => l.section === id))
        ? path.flatMap((l) =>
            l.section === gone[0] ? [{ ...l, section: added[0]! }] : l.section === gone[1] ? [] : [l],
          )
        : path,
    );
  legs((path) => (path.every((l) => now.has(l.section)) ? path : path.filter((l) => now.has(l.section))));
  return { runs, pins };
}

/** Straight steps through every run in signal order. */
export function traceRuns(drawing: PlanDrawing, installation: PlanInstallation): RoutePoint[] {
  const paths = sectionPaths(drawing);
  const curved = new Set(
    drawing.pieces.flatMap((p) =>
      p.kind === 'oval' ? [p.id] : p.sections.filter((s, i) => s.curve && straightLength(p, i)).map((s) => s.id),
    ),
  );
  const points: RoutePoint[] = [];
  for (const run of installation.runs)
    for (const leg of layOut(run, paths).legs) {
      const steps = curved.has(leg.path.id) ? 24 : 1;
      for (let i = 0; i <= steps; i++) {
        const p = onLeg(leg, (leg.path.length * i) / steps);
        if (!points.length || apart(points.at(-1)!, p) > EPS) points.push(p);
      }
    }
  return points;
}
