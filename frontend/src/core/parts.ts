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

/** One picture of the whole strip, as a receiver stores it: every part with one shared start and end. */
export interface StripGroup {
  startMs: number;
  endMs: number;
  looks: Look[];
}
/** These look the same whenever they start. The random ones have no beat to lose. */
const steady = new Set(['solid', 'alternate', 'rainbowHold', 'sparkle', 'fire', 'glitch']);
const timeless = ({ effect, keys }: Look) => !keys && steady.has(effect);

/**
 * A receiver cannot change one part of a strip. It draws the first group in the
 * file that is playing, and a group has one start. So each time a part changes, a
 * further group repeats the whole strip. It keeps the start its moving parts
 * already had, and the group before it hides it until the change.
 *
 * Returns groups in file order, or the names of two parts that need different starts.
 */
export function stripGroups(clip: Clip, span: Span, tm: TempoMap): { groups: StripGroup[]; clash?: string[] } {
  // A clip after the end of a show that got shorter plays nothing.
  if (span.endMs <= span.startMs) return { groups: [] };
  const parts = clip.segments!.map((part) =>
    partPhases(part, clip, span, tm).map((p) => ({
      ...p,
      name: part.name,
      startMs: Math.round(p.startMs),
      endMs: Math.round(p.endMs),
    })),
  );
  const times = [...new Set(parts.flatMap((p) => p.flatMap((v) => [v.startMs, v.endMs])))].sort((a, b) => a - b);
  const groups: (StripGroup & { from: number; to: number; names: string[] })[] = [];
  for (let i = 1; i < times.length; i++) {
    const from = times[i - 1]!,
      to = times[i]!;
    const now = parts.map((p) => p.find((v) => v.startMs <= from && v.endMs >= to)!);
    let start: (typeof now)[number] | undefined, end: typeof start;
    for (const phase of now) {
      if (timeless(phase.look)) continue;
      if (start && start.startMs !== phase.startMs) return { groups: [], clash: [start.name, phase.name] };
      start ??= phase;
      // Keys and wipes are spread over the whole look, so they need its end too.
      if (!phase.look.keys && phase.look.effect !== 'wipe') continue;
      if (end && end.endMs !== phase.endMs) return { groups: [], clash: [end.name, phase.name] };
      end ??= phase;
    }
    groups.push({
      from,
      to,
      startMs: start?.startMs ?? from,
      endMs: end?.endMs ?? to,
      looks: now.map((p) => p.look),
      names: [start, end].flatMap((p) => (p ? [p.name] : [])),
    });
  }
  // Whatever shows while a longer group is waiting has to come before it.
  const order: typeof groups = [];
  const waiting = [...groups];
  while (waiting.length) {
    const i = waiting.findIndex((g) => waiting.every((o) => o === g || o.to <= g.startMs || o.from >= g.endMs));
    if (i < 0) return { groups: [], clash: [...new Set(waiting.flatMap((g) => g.names))].slice(0, 2) };
    order.push(...waiting.splice(i, 1));
  }
  return { groups: order.map(({ startMs, endMs, looks }) => ({ startMs, endMs, looks })) };
}
