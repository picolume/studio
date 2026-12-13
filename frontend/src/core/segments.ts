import type { SequenceStep, StripSegment } from './model';
import { paramsFor } from './effects';

export const stripLength = (parts: StripSegment[]) => parts.reduce((sum, p) => sum + p.leds, 0);

// Layout edits apply to all steps. Individual effects always stay local to one step.
export function splitSegment(steps: SequenceStep[], index: number, leds: number) {
  return steps.map((s): SequenceStep => {
    const parts = s.segments?.slice() ?? [
      { name: 'Part 1', leds, effect: s.effect, params: s.params, keys: s.keys },
    ];
    const p = parts[index]!;
    if (p.leds < 2) return s;
    const left = Math.floor(p.leds / 2);
    let n = parts.length + 1;
    while (parts.some((part) => part.name === 'Part ' + n)) n++;
    parts.splice(
      index,
      1,
      { ...p, leds: left },
      { ...p, leds: p.leds - left, name: 'Part ' + n, params: { ...p.params } },
    );
    return { length: s.length, effect: 'segments', params: {}, segments: parts };
  });
}

export function moveBoundary(steps: SequenceStep[], index: number, end: number) {
  return steps.map((s) => {
    const parts = s.segments!.slice();
    const left = parts[index]!,
      right = parts[index + 1]!;
    const before = stripLength(parts.slice(0, index));
    const total = left.leds + right.leds;
    const leds = Math.max(1, Math.min(total - 1, Math.round(end) - before));
    parts[index] = { ...left, leds };
    parts[index + 1] = { ...right, leds: total - leds };
    return { ...s, segments: parts };
  });
}

export function mergeSegment(steps: SequenceStep[], index: number) {
  return steps.map((s): SequenceStep => {
    const parts = s.segments!.slice();
    const keep = parts[index]!;
    if (parts.length === 2)
      return { length: s.length, effect: keep.effect, keys: keep.keys, params: { ...keep.params } };
    const neighbor = index === parts.length - 1 ? index - 1 : index + 1;
    parts.splice(Math.min(index, neighbor), 2, { ...keep, leds: keep.leds + parts[neighbor]!.leds });
    return { ...s, segments: parts };
  });
}

export function forPart(step: SequenceStep, index: number): SequenceStep {
  const part = step.segments?.[index];
  return part ? { effect: part.effect, params: part.params, length: step.length, keys: part.keys } : step;
}

export function withPart(step: SequenceStep, index: number, next: SequenceStep): SequenceStep {
  if (!step.segments) return next;
  return {
    ...step,
    length: next.length,
    segments: step.segments.map((p, i) =>
      i === index ? { ...p, effect: next.effect, params: next.params, keys: next.keys } : p,
    ),
  };
}

export function staffSteps(leds: number): SequenceStep[] {
  const cap = Math.max(1, Math.round(leds / 5));
  const steps = [
    ['sparkle', 'wipe', 'breathe'],
    ['meteor', 'energy', 'chase'],
    ['solid', 'sparkle', 'solid'],
  ].map((row, i) => ({
    length: i === 0 ? 4 : 2,
    effect: 'segments',
    params: {},
    segments: row.map((effect, j) => ({
      name: ['Tip', 'Shaft', 'Base'][j]!,
      leds: j === 1 ? leds - 2 * cap : cap,
      effect,
      params: paramsFor(effect, { color: ['#ffdf58', '#38ceff', '#af80ff'][j]! }),
    })),
  }));
  return steps;
}
