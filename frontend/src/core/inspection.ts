import { exportReadiness, type CompileResult } from './compile';
import { EFFECTS } from './effects';
import { CUE_SLOTS, type CueSlot, type Performer, type Show } from './model';
import { activeClip, buildFrameContext } from './render';
import { tempoMapOf } from './tempo';

export interface InspectionContext {
  playheadMs: number;
  selection: { trackId: string | null; clipIds: readonly string[] };
  selectedPerformerIds?: readonly string[];
  cue?: CueSlot;
}

// Project labels, imported IDs and even diagnostic prose can contain names.
// Only the trusted local dialog needs them. Summary results are built from an allowlist.
export function inspectShow(
  show: Show,
  result: CompileResult,
  context: InspectionContext,
  scope: 'summary' | 'local' = 'summary',
) {
  const local = scope === 'local';
  const tm = tempoMapOf(show.tempo);
  const check = exportReadiness(result);
  const byProp = new Map<number, Performer | null>();
  let unassigned = 0;
  for (const p of show.performers) {
    // Count a conflicting prop once, without picking a winner for it.
    if (p.propId == null) unassigned++;
    else byProp.set(p.propId, byProp.has(p.propId) ? null : p);
  }
  const selected = new Set(context.selectedPerformerIds);
  const performerIds = show.performers.filter((p) => selected.has(p.id)).map((p) => p.id);
  const cues = CUE_SLOTS.map((slot, i) => {
    const mark = show.marks.find((m) => m.id === show.cues[slot]);
    return { slot, timeMs: result.wire.cues[i] ?? null, label: local ? mark?.label : undefined };
  });
  const { cue } = context;
  const mark = cue && show.marks.find((m) => m.id === show.cues[cue]);
  // Sample the editor at the exact beat. Export cue times are rounded to milliseconds.
  const at = cue ? (mark ? tm.beatToMs(mark.beat) : null) : context.playheadMs;
  function focus(timeMs: number) {
    const frame = buildFrameContext(show, tm, timeMs);
    const profiles = new Set(show.profiles.map((p) => p.id));
    const counts = new Map<string, number>();
    function previewName(performer: Performer | null) {
      if (!performer) return 'Conflicting assignments';
      if (!performer.profileId || !profiles.has(performer.profileId)) return 'Missing profile';
      const clip = activeClip(frame, performer.id);
      if (!clip) return 'No clip';
      if (clip.segments) return 'Split strip';
      // A custom effect's own name is project content, so the summary leaves it out.
      return Object.hasOwn(EFFECTS, clip.effect) ? EFFECTS[clip.effect]!.name : 'Unknown effect';
    }
    for (const performer of byProp.values()) {
      const name = previewName(performer);
      counts.set(name, (counts.get(name) ?? 0) + 1);
    }
    const beat = tm.msToBeat(timeMs);
    return {
      timeMs: Math.round(timeMs),
      beat,
      position: tm.position(beat),
      effects: Array.from(counts, ([name, props]) => ({ name, props })),
    };
  }
  return {
    name: local ? show.name : undefined,
    durationMs: Math.round(tm.beatToMs(show.lengthBeats)),
    props: byProp.size,
    performers: show.performers.length,
    unassigned,
    groups: show.groups.length,
    trios: show.groups.filter((group) => group.performerIds.length === 3).length,
    tracks: show.tracks.length,
    clips: show.clips.length,
    playheadMs: context.playheadMs,
    selection: {
      clipCount: context.selection.clipIds.length,
      performerCount: performerIds.length,
      performerIds: local ? performerIds : undefined,
      trackId: local ? context.selection.trackId : undefined,
      clipIds: local ? [...context.selection.clipIds] : undefined,
    },
    cues,
    focus: at == null ? null : focus(at),
    readiness: {
      ...check,
      issues: check.issues.map(({ code, severity, message }) => ({
        code,
        severity,
        message: local ? message : undefined,
      })),
    },
  };
}
