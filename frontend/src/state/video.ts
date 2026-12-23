import { create } from 'zustand';
import type { VideoSize } from '../core/video';
import type { VideoFile } from '../platform/backend';
import type { VideoJob, VideoLook } from '../ui/videoMaker';

export interface VideoChoices {
  look: VideoLook | null;
  size: VideoSize;
  fps: number;
  music: boolean;
}
/** The video being made. It goes on if another window covers this one. */
interface VideoState {
  choices: VideoChoices;
  making: { name: string; done: number; total: number; since: number } | null;
  error: string;
  saved: string;
}
export const useVideo = create<VideoState>()(() => ({
  choices: { look: null, size: '1080p', fps: 30, music: true },
  making: null,
  error: '',
  saved: '',
}));

let stop: AbortController | null = null;
let shown: ((frame: CanvasImageSource) => void) | null = null;
/** Shows frames as they are made. Returns a function that ends it. */
export function watchFrames(show: (frame: CanvasImageSource) => void) {
  shown = show;
  return () => {
    if (shown === show) shown = null;
  };
}
export const stopVideo = () => stop?.abort();

const leave = (e: BeforeUnloadEvent) => e.preventDefault();

export async function startVideo(
  job: VideoJob,
  open: () => Promise<VideoFile | null>,
  make: typeof import('../ui/videoMaker').makeVideo,
) {
  if (stop) return;
  const mine = (stop = new AbortController());
  useVideo.setState({ error: '', saved: '' });
  try {
    const file = await open();
    if (!file) return;
    const since = performance.now();
    useVideo.setState({ making: { name: file.name, done: 0, total: 1, since } });
    window.addEventListener('beforeunload', leave);
    let painted = 0;
    await make(job, file, mine.signal, (done, total, frame) => {
      const now = performance.now();
      if (now - painted < 200 && done < total) return;
      painted = now;
      useVideo.setState({ making: { name: file.name, done, total, since } });
      shown?.(frame as CanvasImageSource);
    });
    useVideo.setState({ saved: file.name });
  } catch (e) {
    if (!mine.signal.aborted) useVideo.setState({ error: e instanceof Error ? e.message : String(e) });
  } finally {
    stop = null;
    window.removeEventListener('beforeunload', leave);
    useVideo.setState({ making: null });
  }
}
