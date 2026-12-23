import { passagesOf } from './review';
import type { Show } from './model';
import { tempoMapOf, type TempoMap } from './tempo';

/** What a video of the show contains. Drawing and encoding live in ui/videoMaker. */
export const videoSizes = [
  { name: '720p', width: 1280, height: 720 },
  { name: '1080p', width: 1920, height: 1080 },
  { name: '4K', width: 3840, height: 2160 },
] as const;
export type VideoSize = (typeof videoSizes)[number]['name'];
export const videoRates = [30, 60] as const;

export interface VideoPart {
  id: string;
  name: string;
  startMs: number;
  endMs: number;
}
/** The whole show, the loop if one is on, and each passage between markers. */
export function videoParts(show: Show, loop?: { on: boolean; startBeat: number; endBeat: number }): VideoPart[] {
  const tm = tempoMapOf(show.tempo);
  const part = (id: string, name: string, from: number, to: number) => ({
    id,
    name,
    startMs: tm.beatToMs(from),
    endMs: tm.beatToMs(Math.min(to, show.lengthBeats)),
  });
  const passages = passagesOf(show);
  return [
    part('show', 'Whole show', 0, show.lengthBeats),
    ...(loop?.on ? [part('loop', 'The loop', loop.startBeat, loop.endBeat)] : []),
    ...(passages.length > 1 ? passages.map((p, i) => part('p' + i, p.label, p.start, p.end)) : []),
  ].filter((p) => p.endMs - p.startMs > 1);
}

/** Bits per second. Small bright lights on a dark field need more than ordinary footage of this size. */
export const videoBitrate = (width: number, height: number, fps: number) =>
  Math.round((10e6 * ((width * height) / (1920 * 1080)) ** 0.8 * (fps / 30) ** 0.6) / 1e5) * 1e5;
export const musicBitrate = 192_000;

export const frameCount = (part: Pick<VideoPart, 'startMs' | 'endMs'>, fps: number) =>
  Math.max(1, Math.round(((part.endMs - part.startMs) / 1000) * fps));

/** Files can be named after anything somebody types, but not with every character. */
export function videoName(show: string, part: VideoPart) {
  const name = part.id === 'show' ? show : show + ' - ' + part.name;
  const safe = [...name.replace(/[<>:"/\\|?*]/g, ' ')]
    .filter((c) => c >= ' ')
    .join('')
    .replace(/\s+/g, ' ')
    .replace(/^[. ]+|[. ]+$/g, '')
    .slice(0, 100)
    .trim();
  return (safe || 'Show') + '.mp4';
}

/** The section and count that a performer would know the moment by. */
export function captionAt(show: Show, tm: TempoMap, ms: number) {
  const beat = tm.msToBeat(ms) + 1e-6;
  const mark = show.marks.reduce<{ label: string; beat: number } | null>(
    (last, m) => (m.beat <= beat && (!last || m.beat >= last.beat) ? m : last),
    null,
  );
  const { measure, count } = tm.position(beat);
  return { section: mark?.label ?? '', count: `Measure ${measure} · Count ${Math.floor(count)}` };
}

/**
 * Copies a stretch of music as stereo. `from` counts samples from the start of the recording and may
 * be before it or run past its end, where the video is silent. A cut through the music fades for a
 * moment, so it does not click.
 */
export function musicSlice(
  channels: readonly Float32Array[],
  from: number,
  length: number,
  part: { from: number; to: number; fade: number },
) {
  const out = new Float32Array(length * 2);
  const total = channels[0]?.length ?? 0;
  for (let side = 0; side < 2; side++) {
    const source = channels[Math.min(side, channels.length - 1)];
    if (!source) continue;
    for (let i = Math.max(0, -from); i < length && from + i < total; i++) {
      const at = from + i;
      const start = part.from > 0 ? (at - part.from) / part.fade : 1;
      const end = part.to < total ? (part.to - at) / part.fade : 1;
      out[side * length + i] = source[at]! * Math.max(0, Math.min(1, start, end));
    }
  }
  return out;
}
