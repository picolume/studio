import type { Beat, DrillSet, FieldPoint, Id, Show } from './model';
import type { TempoMap } from './tempo';

export interface DrillState {
  /** Index into the sorted drill sets; -1 when the show has no drill. */
  setIndex: number;
  moving: boolean;
  /** 0-1 progress of the current move. */
  progress: number;
  /** 1-based count within the move, when moving. */
  count: number;
  moveCounts: number;
  /** Counts until the next move begins, when holding. */
  holdCountsLeft: number;
}

const sortedCache = new WeakMap<readonly DrillSet[], DrillSet[]>();
export function sortedSets(drill: readonly DrillSet[]): DrillSet[] {
  let s = sortedCache.get(drill);
  if (!s) {
    s = [...drill].sort((a, b) => a.beat - b.beat);
    if (Object.isFrozen(drill)) sortedCache.set(drill, s);
  }
  return s;
}

export function moveDuration(from: DrillSet, to: DrillSet) {
  return Math.max(0, Math.min(to.moveCounts, to.beat - from.beat));
}

export function transitionTiming(from: DrillSet, to: DrillSet, tempo: TempoMap) {
  const counts = moveDuration(from, to);
  const start = to.beat - counts;
  const arrivalMs = tempo.beatToMs(to.beat);
  return {
    counts,
    start,
    hold: Math.max(0, start - from.beat),
    seconds: (arrivalMs - tempo.beatToMs(start)) / 1000,
    maxSeconds: (arrivalMs - tempo.beatToMs(from.beat)) / 1000,
  };
}

export function countsForSeconds(
  from: Pick<DrillSet, 'beat'>,
  to: Pick<DrillSet, 'beat'>,
  tempo: TempoMap,
  seconds: number,
) {
  if (seconds <= 0) return 0;
  if (seconds >= (tempo.beatToMs(to.beat) - tempo.beatToMs(from.beat)) / 1000) return to.beat - from.beat;
  const start = tempo.msToBeat(tempo.beatToMs(to.beat) - seconds * 1000);
  return Math.max(0, Math.min(to.beat - from.beat, to.beat - start));
}

export function drillStateAt(drill: readonly DrillSet[], b: Beat): DrillState {
  const sets = sortedSets(drill);
  if (sets.length === 0)
    return { setIndex: -1, moving: false, progress: 0, count: 0, moveCounts: 0, holdCountsLeft: 0 };
  let k = 0;
  for (let i = 0; i < sets.length; i++) if (b >= sets[i]!.beat) k = i;
  const cur = sets[k]!;
  const next = sets[k + 1];
  if (!next || b < cur.beat)
    return { setIndex: k, moving: false, progress: 0, count: 0, moveCounts: 0, holdCountsLeft: 0 };
  const moveCounts = moveDuration(cur, next);
  const moveStart = next.beat - moveCounts;
  if (b < moveStart || moveCounts === 0)
    return { setIndex: k, moving: false, progress: 0, count: 0, moveCounts, holdCountsLeft: moveStart - b };
  return {
    setIndex: k,
    moving: true,
    progress: (b - moveStart) / moveCounts,
    count: Math.floor(b - moveStart) + 1,
    moveCounts,
    holdCountsLeft: 0,
  };
}

/** Default spot for performers that have no drill: one line across the field. */
export function defaultPosition(index: number, total: number): FieldPoint {
  const t = total > 1 ? index / (total - 1) : 0.5;
  return { x: 15 + 70 * t, y: 20 };
}

/** Where a performer stands at beat b, interpolating linearly through moves. */
export function positionAt(show: Pick<Show, 'drill' | 'performers'>, performerId: Id, b: Beat): FieldPoint {
  const sets = sortedSets(show.drill);
  const fallback = () => {
    const i = show.performers.findIndex((p) => p.id === performerId);
    return defaultPosition(Math.max(0, i), show.performers.length);
  };
  if (sets.length === 0) return fallback();
  const st = drillStateAt(show.drill, b);
  const a = sets[st.setIndex]!.positions[performerId];
  if (!a) return fallback();
  if (!st.moving) return a;
  const c = sets[st.setIndex + 1]!.positions[performerId] ?? a;
  return { x: a.x + (c.x - a.x) * st.progress, y: a.y + (c.y - a.y) * st.progress };
}
