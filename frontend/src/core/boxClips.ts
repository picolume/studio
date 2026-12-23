import type { Show } from './model';

/** The clips on these tracks that a stretch of time touches, in the order they play. */
export function boxClips(show: Show, trackIds: string[], from: number, to: number): string[] {
  const tracks = new Set(trackIds);
  return show.clips
    .filter((c) => tracks.has(c.trackId) && c.start < to && c.start + c.length > from)
    .sort((a, b) => a.start - b.start)
    .map((c) => c.id);
}
