import type { HardwareProfile, SequenceStep, Show } from './model';
import { lightPlaces } from './layers';
import { paramsFor } from './effects';
import { profileSteps, resizeParts } from './props';

export function targetProfile(show: Show, trackId: string) {
  const groupId = show.tracks.find((t) => t.id === trackId)?.groupId;
  return groupProfile(show, groupId);
}

export function groupProfile(show: Show, groupId: string | undefined) {
  const group = show.groups.find((g) => g.id === groupId);
  const performer = show.performers.find((p) => p.propId && group?.performerIds.includes(p.id));
  return show.profiles.find((p) => p.id === performer?.profileId);
}

export const partTemplates = [
  { count: 2, label: 'Mirrored chase' },
  { count: 3, label: 'Mixed effects' },
  { count: 4, label: 'Alternating colors' },
] as const;
export type PartCount = (typeof partTemplates)[number]['count'];
export type StartLayout = 'strip' | 'profile' | 'template';

export function defaultLayout(profile?: HardwareProfile): StartLayout {
  return (profile?.design?.parts.length ?? 0) > 1 ? 'profile' : 'strip';
}

export function templateSteps(leds: number, count: PartCount): SequenceStep[] {
  const parts = resizeParts(
    Array.from({ length: count }, (_, i) => ({ name: 'Part ' + (i + 1), leds: 1 })),
    leds,
  );
  const effects =
    count === 3
      ? [
          ['sparkle', 'wipe', 'breathe'],
          ['meteor', 'energy', 'chase'],
          ['solid', 'sparkle', 'solid'],
        ]
      : undefined;
  return [4, 2, 2].map((length, i) => ({
    length,
    effect: 'segments',
    params: {},
    segments: parts.map((p, j) => {
      const effect = effects?.[i]?.[j] ?? (count === 2 ? 'chase' : 'solid');
      const color = count === 3 ? ['#ffdf58', '#38ceff', '#af80ff'][j]! : ['#38ceff', '#ff789e'][(i + j) % 2]!;
      const params = paramsFor(effect, { color });
      if (count === 2) params.reverse = (i + j) % 2 === 1;
      return { ...p, effect, params };
    }),
  }));
}

/** Parts the prop always keeps dark start out black. */
function darkParts(steps: SequenceStep[], { dark }: HardwareProfile) {
  if (!dark) return steps;
  const off = lightPlaces(dark);
  return steps.map((step) => {
    let from = 0;
    return {
      ...step,
      segments: step.segments?.map((p) => {
        const first = from;
        from += p.leds;
        for (let i = first; i < from; i++) if (!off.has(i)) return p;
        return { ...p, effect: 'solid', params: { color: '#000000' } };
      }),
    };
  });
}

export function startingSteps(
  profile: HardwareProfile | undefined,
  layout: StartLayout,
  count: PartCount,
): SequenceStep[] {
  if (layout === 'profile' && profile?.design) return darkParts(profileSteps(profile.design.parts), profile);
  if (layout === 'template') return templateSteps(profile?.ledCount ?? 164, count);
  return [
    { effect: 'wipe', length: 4, params: paramsFor('wipe', { color: '#38ceff' }) },
    { effect: 'meteor', length: 2, params: paramsFor('meteor', { color: '#af80ff', reverse: true }) },
    { effect: 'sparkle', length: 2, params: paramsFor('sparkle') },
  ];
}
