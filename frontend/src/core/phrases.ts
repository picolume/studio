import type { Show } from './model';
import { newId } from './ids';
import { paramsFor } from './effects';

export const palettes = {
  Aurora: ['#af80ff', '#38ceff', '#fe79bc', '#ffad54', '#53e6c0'],
  Glacier: ['#23eaff', '#489cff', '#77f6d1', '#a599ff', '#c9faff'],
  Ember: ['#ff3967', '#ff8c42', '#ffce65', '#ff65ac', '#ff6650'],
  Twilight: ['#4d82ff', '#ad64ff', '#fa54f2', '#ff87b8', '#926aff'],
};
export type Palette = keyof typeof palettes;
const sequences = {
  Cascade: ['wipe', 'chase', 'energy', 'sparkle'],
  Impact: ['flash', 'beatPulse', 'solid', 'meteor'],
  Tide: ['breathe', 'fieldWipe', 'alternate', 'energy'],
};
export type Phrase = keyof typeof sequences;
export const phrases = Object.keys(sequences) as Phrase[];
// Replace only the requested span. Keep partial clips on either side and leave locked tracks intact.
export function compose(d: Show, start: number, beats: number, pattern: Phrase, palette: Palette) {
  const end = Math.min(d.lengthBeats, start + beats);
  if (end - start < 1) return [];
  const tracks = d.tracks.filter((t) => !t.lock);
  const ids: string[] = [];
  const colors = palettes[palette],
    step = (end - start) / 4;
  d.clips = d.clips.flatMap((c) => {
    const stop = c.start + c.length;
    if (!tracks.some((t) => t.id === c.trackId) || stop <= start || c.start >= end) return [c];
    const out = [];
    if (c.start < start) out.push({ ...c, length: start - c.start });
    if (stop > end) out.push({ ...c, id: newId('clip'), params: { ...c.params }, start: end, length: stop - end });
    return out;
  });
  tracks.forEach((t, j) => {
    for (let i = 0; i < 4; i++) {
      const effect = sequences[pattern][(i + (pattern === 'Impact' ? 0 : j)) % 4]!;
      const id = newId('clip');
      ids.push(id);
      d.clips.push({
        id,
        trackId: t.id,
        start: start + i * step,
        length: step,
        effect,
        params: paramsFor(effect, {
          color: colors[(i + j) % colors.length]!,
          color2: colors[(i + j + 1) % colors.length]!,
        }),
      });
    }
  });
  return ids;
}
