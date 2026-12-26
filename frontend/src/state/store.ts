import { create } from 'zustand';
import { applyPatches, enablePatches, produce, produceWithPatches, type Draft, type Patch } from 'immer';
import type { Id, Show } from '../core/model';
import { openingShow } from '../core/studio';
import { newId } from '../core/ids';
import { compileShow, type CompileResult } from '../core/compile';

enablePatches();

export type SourceKind = 'sample' | 'next' | 'legacy';
export type ViewMode = 'field' | 'props';

interface HistoryEntry {
  label: string;
  patches: Patch[];
  inverse: Patch[];
}

export interface Toast {
  id: number;
  text: string;
  tone: 'info' | 'error';
}

export interface EditorState {
  sessionId: string;
  /** Monotonic within a document, including undo and redo. */
  revision: number;
  /** Same reference as show except during uncommitted gesture previews. */
  committedShow: Show;
  importNotes: string[];
  show: Show;
  filePath: string | null;
  sourceKind: SourceKind;
  dirty: boolean;

  selection: { clipIds: Id[]; trackId: Id | null };
  ui: { pps: number; snap: number; view: ViewMode; checkOpen: boolean; hoverGroupId: Id | null };
  playheadMs: number;
  playing: boolean;
  previewEndBeat: number | null;
  loop: { on: boolean; startBeat: number; endBeat: number };

  past: HistoryEntry[];
  future: HistoryEntry[];
  toasts: Toast[];
}

export const MAX_HISTORY = 300;

const initialShow = openingShow();
export const useEditor = create<EditorState>()(() => ({
  sessionId: newId('draft'),
  revision: 0,
  committedShow: initialShow,
  importNotes: [],
  show: initialShow,
  filePath: null,
  sourceKind: 'sample',
  dirty: false,
  selection: { clipIds: [initialShow.clips[0]!.id], trackId: null },
  ui: { pps: 1, snap: 1, view: 'field', checkOpen: false, hoverGroupId: null },
  playheadMs: 0,
  playing: false,
  previewEndBeat: null,
  loop: { on: false, startBeat: 0, endBeat: initialShow.lengthBeats },
  past: [],
  future: [],
  toasts: [],
}));

const get = useEditor.getState;
const set = useEditor.setState;

export function targetTrackId(): Id | null {
  const { selection, show } = get();
  if (selection.trackId) return selection.trackId;
  const clip = show.clips.find((c) => c.id === selection.clipIds[0]);
  return clip?.trackId ?? show.tracks[show.tracks.length - 1]?.id ?? null;
}

// Pointer-down precedes the first changed frame, and a drag may return to its origin.
let activeGesture: symbol | undefined;
export function gestureInProgress() {
  return activeGesture !== undefined;
}
let saved = JSON.stringify(get().show);
export function markSaved() {
  saved = JSON.stringify(get().committedShow);
}

/** Applies an undoable change to the show. */
export function edit(label: string, recipe: (draft: Draft<Show>) => void): void {
  const [next, patches, inverse] = produceWithPatches(get().committedShow, recipe);
  if (patches.length === 0) return;
  activeGesture = undefined;
  set((s) => ({
    show: next,
    committedShow: next,
    revision: s.revision + 1,
    dirty: true,
    past: [...s.past, { label, patches, inverse }].slice(-MAX_HISTORY),
    future: [],
  }));
  pruneSelection();
}

/**
 * Continuous gestures (dragging, slider scrubbing): call preview() as often as
 * needed with a recipe computed from the gesture's starting show, then commit()
 * once. Only the commit lands in history.
 */
export function beginGesture() {
  const base = get().committedShow;
  const token = Symbol();
  activeGesture = token;
  return {
    preview(recipe: (draft: Draft<Show>) => void) {
      if (activeGesture === token) set({ show: produce(base, recipe) });
    },
    commit(label: string, recipe: (draft: Draft<Show>) => void) {
      if (activeGesture !== token) return;
      activeGesture = undefined;
      edit(label, recipe);
      // A no-op commit still needs to clear the last preview.
      if (get().committedShow === base && get().show !== base) set({ show: base });
    },
    cancel() {
      if (activeGesture !== token) return;
      activeGesture = undefined;
      set({ show: base });
    },
  };
}

/**
 * Goes to a place in the history in one step: 0 is before the oldest change kept, past.length is now.
 * Returns the last change it undid or redid.
 */
export function travel(to: number): string | null {
  const s = get();
  const steps = [...s.past, ...[...s.future].reverse()];
  const from = s.past.length;
  to = Math.max(0, Math.min(steps.length, to));
  if (to === from) return null;
  const passed = to < from ? steps.slice(to, from).reverse() : steps.slice(from, to);
  const show = passed.reduce((d, e) => applyPatches(d, to < from ? e.inverse : e.patches), s.committedShow);
  activeGesture = undefined;
  set({
    show,
    committedShow: show,
    revision: s.revision + 1,
    past: steps.slice(0, to),
    future: steps.slice(to).reverse(),
    dirty: JSON.stringify(show) !== saved,
  });
  pruneSelection();
  return passed.at(-1)!.label;
}
export const undo = () => travel(get().past.length - 1);
export const redo = () => travel(get().past.length + 1);

/** Replaces the whole document (open, new). Clears history. */
export function loadDocument(show: Show, filePath: string | null, sourceKind: SourceKind, recovered = false) {
  activeGesture = undefined;
  saved = recovered ? '' : JSON.stringify(show);
  set({
    sessionId: newId('draft'),
    revision: 0,
    committedShow: show,
    importNotes: [],
    show,
    ui: { ...get().ui, pps: 1 },
    loop: { on: false, startBeat: 0, endBeat: show.lengthBeats },
    filePath,
    sourceKind,
    dirty: recovered,
    past: [],
    future: [],
    selection: { clipIds: [], trackId: null },
    playheadMs: 0,
    playing: false,
    previewEndBeat: null,
  });
}

function pruneSelection() {
  const { show, selection } = get();
  const ids = new Set(show.clips.map((c) => c.id));
  const clipIds = selection.clipIds.filter((id) => ids.has(id));
  const trackId =
    selection.trackId && show.tracks.some((t) => t.id === selection.trackId) ? selection.trackId : null;
  if (clipIds.length !== selection.clipIds.length || trackId !== selection.trackId)
    set({ selection: { clipIds, trackId } });
}

let toastId = 0;
export function toast(text: string, tone: Toast['tone'] = 'info') {
  const id = ++toastId;
  set((s) => ({ toasts: [...s.toasts, { id, text, tone }] }));
  setTimeout(() => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })), tone === 'error' ? 6000 : 3200);
}

/** Compile result for the current show, memoized by show identity. */
let lastCompiled: { show: Show; result: CompileResult } | null = null;
export function compiled(show: Show): CompileResult {
  if (lastCompiled?.show !== show) lastCompiled = { show, result: compileShow(show) };
  return lastCompiled.result;
}
