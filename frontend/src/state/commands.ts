import { CUE_SLOTS, type Id, type Track } from '../core/model';
import { exportReadiness } from '../core/compile';
import { CUSTOM, startCustom } from '../core/customEffect';
import { effectDef, paramsFor } from '../core/effects';
import { newId } from '../core/ids';
import { importLegacyProject } from '../core/legacy';
import { parseShow, serializeShow } from '../core/schema';
import { afterglow, openingShow, lightCheck } from '../core/studio';
import { tempoMapOf } from '../core/tempo';
import { getBackend } from '../platform/backend';
import { clickAhead, resetClicks, startClock, useAudio, type Clock } from './audio';
import { hitBeats, mapIsEmpty } from '../core/music';
import { changeTiming } from './timing';
import { keepProblem } from './problems';
import {
  compiled,
  edit,
  loadDocument,
  markSaved,
  redo as redoEdit,
  travel,
  toast,
  undo as undoEdit,
  useEditor,
} from './store';

const get = useEditor.getState;
const set = useEditor.setState;
const backend = getBackend();
const tm = () => tempoMapOf(get().show.tempo);
const lengthMs = () => tm().beatToMs(get().show.lengthBeats);

// ---------- playback ----------
// The playhead follows a clock: the audio hardware clock when music is loaded
// (so lights and music cannot drift), otherwise performance.now(). rAF keeps
// the display smooth; a slow interval keeps loops and the end of the show
// working when the window is hidden and rAF pauses.
let clock: Clock | null = null;
let raf = 0;
let interval: ReturnType<typeof setInterval> | undefined;

function restartClock(ms: number) {
  clock?.stop();
  clock = startClock(ms);
  resetClicks();
  // The count it starts on would be over by the first step.
  clickAhead(ms, tm(), get().show.lengthBeats);
}

export function seekMs(ms: number) {
  if (get().previewEndBeat !== null) setPlaying(false);
  const t = Math.max(0, Math.min(lengthMs(), ms));
  set({ playheadMs: t });
  if (get().playing) restartClock(t);
}
export const seekBeat = (b: number) => seekMs(tm().beatToMs(b));

function step() {
  const s = get();
  if (!s.playing || !clock) return;
  let t = clock.now();
  if (s.previewEndBeat !== null) {
    const end = tm().beatToMs(s.previewEndBeat);
    if (t >= end) {
      setPlaying(false);
      set({ playheadMs: end });
      return;
    }
  } else if (s.loop.on) {
    const a = tm().beatToMs(s.loop.startBeat);
    const b = tm().beatToMs(s.loop.endBeat);
    if (t >= b || t < a - 50) {
      t = a;
      restartClock(a);
    }
  }
  if (t >= lengthMs()) {
    setPlaying(false);
    set({ playheadMs: lengthMs() });
    return;
  }
  set({ playheadMs: t });
  clickAhead(t, tm(), get().show.lengthBeats);
}

function frame() {
  step();
  if (get().playing) raf = requestAnimationFrame(frame);
}

export function setPlaying(on: boolean, previewEndBeat: number | null = null) {
  cancelAnimationFrame(raf);
  clearInterval(interval);
  clock?.stop();
  clock = null;
  if (on && previewEndBeat === null && get().playheadMs >= lengthMs() - 5) set({ playheadMs: 0 });
  set({ playing: on, previewEndBeat: on ? previewEndBeat : null });
  if (on) {
    restartClock(get().playheadMs);
    raf = requestAnimationFrame(frame);
    interval = setInterval(step, 100);
  }
}

// Changing the music or its alignment while playing restarts it in place.
useEditor.subscribe((s, prev) => {
  if (s.previewEndBeat !== null && s.show.drill !== prev.show.drill) setPlaying(false);
  if (!s.playing && prev.playing) clock?.stop();
  if (s.show.tempo !== prev.show.tempo || s.show.lengthBeats !== prev.show.lengthBeats) {
    const beat = tempoMapOf(prev.show.tempo).msToBeat(s.playheadMs);
    if (s.loop.on && (s.loop.startBeat >= s.show.lengthBeats || s.loop.endBeat > s.show.lengthBeats))
      set({ loop: { ...s.loop, on: false } });
    seekBeat(beat);
  } else if (s.playing && s.show.audio !== prev.show.audio) restartClock(s.playheadMs);
});
useAudio.subscribe((s, prev) => {
  if (s.status === 'ready' && prev.status === 'loading' && get().playing) restartClock(get().playheadMs);
});
export const togglePlay = () => setPlaying(!get().playing);

export function jumpMark(dir: -1 | 1) {
  const marks = [...get().show.marks].sort((a, b) => a.beat - b.beat);
  if (!marks.length) return seekBeat(dir < 0 ? 0 : get().show.lengthBeats);
  const b = tm().msToBeat(get().playheadMs);
  if (get().loop.on) set({ loop: { ...get().loop, on: false } });
  const target =
    dir < 0
      ? ([...marks].reverse().find((m) => m.beat < b - 0.5) ?? marks[0]!)
      : (marks.find((m) => m.beat > b + 0.01) ?? { beat: get().show.lengthBeats });
  seekBeat(target.beat);
}

export function loopMark(markId?: Id) {
  const { show, playheadMs } = get();
  const marks = show.marks.filter((m) => m.beat < show.lengthBeats).sort((a, b) => a.beat - b.beat);
  const b = tm().msToBeat(playheadMs);
  const mark = markId ? marks.find((m) => m.id === markId) : [...marks].reverse().find((m) => m.beat <= b + 1e-6);
  if (!mark) {
    set({ loop: { on: true, startBeat: 0, endBeat: marks[0]?.beat ?? show.lengthBeats } });
    return;
  }
  const next = marks.find((m) => m.beat > mark.beat);
  set({ loop: { on: true, startBeat: mark.beat, endBeat: next ? next.beat : show.lengthBeats } });
  if (!get().playing) seekBeat(mark.beat);
  toast(`Looping rehearsal ${mark.label}`);
}
export const toggleLoop = () => (get().loop.on ? set((s) => ({ loop: { ...s.loop, on: false } })) : loopMark());

// ---------- editing ----------
export function snapBeat(b: number, free = false): number {
  const snap = get().ui.snap;
  if (free || !snap) return Math.round(b * 100) / 100;
  const grid = Math.round(b / snap) * snap;
  // A hit between counts can be landed on exactly.
  const hit = hitBeats(get().show).reduce((a, h) => (Math.abs(h - b) < Math.abs(a - b) ? h : a), grid);
  return Math.abs(hit - b) < Math.abs(grid - b) ? hit : grid;
}

export function targetTrackId(): Id | null {
  const { selection, show } = get();
  if (selection.trackId) return selection.trackId;
  const clip = show.clips.find((c) => c.id === selection.clipIds[0]);
  return clip?.trackId ?? show.tracks[show.tracks.length - 1]?.id ?? null;
}

export function addClip(effect: string, trackId: Id | null, startBeat: number, lengthBeats?: number) {
  const { show } = get();
  const track = show.tracks.find((t) => t.id === trackId);
  if (!track) return toast('Add a track first');
  if (track.lock) return toast(`${track.name} is locked. Unlock it to add clips.`);
  const def = effectDef(effect);
  const start = Math.max(0, Math.min(startBeat, show.lengthBeats - 0.5));
  const length = Math.min(lengthBeats ?? def.defaultLength, show.lengthBeats - start);
  const id = newId('clip');
  edit(`Add ${def.name}`, (d) => {
    d.clips.push({
      id,
      trackId: track.id,
      effect,
      start,
      length,
      params: paramsFor(effect),
      ...(effect === CUSTOM ? { custom: startCustom() } : {}),
    });
  });
  set({ selection: { clipIds: [id], trackId: null } });
}

function unlockedSelection(): Id[] {
  const { show, selection } = get();
  const locked = new Set(show.tracks.filter((t) => t.lock).map((t) => t.id));
  return selection.clipIds.filter((id) => {
    const c = show.clips.find((x) => x.id === id);
    return c && !locked.has(c.trackId);
  });
}

export function deleteSelection() {
  const ids = new Set(unlockedSelection());
  if (!ids.size) return;
  edit(`Delete ${ids.size} clip${ids.size > 1 ? 's' : ''}`, (d) => {
    d.clips = d.clips.filter((c) => !ids.has(c.id));
  });
  toast(`Deleted ${ids.size} clip${ids.size > 1 ? 's' : ''}. Ctrl+Z to undo.`);
}

export function duplicateSelection() {
  const { show } = get();
  const clips = unlockedSelection().map((id) => show.clips.find((c) => c.id === id)!);
  if (!clips.length) return;
  const first = Math.min(...clips.map((c) => c.start));
  const end = Math.max(...clips.map((c) => c.start + c.length));
  const span = end - first;
  if (end + span > show.lengthBeats) return toast('Not enough room after the selection');
  const copies = clips.map((c) => ({ ...c, id: newId('clip'), start: c.start + span, params: { ...c.params } }));
  edit(`Duplicate ${clips.length} clip${clips.length > 1 ? 's' : ''}`, (d) => {
    d.clips.push(...copies);
  });
  set({ selection: { clipIds: copies.map((c) => c.id), trackId: null } });
}

export function nudgeSelection(beats: number) {
  const { show } = get();
  const ids = new Set(unlockedSelection());
  const clips = show.clips.filter((c) => ids.has(c.id));
  if (!clips.length) return;
  const minStart = Math.min(...clips.map((c) => c.start));
  const maxEnd = Math.max(...clips.map((c) => c.start + c.length));
  const d = Math.max(-minStart, Math.min(beats, show.lengthBeats - maxEnd));
  if (!d) return;
  edit('Nudge', (draft) => {
    for (const c of draft.clips) if (ids.has(c.id)) c.start += d;
  });
}

export function addTrack() {
  const { show } = get();
  const id = newId('track');
  const n = show.tracks.filter((t) => t.name.startsWith('LED track')).length + 1;
  const groupId = show.groups[0]?.id;
  if (!groupId) return toast('Create a group first');
  edit('Add track', (d) => {
    d.tracks.unshift({ id, name: `LED track ${n}`, groupId, mute: false, solo: false, lock: false });
  });
  set({ selection: { clipIds: [], trackId: id } });
}

export function undo() {
  const l = undoEdit();
  if (get().playheadMs > lengthMs()) seekMs(lengthMs());
  toast(l ? `Undid ${l}` : 'Nothing to undo');
}
export function redo() {
  const l = redoEdit();
  if (get().playheadMs > lengthMs()) seekMs(lengthMs());
  toast(l ? `Redid ${l}` : 'Nothing to redo');
}

/** Goes to a place in the history. See travel. */
export function goToStep(to: number) {
  const steps = Math.abs(to - get().past.length);
  if (steps === 1) return to < get().past.length ? undo() : redo();
  const back = to < get().past.length;
  if (!travel(to)) return;
  if (get().playheadMs > lengthMs()) seekMs(lengthMs());
  toast(`${back ? 'Undid' : 'Redid'} ${steps} changes`);
}

// ---------- tracks and markers ----------
const toggles = {
  mute: { on: { label: 'Hide track' }, off: { label: 'Show track' } },
  solo: { on: { label: 'Solo track' }, off: { label: 'Stop solo' } },
  lock: { on: { label: 'Lock track' }, off: { label: 'Unlock track' } },
};
/** What the switch would do now. */
export const toggleName = (track: Track, key: keyof typeof toggles) =>
  toggles[key][track[key] ? 'off' : 'on'].label;
export function toggleTrack(id: Id, key: keyof typeof toggles) {
  const track = get().show.tracks.find((t) => t.id === id);
  if (!track) return;
  edit(toggleName(track, key), (d) => {
    const t = d.tracks.find((t) => t.id === id)!;
    t[key] = !t[key];
    if (key === 'mute' && t.mute) t.solo = false;
    if (key === 'solo' && t.solo) t.mute = false;
  });
}
export function moveTrack(id: Id, by: -1 | 1) {
  const at = get().show.tracks.findIndex((t) => t.id === id);
  if (at < 0 || !get().show.tracks[at + by]) return;
  edit('Reorder tracks', (d) => {
    const [track] = d.tracks.splice(at, 1);
    d.tracks.splice(at + by, 0, track!);
  });
}
export function removeTrack(id: Id) {
  const track = get().show.tracks.find((t) => t.id === id);
  if (!track || track.lock) return;
  edit('Remove track', (d) => {
    d.tracks = d.tracks.filter((t) => t.id !== id);
    d.clips = d.clips.filter((c) => c.trackId !== id);
  });
}
export function removeMark(id: Id) {
  edit('Delete marker', (d) => {
    d.marks = d.marks.filter((m) => m.id !== id);
    for (const k of CUE_SLOTS) if (d.cues[k] === id) d.cues[k] = null;
  });
}
/** Repeats the stretch the selected clips cover. */
export function loopSelection() {
  const { show, selection } = get();
  const clips = show.clips.filter((c) => selection.clipIds.includes(c.id));
  if (!clips.length) return;
  const startBeat = Math.min(...clips.map((c) => c.start));
  const endBeat = Math.min(show.lengthBeats, Math.max(...clips.map((c) => c.start + c.length)));
  set({ loop: { on: true, startBeat, endBeat } });
  seekBeat(startBeat);
}

// ---------- files ----------
function reportError(action: string, e: unknown) {
  keepProblem(action + ' failed', e);
  toast(`${action} failed. ${e instanceof Error ? e.message : String(e)}`, 'error');
}

export async function newSampleShow(sample: 'field' | 'band' | 'test') {
  setPlaying(false);
  try {
    await backend.resetAudio();
    const show = sample === 'band' ? afterglow() : sample === 'test' ? lightCheck() : openingShow();
    loadDocument(show, null, 'sample');
    set({
      playheadMs: sample === 'band' ? 15250 : 0,
      selection: { clipIds: [sample === 'band' ? 'c0-2' : show.clips[0]!.id], trackId: null },
    });
    toast('Opened ' + show.name);
  } catch (e) {
    reportError('Open', e);
  }
}

export async function openProject(source?: string | { startup: true }) {
  try {
    setPlaying(false);
    const r = await backend.openProject(source);
    if (!r) return;
    if (r.kind === 'legacy') {
      const { show, notes } = importLegacyProject(r.json, r.audioNames);
      loadDocument(show, r.path, 'legacy');
      set({ importNotes: notes });
      return true;
    } else {
      loadDocument(parseShow(r.json), r.path, 'next');
      toast(
        r.packed
          ? 'Opened a rehearsal copy. Lighting matches. Save to a new .lum file.'
          : `Opened ${get().show.name}`,
      );
      return false;
    }
  } catch (e) {
    reportError('Open', e);
  }
}

/** Opens the newest file in the recent list. Studio starts as usual when there is none. */
export async function openLast() {
  const [last] = await backend.listRecent().catch(() => []);
  return last && openProject(last.path);
}

export async function saveProject(saveAs = false) {
  const { committedShow: show, filePath, sourceKind } = get();
  try {
    const p = await backend.saveProject(saveAs ? null : filePath, serializeShow(show), sourceKind === 'legacy');
    if (!p) return;
    if (get().committedShow !== show) return toast('Saved earlier version. Save again for latest changes.');
    markSaved();
    set({ filePath: p, sourceKind: 'next', dirty: false });
    toast(`Saved ${p.split(/[\\/]/).pop()}`);
  } catch (e) {
    reportError('Save', e);
  }
}

export async function exportShowBin() {
  const result = compiled(get().committedShow);
  const blocking = exportReadiness(result).issues.find((d) => d.severity === 'error');
  if (blocking) {
    set((s) => ({ ui: { ...s.ui, checkOpen: true } }));
    return toast(blocking.message, 'error');
  }
  try {
    const p = await backend.exportShowBin(result.wire);
    if (p) toast(`Exported ${result.eventCount} events to ${p.split(/[\\/]/).pop()}`);
  } catch (e) {
    reportError('Export', e);
  }
}

export const backendKind = backend.kind;

// ---------- music ----------
export async function importMusic() {
  try {
    const ref = await backend.importAudio();
    if (!ref) return;
    const had = get().show.audio;
    edit(had ? 'Replace music' : 'Add music', (d) => {
      // A new mix of a mapped performance usually starts in the same place.
      const offsetMs = mapIsEmpty(d.music) ? 0 : (d.audio?.offsetMs ?? d.music?.offsetMs ?? 0);
      d.audio = { file: ref.file, name: ref.name, offsetMs };
    });
    toast(
      `${had ? 'Replaced the music with' : 'Added'} ${ref.name}. ` +
        (mapIsEmpty(get().show.music)
          ? 'Set where beat 1 falls in Soundtrack.'
          : 'Check the music map in Soundtrack.'),
    );
  } catch (e) {
    reportError('Adding music', e);
  }
}

export function removeMusic() {
  if (!get().show.audio) return;
  edit('Remove music', (d) => {
    if (d.music && d.audio) d.music.offsetMs = d.audio.offsetMs;
    d.audio = null;
  });
}

/** Sets where beat 1 (show time 0) falls in the music file, in ms. */
export function setMusicOffset(ms: number, done?: () => void) {
  if (!get().show.audio || !Number.isFinite(ms)) return;
  changeTiming({
    label: 'Align music',
    recipe: (d) => {
      if (d.audio) d.audio.offsetMs = Math.round(ms);
    },
    done,
  });
}

/** Makes the music at the playhead the downbeat of measure 1, then moves the playhead there. */
export function setBeatOneAtPlayhead() {
  const { show, playheadMs, playing } = get();
  if (!show.audio) return;
  const audioMs = playheadMs + show.audio.offsetMs;
  if (playing) setPlaying(false);
  setMusicOffset(audioMs, () => {
    seekMs(0);
    toast(`Measure 1 now starts ${(audioMs / 1000).toFixed(2)} s into the music`);
  });
}

/** Extends or trims the show to the end of the music, rounded up to a whole measure. */
export function fitLengthToMusic(musicMs: number) {
  const { show } = get();
  if (!show.audio) return;
  const t = tm();
  const endBeat = t.msToBeat(Math.max(0, musicMs - show.audio.offsetMs));
  const pos = t.position(endBeat);
  const lengthBeats = Math.max(
    1,
    Math.min(99999, pos.count > 1 + 1e-6 ? t.beatOf(pos.measure + 1) : t.beatOf(pos.measure)),
  );
  if (Math.abs(lengthBeats - show.lengthBeats) < 1e-6) return toast('The show already ends with the music');
  edit('Fit show to music', (d) => {
    d.lengthBeats = lengthBeats;
  });
  toast(`The show is now ${t.position(lengthBeats).measure - 1} measures`);
}

/** Sets the tempo of the tempo-map segment at a beat. */
export function setTempoAt(beat: number, bpm: number) {
  const v = Math.round(bpm * 10) / 10;
  if (!(v >= 20 && v <= 400)) return;
  const segs = get().show.tempo;
  let idx = 0;
  segs.forEach((s, i) => {
    if (beat >= s.startBeat) idx = i;
  });
  changeTiming({
    label: 'Change tempo',
    recipe: (d) => {
      d.tempo[idx]!.bpm = v;
    },
    done: () => toast(`Tempo from measure ${tm().position(segs[idx]!.startBeat).measure} set to ${v}`),
  });
}
