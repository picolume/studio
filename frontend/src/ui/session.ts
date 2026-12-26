import { create } from 'zustand';
import { useEditor, edit, toast } from '../state/store';
import { deleteSelection, seekBeat, snapBeat, setPlaying } from '../state/commands';
import { tempoMapOf } from '../core/tempo';
import { newId } from '../core/ids';
import { placeSet, type Shape } from '../core/studio';
import { positionAt } from '../core/drill';
import type { Clip } from '../core/model';
import { laterPiece } from '../core/layers';
import type { EffectDraft } from '../core/myEffects';
import type { LookTarget } from '../core/looks';
import type { LayerView } from '../core/render';

export const modes = ['Sequence', 'Formation', 'Rehearse'] as const;
export type Mode = (typeof modes)[number];
export type Dialog =
  | 'briefing'
  | 'project'
  | 'new'
  | 'export'
  | 'shortcuts'
  | 'discard'
  | 'music'
  | 'recovery'
  | 'manual'
  | 'importReport'
  | 'rehearsal'
  | 'review'
  | 'remote'
  | 'handoff'
  | 'ai'
  | 'assistant'
  | 'aiEffect'
  | 'appEffect'
  | 'access'
  | 'appDraft'
  | 'about'
  | 'preferences'
  | 'commands'
  | 'video'
  | 'time'
  | null;
interface Workspace {
  mode: Mode;
  dialog: Dialog;
  tab: 'Inspector' | 'Effects';
  camera: 'Stadium' | 'Overhead' | 'Strips';
  grid: boolean;
  propGlow: boolean;
  labels: boolean;
  expanded: boolean;
  selected: string[];
  /** Layers hidden while somebody works. Never saved or exported. */
  layerView?: LayerView | null;
  /** The clip part whose looks are being compared. */
  compare?: LookTarget | null;
  /** The effect somebody is looking at in the Effects panel. Looking never changes the show. */
  picked?: { from: 'show' | 'mine' | 'used' | 'builtin'; id: string } | null;
  /** The reusable effect whose details are open, and where a drop asked for it. */
  effect?: { from: 'show' | 'mine' | 'used'; id: string; trackId?: string; start?: number } | null;
  /** The effect being made or changed for My effects, apart from any show. */
  editing?: EffectDraft | null;
  /** The clip whose parts are being timed, and the part to start on. */
  partTiming?: { clipId: string; part: string } | null;
  /** The passage open in the show review. */
  reviewAt?: string;
  newDrillSet?: boolean;
  exactFormationBeat?: number;
  onDiscard?: () => void;
}
export const useSpace = create<Workspace>(() => ({
  mode: 'Sequence',
  dialog: null,
  tab: 'Inspector',
  camera: 'Stadium',
  grid: true,
  propGlow: true,
  labels: false,
  expanded: false,
  selected: [],
}));
export const space = useSpace.setState;
export const dialog = (dialog: Dialog) => space({ dialog });
export const get = useEditor.getState;
export const set = useEditor.setState;
export const beat = () => tempoMapOf(get().show.tempo).msToBeat(get().playheadMs);
export const clamp = (x: number, min: number, max: number) => Math.max(min, Math.min(x, max));
export function time(ms: number) {
  const cs = Math.floor(ms / 10);
  return [Math.floor(cs / 6000), Math.floor(cs / 100) % 60, cs % 100]
    .map((n) => String(n).padStart(2, '0'))
    .join(':');
}
export function mode(m: Mode) {
  if (get().previewEndBeat !== null) setPlaying(false);
  space({
    mode: m,
    exactFormationBeat: undefined,
    expanded: false,
    selected: [],
    tab: 'Inspector',
    camera: m === 'Formation' ? 'Overhead' : 'Stadium',
  });
}
export function select(clipIds: string[] = [], trackId: string | null = null) {
  set({ selection: { clipIds, trackId } });
  if (clipIds.length || trackId) space({ tab: 'Inspector' });
}
export function guard(fn: () => void) {
  if (get().dirty) space({ dialog: 'discard', onDiscard: fn });
  else fn();
}
export function seek(b: number) {
  if (get().loop.on && (b < get().loop.startBeat || b >= get().loop.endBeat))
    set({ loop: { ...get().loop, on: false } });
  seekBeat(b);
}
export const sortedMarks = () => [...get().show.marks].sort((a, b) => a.beat - b.beat);
export const newMark = () => markAt(beat());
export function markAt(at: number) {
  const b = Math.min(get().show.lengthBeats - 0.01, snapBeat(at));
  if (get().show.marks.some((m) => Math.abs(m.beat - b) < 0.01)) return toast('There is already a marker here');
  edit('Add marker', (d) => {
    d.marks.push({ id: newId('m'), label: 'Mark ' + (d.marks.length + 1), beat: b });
  });
}
export function formationBeat() {
  const b = beat();
  const { drill, lengthBeats } = get().show;
  const existing = drill.find((s) => Math.abs(s.beat - b) < 0.001);
  if (existing) return existing.beat;
  const exact = useSpace.getState().exactFormationBeat;
  if (exact !== undefined && Math.abs(exact - b) < 1e-7) return exact;
  return clamp(snapBeat(b), 0, lengthBeats);
}
export function openNewDrillSet() {
  setPlaying(false);
  space({ newDrillSet: true });
}
export function makeSet(shape: Shape | 'Snapshot') {
  setPlaying(false);
  const b = formationBeat();
  edit('Place ' + shape, (d) => {
    const ids = useSpace.getState().selected;
    if (!ids.length || shape === 'Snapshot') {
      placeSet(d, b, shape);
      return;
    }
    const spots = Object.fromEntries(d.performers.map((p) => [p.id, positionAt(d, p.id, b)]));
    const set = placeSet(d, b, shape);
    for (const [id, pos] of Object.entries(spots)) if (!ids.includes(id)) set.positions[id] = pos;
  });
  seek(b);
}
/** Clips somebody can change. A locked track keeps its clips out of a group selection. */
export function selectClips(trackId?: string) {
  const { show } = get();
  const open = new Set(show.tracks.filter((t) => !t.lock && (!trackId || t.id === trackId)).map((t) => t.id));
  select(
    show.clips.filter((c) => open.has(c.trackId)).map((c) => c.id),
    trackId ?? null,
  );
}
export function selectAll() {
  const { mode } = useSpace.getState();
  if (mode === 'Formation') space({ selected: get().show.performers.map((p) => p.id) });
  else if (mode === 'Sequence') selectClips();
}
let copied: Clip[] = [];
export function cut() {
  copy();
  deleteSelection();
}
export function copy() {
  copied = get().show.clips.filter((c) => get().selection.clipIds.includes(c.id));
  if (copied.length) toast('Copied ' + copied.length + ' clip' + (copied.length === 1 ? '' : 's'));
}
export const canPaste = () => copied.length > 0;
export const paste = () => pasteAt(beat(), get().selection.trackId);
export function pasteAt(at: number, onto: string | null) {
  if (!copied.length) return toast('Copy a clip first');
  const { show } = get();
  const offset = snapBeat(at) - Math.min(...copied.map((c) => c.start));
  const singleTrack = copied.every((c) => c.trackId === copied[0]!.trackId);
  const clips = copied.map((c) => ({
    ...c,
    id: newId('clip'),
    trackId: (singleTrack && onto) || c.trackId,
    start: c.start + offset,
    params: { ...c.params },
  }));
  if (
    clips.some(
      (c) => !show.tracks.some((t) => t.id === c.trackId && !t.lock) || c.start + c.length > show.lengthBeats,
    )
  )
    return toast('Choose an unlocked track with time left for these clips');
  edit('Paste', (d) => {
    d.clips.push(...clips);
  });
  select(clips.map((c) => c.id));
}
export function split() {
  const b = snapBeat(beat());
  const { selection, show } = get();
  const tm = tempoMapOf(show.tempo);
  const right: Clip[] = [];
  edit('Split clips', (d) => {
    for (const c of d.clips) {
      if (
        !selection.clipIds.includes(c.id) ||
        d.tracks.find((t) => t.id === c.trackId)?.lock ||
        c.start >= b ||
        c.start + c.length <= b
      )
        continue;
      right.push({
        ...laterPiece(
          show.clips.find((s) => s.id === c.id)!,
          b,
          tm,
        ),
        id: newId('clip'),
      });
      c.length = b - c.start;
    }
    d.clips.push(...right);
  });
  if (right.length) select(right.map((c) => c.id));
  else toast('Move the playhead inside the selected clip to split');
}
