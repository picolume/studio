import { CUE_SLOTS, type Show } from '../core/model';
import { tempoMapOf } from '../core/tempo';

export function sectionAt(parts: { start: number }[], position: number) {
  let lo = 0,
    hi = parts.length;
  while (lo + 1 < hi) {
    const mid = Math.floor((lo + hi) / 2);
    if (parts[mid]!.start <= position) lo = mid;
    else hi = mid;
  }
  return lo;
}

export function sections(show: Show) {
  const tm = tempoMapOf(show.tempo);
  const end = tm.beatToMs(show.lengthBeats);
  const byBeat = new Map<number, string[]>();
  for (const mark of show.marks) {
    if (mark.beat >= show.lengthBeats) continue;
    const slots = CUE_SLOTS.filter((s) => show.cues[s] === mark.id);
    const label = slots.length ? slots.join('/') + ' · ' + mark.label : mark.label;
    byBeat.set(mark.beat, [...(byBeat.get(mark.beat) ?? []), label]);
  }
  if (!byBeat.has(0)) byBeat.set(0, ['Start']);
  const points = [...byBeat]
    .sort(([a], [b]) => a - b)
    .map(([beat, names]) => ({ start: tm.beatToMs(beat), name: names.join(' / ') }));
  return points.map((p, i) => ({ ...p, end: points[i + 1]?.start ?? end }));
}
