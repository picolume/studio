import type { AudioRef } from './model';

/** Longer mixes would not fit in memory. */
export const MAX_MIX_MS = 1_200_000;
/** Long enough to hide the click where two pieces meet. Too short to hear. */
const JOIN_S = 0.012;

export async function soundtrack(
  ref: AudioRef,
  decode: (file: string) => Promise<AudioBuffer>,
  cancelled: () => boolean = () => false,
) {
  if (!ref.segments?.length) return decode(ref.file);
  const duration = Math.max(...ref.segments.map((p) => p.startMs + p.durationMs)) / 1000;
  if (duration > MAX_MIX_MS / 1000)
    throw new Error('Mixes and cut recordings over 20 minutes need a single replacement recording.');
  const files = new Map<string, AudioBuffer>();
  for (const { file } of ref.segments) {
    if (files.has(file)) continue;
    if (cancelled()) return null;
    files.set(file, await decode(file));
  }
  // The rate the files already have, and whole samples, so a cut leaves the rest of the sound untouched.
  const rate = Math.max(...[...files.values()].map((f) => f.sampleRate));
  const whole = (seconds: number) => Math.round(seconds * rate) / rate;
  const mix = new OfflineAudioContext(2, Math.ceil(duration * rate), rate);
  for (const part of ref.segments) {
    const decoded = files.get(part.file)!;
    const source = mix.createBufferSource(),
      gain = mix.createGain();
    source.buffer = decoded;
    source.connect(gain).connect(mix.destination);
    const start = whole(part.startMs / 1000),
      from = whole((part.fromMs ?? 0) / 1000),
      length = part.durationMs / 1000;
    // Both fades finish exactly at the join, so a note that starts there keeps its attack.
    const lead = Math.min(whole(JOIN_S), from, start);
    gain.gain.value = part.volume;
    if (lead > 0) {
      gain.gain.setValueAtTime(0, start - lead);
      gain.gain.linearRampToValueAtTime(part.volume, start);
    }
    if (decoded.duration > from + length + 0.001) {
      const tail = Math.min(JOIN_S, length);
      gain.gain.setValueAtTime(part.volume, start + length - tail);
      gain.gain.linearRampToValueAtTime(0, start + length);
    }
    source.start(start - lead, from - lead, length + lead);
  }
  return mix.startRendering();
}
