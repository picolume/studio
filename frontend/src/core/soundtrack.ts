import type { AudioRef } from './model';
export async function soundtrack(
  ref: AudioRef,
  decode: (file: string) => Promise<AudioBuffer>,
  cancelled: () => boolean = () => false,
) {
  if (!ref.segments?.length) return decode(ref.file);
  const duration = Math.max(...ref.segments.map((p) => p.startMs + p.durationMs)) / 1000;
  if (duration > 1200) throw new Error('Imported mixes over 20 minutes need a single replacement recording.');
  const rate = 44100;
  const mix = new OfflineAudioContext(2, Math.ceil(duration * rate), rate);
  const files = new Map<string, AudioBuffer>();
  for (const part of ref.segments) {
    if (cancelled()) return null;
    const decoded = files.get(part.file) ?? (await decode(part.file));
    files.set(part.file, decoded);
    const source = mix.createBufferSource(),
      gain = mix.createGain();
    source.buffer = decoded;
    gain.gain.value = part.volume;
    source.connect(gain).connect(mix.destination);
    source.start(part.startMs / 1000, 0, part.durationMs / 1000);
  }
  return mix.startRendering();
}
