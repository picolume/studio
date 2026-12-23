import type { Clip, LightSequence, SequenceStep, Show, Track } from './model';
import { compileShow, RECEIVER_MAX_EVENTS, keyCount } from './compile';
import { newId } from './ids';
import { laterPiece } from './layers';
import { looksIn } from './parts';
import { tempoMapOf, type TempoMap } from './tempo';

export function totalBeats(steps: SequenceStep[]) {
  return steps.reduce((n, step) => n + step.length, 0);
}

/** Keep both tails when a replacement falls entirely inside an existing clip. */
export function clearSpan(clips: Clip[], tracks: Track[], start: number, end: number, tm: TempoMap) {
  return clips.flatMap((c) => {
    const stop = c.start + c.length;
    if (!tracks.some((t) => t.id === c.trackId && !t.lock) || stop <= start || c.start >= end) return [c];
    const out = [];
    if (c.start < start) out.push({ ...c, length: start - c.start });
    if (stop > end) out.push({ ...laterPiece(c, end, tm), id: newId('clip') });
    return out;
  });
}

export function sequenceClips(steps: SequenceStep[], trackId: string, start: number, repeats = 1) {
  const clips: Clip[] = [];
  let cursor = start;
  for (let i = 0; i < repeats; i++) {
    for (const step of steps) {
      const copy = step.segments
        ? {
            segments: step.segments.map((p) => ({
              ...p,
              ...(p.keys ? { keys: p.keys.map((k) => ({ ...k })) } : {}),
              ...(p.custom ? { custom: structuredClone(p.custom) } : {}),
              ...(p.later ? { later: structuredClone(p.later) } : {}),
              params: { ...p.params },
            })),
          }
        : {};
      clips.push({
        ...step,
        ...copy,
        ...(step.keys ? { keys: step.keys.map((k) => ({ ...k })) } : {}),
        ...(step.custom ? { custom: structuredClone(step.custom) } : {}),
        ...(step.layers ? { layers: structuredClone(step.layers) } : {}),
        params: { ...step.params },
        trackId,
        id: newId('clip'),
        start: cursor,
      });
      cursor += step.length;
    }
  }
  return clips;
}

/**
 * Compute the complete change before offering to replace any existing clips.
 * A refusal with a `check` may quote the project.
 */
export function planSequence(show: Show, steps: SequenceStep[], trackId: string, start: number, repeats: number) {
  const track = show.tracks.find((t) => t.id === trackId);
  if (!track || track.lock) return { error: 'Choose an unlocked track.', code: 'locked_track' };
  if (!Number.isInteger(repeats) || repeats < 1 || !steps.length || repeats * steps.length > RECEIVER_MAX_EVENTS)
    return { error: 'Choose fewer repeats to fit the receiver event limit.', code: 'budget_exceeded' };
  if (steps.reduce((n, s) => n + looksIn(s).length, 0) * repeats > RECEIVER_MAX_EVENTS)
    return {
      error: 'Reduce the number of parts, steps or plays to fit the 512-event limit.',
      code: 'budget_exceeded',
    };
  const end = start + totalBeats(steps) * repeats;
  if (!Number.isFinite(end) || start < 0 || end > show.lengthBeats + 1e-9)
    return { error: 'This sequence runs past the end of the show. Move the playhead earlier or shorten it.' };

  const overlaps = show.clips.filter((c) => c.trackId === trackId && c.start < end && c.start + c.length > start);
  const added = sequenceClips(steps, trackId, start, repeats);
  const clips = [...clearSpan(show.clips, [track], start, end, tempoMapOf(show.tempo)), ...added];
  const { eventCount, eventsPerClip, diagnostics, wire } = compileShow({ ...show, clips });
  const keyError = diagnostics.find((d) => d.code === 'key-limit');
  if (keyError) return { error: keyError.message, code: 'budget_exceeded', check: keyError.code };
  const mismatch = diagnostics.find((d) => d.code === 'segment-size' && d.clipIds?.includes(added[0]!.id));
  if (mismatch) return { error: mismatch.message, check: mismatch.code };
  if (eventCount > RECEIVER_MAX_EVENTS)
    return {
      error: `This would exceed the ${RECEIVER_MAX_EVENTS}-event limit. Shorten the sequence or free up events.`,
      code: 'budget_exceeded',
    };
  // A preview-only step has no events, though its track may still have props.
  const preview = diagnostics.filter((d) => d.code === 'preview-only').flatMap((d) => d.clipIds ?? []);
  if (!added.some((c) => eventsPerClip[c.id] || preview.includes(c.id)))
    return { error: 'Choose a track with assigned props.' };
  return {
    clips,
    ids: added.map((c) => c.id),
    overlaps: overlaps.length,
    eventCount,
    keys: keyCount(wire.events),
    previewOnly: added.some((c) => preview.includes(c.id)),
    dark: diagnostics.find((d) => d.code === 'dark-lights' && added.some((c) => d.clipIds?.includes(c.id)))
      ?.message,
  };
}

export function saveSequence(show: Show, sequence: LightSequence) {
  const library = (show.sequences ??= []);
  const index = library.findIndex((s) => s.id === sequence.id);
  if (index < 0) library.push(sequence);
  else library[index] = sequence;
}
