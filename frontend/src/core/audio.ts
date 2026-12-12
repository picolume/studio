/**
 * Audio helpers with no Web Audio dependency, so they can be unit tested.
 *
 * Timing convention: audio time = show time + offsetMs, where show time 0 is
 * beat 0 (the downbeat of measure 1) and offsetMs is where that downbeat falls
 * in the music file. A negative offset means the music starts after beat 0.
 */

/** Peaks per second of audio stored for the waveform. */
export const PEAKS_PER_SECOND = 200;

export interface Peaks {
  /** Interleaved [min, max] per bucket, in -1..1. */
  data: Float32Array;
  perSecond: number;
  durationMs: number;
}

/** Mixes channels down and keeps the min/max of each bucket. */
export function computePeaks(
  channels: readonly Float32Array[],
  sampleRate: number,
  perSecond = PEAKS_PER_SECOND,
): Peaks {
  const length = channels[0]?.length ?? 0;
  const bucket = Math.max(1, Math.floor(sampleRate / perSecond));
  const n = Math.ceil(length / bucket);
  const data = new Float32Array(n * 2);
  const k = channels.length || 1;
  for (let b = 0; b < n; b++) {
    let lo = 1,
      hi = -1;
    const end = Math.min(length, (b + 1) * bucket);
    for (let i = b * bucket; i < end; i++) {
      let v = 0;
      for (const ch of channels) v += ch[i]!;
      v /= k;
      if (v < lo) lo = v;
      if (v > hi) hi = v;
    }
    data[b * 2] = lo > hi ? 0 : lo;
    data[b * 2 + 1] = lo > hi ? 0 : hi;
  }
  return { data, perSecond: sampleRate / bucket, durationMs: (length / sampleRate) * 1000 };
}

/** Min/max of the peaks covering audio time [fromMs, toMs). Null when outside the audio. */
export function peakRange(p: Peaks, fromMs: number, toMs: number): [number, number] | null {
  const n = p.data.length / 2;
  const a = Math.max(0, Math.floor((fromMs / 1000) * p.perSecond));
  const b = Math.min(n, Math.max(a + 1, Math.ceil((toMs / 1000) * p.perSecond)));
  if (toMs <= 0 || a >= n) return null;
  let lo = 1,
    hi = -1;
  for (let i = a; i < b; i++) {
    lo = Math.min(lo, p.data[i * 2]!);
    hi = Math.max(hi, p.data[i * 2 + 1]!);
  }
  return lo > hi ? null : [lo, hi];
}

export interface AudioStart {
  /** Seconds to wait before starting the source (music starts after this show time). */
  delaySec: number;
  /** Position in the file to start from, in seconds. */
  offsetSec: number;
}

/** Where to start the music for a show time, or null when the music has already ended. */
export function audioStartFor(showMs: number, offsetMs: number, durationMs: number): AudioStart | null {
  const t = showMs + offsetMs;
  if (t >= durationMs) return null;
  return t < 0 ? { delaySec: -t / 1000, offsetSec: 0 } : { delaySec: 0, offsetSec: t / 1000 };
}

/**
 * Tempo from tap times (ms). Uses the median of the last 8 intervals so one
 * late tap doesn't skew it. Needs at least 4 taps; returns BPM rounded to 0.1.
 */
export function bpmFromTaps(times: readonly number[]): number | null {
  if (times.length < 4) return null;
  const recent = times.slice(-9);
  const gaps = recent
    .slice(1)
    .map((t, i) => t - recent[i]!)
    .filter((g) => g > 150 && g < 2000);
  if (gaps.length < 3) return null;
  const sorted = [...gaps].sort((a, b) => a - b);
  const mid = sorted.length / 2;
  const median = sorted.length % 2 ? sorted[Math.floor(mid)]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
  return Math.round((60000 / median) * 10) / 10;
}
