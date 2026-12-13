import { describe, expect, it } from 'vitest';
import { defaultLayout, partTemplates, startingSteps, targetProfile, templateSteps } from './sequenceStart';
import { openingShow, designerShow } from './studio';
import { stripLength } from './segments';
import { showSchema } from './schema';

describe('New sequence', () => {
  it('starts with the whole strip when the track has no named parts', () => {
    const show = openingShow();
    const profile = targetProfile(show, show.tracks[0]!.id);
    expect(defaultLayout(profile)).toBe('strip');
    expect(defaultLayout(undefined)).toBe('strip');
    expect(startingSteps(profile, 'strip', 2).every((s) => !s.segments)).toBe(true);
    expect(targetProfile(show, 'missing')).toBeUndefined();
  });
  it('uses the selected profile and preserves its names and uneven boundaries independently', () => {
    const show = designerShow();
    const profile = targetProfile(show, show.tracks[0]!.id)!;
    expect(defaultLayout(profile)).toBe('profile');
    const steps = startingSteps(profile, 'profile', 2);
    for (const step of steps)
      expect(step.segments!.map(({ name, leds }) => ({ name, leds }))).toEqual(profile.design!.parts);
    steps[0]!.segments![0]!.name = 'Changed';
    expect(profile.design!.parts[0]!.name).toBe('Left wing');
    expect(startingSteps(profile, 'strip', 2)[0]!.segments).toBeUndefined();
  });
  it.each(partTemplates)('creates $count numbered parts covering every LED for $label', ({ count }) => {
    const show = openingShow();
    const profile = show.profiles[0]!;
    profile.ledCount = 167;
    const steps = startingSteps(profile, 'template', count);
    for (const step of steps) {
      const parts = step.segments!;
      expect(stripLength(parts)).toBe(167);
      expect(parts.map((p) => p.name)).toEqual(Array.from({ length: count }, (_, i) => 'Part ' + (i + 1)));
      expect(parts.every((p) => Math.abs(p.leds - 167 / count) < 1)).toBe(true);
    }
    show.sequences = [{ id: 'test', name: 'Sample', steps }];
    expect(showSchema.safeParse(show).success).toBe(true);
    expect(() => templateSteps(count - 1, count)).toThrow();
  });
});
