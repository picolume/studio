import { create } from 'zustand';
import { useAudio } from '../state/audio';
import { useEditor } from '../state/store';
import { useSpace } from './session';

const key = 'PicoLume.preferences';
export const snaps = [0, 0.25, 0.5, 1, 2, 4];

/** Choices without another home. The rest live where they are used. */
interface Preferences {
  /** What the desktop app opens by itself. */
  startWith: 'example' | 'last';
  /** Keep the playhead in view while the show plays. */
  follow: boolean;
}
const own: Preferences = { startWith: 'example', follow: true };
export const usePreferences = create<Preferences>(() => own);

const defaults = { ...own, snap: 1, volume: 0.55, grid: true, labels: false, propGlow: true };
type Kept = typeof defaults;

function current(): Kept {
  const { grid, labels, propGlow } = useSpace.getState();
  const { startWith, follow } = usePreferences.getState();
  return {
    startWith,
    follow,
    snap: useEditor.getState().ui.snap,
    volume: useAudio.getState().volume,
    grid,
    labels,
    propGlow,
  };
}
function apply({ startWith, follow, snap, volume, grid, labels, propGlow }: Kept) {
  usePreferences.setState({ startWith, follow });
  useEditor.setState((s) => ({ ui: { ...s.ui, snap } }));
  useAudio.setState({ volume });
  useSpace.setState({ grid, labels, propGlow });
}
/** Reads only what still makes sense, so a damaged entry costs one choice and not the start. */
function read(): Kept {
  let kept: Partial<Record<keyof Kept, unknown>> = {};
  try {
    kept = JSON.parse(localStorage.getItem(key) ?? '{}') ?? {};
  } catch {
    /* Starts with the usual choices. */
  }
  const flag = (k: 'follow' | 'grid' | 'labels' | 'propGlow') => {
    const v = kept[k];
    return typeof v === 'boolean' ? v : defaults[k];
  };
  const { snap, volume } = kept;
  return {
    startWith: kept.startWith === 'last' ? 'last' : 'example',
    follow: flag('follow'),
    snap: typeof snap === 'number' && snaps.includes(snap) ? snap : defaults.snap,
    volume: typeof volume === 'number' && volume >= 0 && volume <= 1 ? volume : defaults.volume,
    grid: flag('grid'),
    labels: flag('labels'),
    propGlow: flag('propGlow'),
  };
}
export const resetPreferences = () => apply(defaults);

/** Restores the choices and keeps every later one, wherever it is made. */
export function startPreferences() {
  apply(read());
  let last = JSON.stringify(current());
  const keep = () => {
    const now = JSON.stringify(current());
    if (now === last) return;
    last = now;
    try {
      localStorage.setItem(key, now);
    } catch {
      /* They last until Studio closes. */
    }
  };
  const stops = [
    usePreferences.subscribe(keep),
    useSpace.subscribe(keep),
    useAudio.subscribe(keep),
    // The playhead moves many times a second.
    useEditor.subscribe((s, p) => {
      if (s.ui.snap !== p.ui.snap) keep();
    }),
  ];
  return () => stops.forEach((stop) => stop());
}
