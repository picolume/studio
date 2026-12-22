import type { Peaks } from './audio';
import type { MusicMap, Show } from './model';
import { momentRecordingMs } from './music';

/**
 * Finds clear changes in loudness. It cannot tell a downbeat, a phrase or an
 * instrument, so every result is a suggestion for somebody to listen to.
 */
export interface Landmark {
  /** Recording time. */
  ms: number;
  why: 'begins' | 'louder' | 'quieter' | 'silence' | 'returns' | 'ends';
  /** Change in level, in dB. */
  strength: number;
}
export const landmarkNames: Record<Landmark['why'], string> = {
  begins: 'Music begins',
  louder: 'Suddenly louder',
  quieter: 'Suddenly quieter',
  silence: 'Falls silent',
  returns: 'Sound returns',
  ends: 'Music ends',
};
/** A suggestion this close to an answer is the same moment. */
const SAME_MS = 250;
const FRAME_MS = 50;
const APART_MS = 1500;
const MOST = 40;

const levelOf = (p: Peaks, i: number) => Math.max(-p.data[i * 2]!, p.data[i * 2 + 1]!);

/** How sharply the level changes at each waveform sample near a time. */
function changesNear(p: Peaks, ms: number, within: number, sign: 1 | -1) {
  const n = p.data.length / 2;
  const at = (t: number) => Math.round((t / 1000) * p.perSecond);
  const reach = Math.max(1, at(20));
  const mean = (from: number, to: number) => {
    let sum = 0;
    for (let i = from; i < to; i++) sum += i >= 0 && i < n ? levelOf(p, i) : 0;
    return sum / (to - from);
  };
  const out: { ms: number; change: number }[] = [];
  for (let i = Math.max(0, at(ms - within)); i <= Math.min(n - 1, at(ms + within)); i++)
    out.push({ ms: (i / p.perSecond) * 1000, change: sign * (mean(i, i + reach) - mean(i - reach, i)) });
  return out;
}
function sharpest(p: Peaks, ms: number, within: number, sign: 1 | -1) {
  return changesNear(p, ms, within, sign).reduce((a, b) => (b.change > a.change + 1e-9 ? b : a), {
    ms,
    change: -Infinity,
  });
}
const loudest = new WeakMap<Peaks, number>();
function peakLevel(p: Peaks) {
  let most = loudest.get(p);
  if (most === undefined) {
    most = 0;
    for (let i = 0; i < p.data.length / 2; i++) most = Math.max(most, levelOf(p, i));
    loudest.set(p, most);
  }
  return most;
}
/** Where a sound starts near a tap, or null when nothing stands out. */
export function nearestSound(peaks: Peaks, ms: number, within = 200): number | null {
  const near = changesNear(peaks, ms, within, 1);
  const best = near.reduce((a, b) => Math.max(a, b.change), 0);
  if (best <= peakLevel(peaks) * 0.08) return null;
  // A clear start beside the tap wins over a louder one farther away.
  const starts = near.filter(
    (c, i) =>
      c.change >= best * 0.4 && c.change >= (near[i - 1]?.change ?? 0) && c.change > (near[i + 1]?.change ?? 0),
  );
  const closest = starts.reduce<(typeof near)[number] | undefined>(
    (a, b) => (a && Math.abs(a.ms - ms) <= Math.abs(b.ms - ms) ? a : b),
    undefined,
  );
  return closest ? Math.round(closest.ms) : null;
}

export function findLandmarks(peaks: Peaks, more = false): Landmark[] {
  const per = (FRAME_MS / 1000) * peaks.perSecond;
  const frames = Math.floor(peaks.data.length / 2 / per);
  if (frames < 20) return [];
  const level = new Float64Array(frames);
  for (let f = 0; f < frames; f++) {
    const from = Math.floor(f * per),
      to = Math.max(from + 1, Math.floor((f + 1) * per));
    for (let i = from; i < to; i++) level[f]! += levelOf(peaks, i) / (to - from);
  }
  const loudest = level.reduce((a, b) => Math.max(a, b), 0);
  if (loudest < 1e-3) return [];
  const floor = loudest * 0.01;
  const total = new Float64Array(frames + 1);
  for (let f = 0; f < frames; f++) total[f + 1] = total[f]! + level[f]!;
  const mean = (from: number, to: number) => {
    const a = Math.max(0, from),
      b = Math.min(frames, to);
    return b > a ? (total[b]! - total[a]!) / (b - a) : 0;
  };
  const db = (now: number, then: number) => 20 * Math.log10((now + floor) / (then + floor));
  const found: Landmark[] = [];

  // Silence first. Its edges explain the level change beside them.
  let quiet = -1;
  for (let f = 0; f <= frames; f++) {
    const silent = f < frames && level[f]! < floor;
    if (silent && quiet < 0) quiet = f;
    if (silent || quiet < 0) continue;
    if ((f - quiet) * FRAME_MS >= 500 || quiet === 0 || f === frames) {
      if (quiet > 0)
        found.push({
          ms: sharpest(peaks, quiet * FRAME_MS, 100, -1).ms,
          why: f === frames ? 'ends' : 'silence',
          strength: 40,
        });
      if (f < frames)
        found.push({
          ms: sharpest(peaks, f * FRAME_MS, 100, 1).ms,
          why: quiet === 0 ? 'begins' : 'returns',
          strength: 40,
        });
    }
    quiet = -1;
  }
  if (!found.some((l) => l.why === 'ends')) found.push({ ms: peaks.durationMs, why: 'ends', strength: 40 });

  const limit = more ? 3.5 : 6;
  const changes: Landmark[] = [];
  for (let f = 4; f < frames - 4; f++) {
    const strength = db(mean(f, f + 8), mean(f - 20, f));
    if (Math.abs(strength) >= limit)
      changes.push({ ms: f * FRAME_MS, why: strength > 0 ? 'louder' : 'quieter', strength: Math.abs(strength) });
  }
  // Loudest changes claim their surroundings, so one hit is one suggestion.
  for (const c of changes.sort((a, b) => b.strength - a.strength || a.ms - b.ms)) {
    if (found.length >= MOST) break;
    if (found.some((l) => Math.abs(l.ms - c.ms) < APART_MS)) continue;
    found.push({ ...c, ms: sharpest(peaks, c.ms, 150, c.why === 'louder' ? 1 : -1).ms });
  }
  return found.map((l) => ({ ...l, ms: Math.round(l.ms) })).sort((a, b) => a.ms - b.ms);
}

const isRejected = (map: MusicMap | undefined, ms: number, recording: string) =>
  !!map?.rejected.some((r) => r.recording === recording && Math.abs(r.at - ms) < SAME_MS);
/** Suggestions nobody has answered. Recalculating never brings back a rejected one. */
export function openLandmarks(show: Show, found: Landmark[], recording: string): Landmark[] {
  const known = (show.music?.moments ?? []).map((m) => momentRecordingMs(show, m));
  return found.filter(
    (l) => !isRejected(show.music, l.ms, recording) && !known.some((ms) => Math.abs(ms - l.ms) < SAME_MS),
  );
}
