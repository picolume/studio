import { clockMs } from './layers';
import type { Clip, SequenceStep, StripSegment } from './model';
import type { TempoMap } from './tempo';

/**
 * A part of a split strip can move on to other looks while the rest of its clip
 * carries on. Each look runs from its own start, so changing one part never
 * restarts another.
 */
/** Looks one part can change to within a clip. */
export const MAX_CHANGES = 32;
type Look = Pick<StripSegment, 'effect' | 'params' | 'keys' | 'custom' | 'saved'>;
export interface Phase {
  look: Look;
  /** 0 is the look the clip starts with. After that, one more than its place in the part's later looks. */
  index: number;
  startMs: number;
  endMs: number;
}
interface Span {
  startMs: number;
  endMs: number;
}
/** In time order. Looks that would start after the clip ends are left out. */
export function partPhases(part: StripSegment, clip: Pick<Clip, 'start'>, span: Span, tm: TempoMap): Phase[] {
  const first = { look: part, index: 0, ...span };
  if (!part.later) return [first];
  const phases: Phase[] = [first];
  const starts = part.later
    .map((look, i) => ({ look, index: i + 1, startMs: span.startMs + clockMs(look.at, clip.start, tm) }))
    .filter((p) => p.startMs < span.endMs - 1e-6)
    .sort((a, b) => a.startMs - b.startMs);
  for (const next of starts) {
    phases.at(-1)!.endMs = next.startMs;
    phases.push({ ...next, endMs: span.endMs });
  }
  return phases;
}
/** The look playing now. A blend can ask after the clip has ended, when the last look keeps moving. */
export function phaseAt(part: StripSegment, clip: Pick<Clip, 'start'>, span: Span, tm: TempoMap, ms: number) {
  const phases = partPhases(part, clip, span, tm);
  let i = phases.length - 1;
  while (i > 0 && ms < phases[i]!.startMs - 1e-6) i--;
  return phases[i]!;
}
export const clipSpan = (clip: Pick<Clip, 'start' | 'length'>, tm: TempoMap): Span => ({
  startMs: tm.beatToMs(clip.start),
  endMs: tm.beatToMs(clip.start + clip.length),
});
/** Every look under the layers of a step, including the ones that parts change to. */
export const looksIn = (step: SequenceStep): Look[] =>
  step.segments ? step.segments.flatMap((p) => [p, ...(p.later ?? [])]) : [step];
