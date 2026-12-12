import type { Peaks } from './audio';

// Compare positive changes in the waveform's envelope at candidate beat periods.
// Limit work to 90 s and report no guess for silence or an indistinct pulse.
export function estimateBpm(peaks: Peaks): number | null {
  const rate = peaks.perSecond;
  const size = Math.min(peaks.data.length / 2, Math.floor(rate * 90));
  if (size < rate * 5) return null;
  const env = new Float32Array(size);
  let prev = 0,
    energy = 0;
  for (let i = 0; i < size; i++) {
    const a = Math.max(-peaks.data[i * 2]!, peaks.data[i * 2 + 1]!);
    const rise = Math.max(0, a - prev);
    prev = Math.max(a, prev * 0.9);
    for (let j = 0; j < 4 && j <= i; j++) env[i - j] = env[i - j]! + rise;
  }
  for (const x of env) energy += x * x;
  if (energy < 1e-4) return null;
  const corr = new Map<number, number>();
  const at = (lag: number) => {
    if (!corr.has(lag)) {
      let sum = 0;
      for (let i = lag; i < size; i++) sum += env[i]! * env[i - lag]!;
      corr.set(lag, sum / energy);
    }
    return corr.get(lag)!;
  };
  let best = 0,
    tempo = null;
  for (let bpm = 72; bpm <= 200; bpm += 0.5) {
    const delay = (60 * rate) / bpm;
    const score = at(Math.round(delay)) + 0.65 * at(Math.round(2 * delay)) + 0.45 * at(Math.round(3 * delay));
    if (score > best) {
      best = score;
      tempo = bpm;
    }
  }
  return best > 0.45 ? tempo : null;
}
