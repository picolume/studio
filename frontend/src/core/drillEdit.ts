import { FIELD, type DrillSet, type FieldPoint, type Show } from './model';
import { moveDuration, sortedSets } from './drill';
import { positionsFor, type Shape } from './studio';
import { newId } from './ids';

export type NewSetTiming = { beat: number; label: string; moveCounts: number };
export type SetSource =
  { kind: 'Previous' | 'Custom' } | { kind: 'Duplicate'; id: string } | { kind: 'Preset'; shape: Shape };

export const separation = 0.01;

/** Limit a shared displacement so a group keeps its spacing at the sidelines. */
export function shiftPositions(positions: DrillSet['positions'], ids: string[], delta: FieldPoint) {
  let { x, y } = delta;
  for (const id of ids) {
    const p = positions[id]!;
    x = Math.max(-p.x, Math.min(FIELD.length - p.x, x));
    y = Math.max(-p.y, Math.min(FIELD.width - p.y, y));
  }
  const moved: DrillSet['positions'] = {};
  for (const id of ids) {
    const p = positions[id]!;
    moved[id] = { x: +(p.x + x).toFixed(3), y: +(p.y + y).toFixed(3) };
  }
  return moved;
}

export function suggestedArrival(show: Show, beat: number) {
  const sets = sortedSets(show.drill);
  const current = sets.find((s) => Math.abs(s.beat - beat) < separation);
  if (!current) return beat;
  for (let i = sets.indexOf(current); i < sets.length; i++) {
    const start = sets[i]!.beat;
    const next = sets[i + 1];
    const room = next ? (next.beat - start) / 2 : show.lengthBeats - start;
    if (next && room < separation) continue;
    return +(start + (room < separation ? 8 : Math.min(8, room))).toFixed(3);
  }
  return beat;
}

export function insertionInfo(show: Show, beat: number) {
  const sets = sortedSets(show.drill);
  const prior = sets.filter((s) => s.beat < beat).at(-1);
  const next = sets.find((s) => s.beat > beat);
  const conflict = sets.find((s) => Math.abs(s.beat - beat) < separation - 1e-9);
  const shortened = prior && next && moveDuration(prior, next) > next.beat - beat + 1e-9;
  const error =
    !Number.isFinite(beat) || beat < 0 || beat > 100000
      ? 'Choose an arrival between beats 0 and 100000.'
      : conflict
        ? 'Beat ' + conflict.beat + ' already has a set. Choose a different beat.'
        : '';
  return { prior, next, shortened, gap: prior ? beat - prior.beat : 0, error };
}

export function makeDrillSet(show: Show, timing: NewSetTiming, source: SetSource): DrillSet {
  const { beat, moveCounts, label } = timing;
  const { prior, error, gap } = insertionInfo(show, beat);
  if (error) throw Error(error);
  if (!label.trim()) throw Error('Enter a set name.');
  if (!Number.isFinite(moveCounts) || moveCounts < 0 || moveCounts > gap + 1e-9)
    throw Error('Choose a duration that fits after the previous set.');
  const copy =
    source.kind === 'Previous'
      ? prior
      : source.kind === 'Duplicate'
        ? show.drill.find((s) => s.id === source.id)
        : undefined;
  if (!copy && (source.kind === 'Duplicate' || source.kind === 'Previous'))
    throw Error('Choose an existing set to copy.');
  const positions = positionsFor(show, source.kind === 'Preset' ? source.shape : 'Snapshot', copy?.beat ?? beat);
  return { id: newId('set'), beat, label: label.trim(), moveCounts, positions: structuredClone(positions) };
}

export function insertDrillSet(show: Show, set: DrillSet) {
  const { error, next, shortened } = insertionInfo(show, set.beat);
  if (error) throw Error(error);
  if (shortened && next) next.moveCounts = next.beat - set.beat;
  show.lengthBeats = Math.max(show.lengthBeats, set.beat);
  show.drill.push(set);
  show.drill.sort((a, b) => a.beat - b.beat);
}

// Both the inspector and the timeline preserve the adjacent moves when there is room.
export function retimeSet(sets: DrillSet[], id: string, beat: number) {
  const ordered = sortedSets(sets);
  const index = ordered.findIndex((s) => s.id === id);
  const target = ordered[index]!;
  const prior = ordered[index - 1],
    next = ordered[index + 1];
  if (
    !Number.isFinite(beat) ||
    beat < 0 ||
    (prior && beat < prior.beat + separation) ||
    (next && beat > next.beat - separation)
  )
    throw Error('Keep arrivals in order.');
  const incoming = prior ? moveDuration(prior, target) : 0;
  const outgoing = next ? moveDuration(target, next) : 0;
  target.beat = beat;
  if (prior) target.moveCounts = Math.min(incoming, beat - prior.beat);
  if (next) next.moveCounts = Math.min(outgoing, next.beat - beat);
}
