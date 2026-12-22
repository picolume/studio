import { produce } from 'immer';
import { describe, expect, it } from 'vitest';
import { compareDirection, reviewAssignment } from './assignment';
import { showBinary } from './binary';
import { compileShow } from './compile';
import { emptyInstallation } from './installation';
import { arch, inches, strip } from './examples.fixture';
import type { HardwareProfile, PlanDrawing, Show } from './model';
import { planProfile } from './plans';
import { profileLights, routes } from './props';
import { addProfile, deleteProfile, setProfile } from './roster';
import { designerShow, openingShow } from './studio';

const trio = ['P01', 'P02', 'P03'];
const idsOf = (show: Show, labels: string[]) =>
  show.performers.filter((p) => labels.includes(p.label)).map((p) => p.id);
const labels = (show: Show, ids: string[]) => ids.map((id) => show.performers.find((p) => p.id === id)!.label);
/** Assigns a new build to the first trio only. */
const assign = (show: Show, build: HardwareProfile) =>
  produce(show, (d) => {
    addProfile(d, build.id, build);
    setProfile(d, idsOf(show, trio), build.id);
  });
const wings = (patch: Partial<HardwareProfile> = {}): HardwareProfile => ({
  ...structuredClone(designerShow().profiles[0]!),
  id: 'new',
  name: 'New wings',
  ...patch,
});
const reversedWings = () => {
  const design = structuredClone(designerShow().profiles[0]!.design!);
  return wings({ design: { ...design, points: design.points.reverse() } });
};
const mapped = (drawing: PlanDrawing, installation = emptyInstallation()) =>
  planProfile(
    {
      id: 'plan',
      name: 'Arch',
      drawing,
      installation,
      selections: [],
      ledCount: 48,
      ledType: 0,
      colorOrder: 0,
      brightnessCap: 255,
      parts: [{ name: 'Strip', leds: 48 }],
    },
    'arch',
  );

describe('reviewing a hardware change', () => {
  it('lists the clips, props and saved sequences a shorter build leaves unresolved', () => {
    const show = designerShow();
    const after = assign(
      show,
      wings({ ledCount: 48, design: { points: routes.Arch, parts: [{ name: 'Strip', leds: 48 }] } }),
    );
    const review = reviewAssignment(show, after);
    expect(review.needed).toBe(true);
    expect(review.unchanged).toBe(15);
    expect(review.builds.map((b) => [b.from!.ledCount, b.to!.ledCount, labels(show, b.performerIds)])).toEqual([
      [164, 48, trio],
    ]);
    const [size, ...others] = review.clips;
    expect(others).toEqual([]);
    expect(size).toMatchObject({ kind: 'size', leds: 164, targets: 18, start: 0, end: 16 });
    expect(size!.parts).toEqual(['Left wing', 'Center', 'Right wing']);
    expect(labels(show, size!.performerIds)).toEqual(trio);
    expect(review.saved.map((s) => [s.name, s.leds])).toEqual([['Prism flight', 164]]);
    // Exactly the clips and props the compiler rejects.
    const blocked = compileShow(after).diagnostics.filter((d) => d.code === 'segment-size');
    expect([...size!.clipIds].sort()).toEqual(blocked.flatMap((d) => d.clipIds!).sort());
    expect(blocked[0]!.performerIds).toEqual(size!.performerIds);
  });

  it('finds a reversed build that export has no complaint about', () => {
    const show = designerShow();
    const after = assign(show, reversedWings());
    const review = reviewAssignment(show, after);
    expect(compileShow(after).diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
    expect(review.builds[0]!.direction).toBe('reversed');
    expect(review.clips.every((c) => c.kind === 'direction')).toBe(true);
    // Split clips always, whole-strip clips only where a direction is visible.
    const listed = new Set(review.clips.flatMap((c) => c.clipIds));
    for (const c of show.clips)
      expect(listed.has(c.id), c.effect).toBe(
        show.tracks[0]!.id === c.trackId &&
          (!!c.segments || ['chase', 'wipe', 'scanner', 'meteor', 'rainbow'].includes(c.effect)),
      );
    expect(review.saved).toEqual([]);
  });

  it('reports parts that sit elsewhere when only the count matches', () => {
    const show = designerShow();
    const parts = [
      { name: 'Left wing', leds: 60 },
      { name: 'Center', leds: 44 },
      { name: 'Right wing', leds: 60 },
    ];
    const review = reviewAssignment(show, assign(show, wings({ design: { points: routes.Wings, parts } })));
    expect(review.builds[0]!.direction).toBe('same');
    expect(review.clips.map((c) => [c.kind, c.clipIds.length])).toEqual([['parts', 6]]);
  });

  it('stays quiet when a change leaves nothing behind', () => {
    const show = designerShow();
    expect(reviewAssignment(show, show)).toMatchObject({ needed: false, builds: [], unchanged: 18 });
    const twin = reviewAssignment(show, assign(show, wings()));
    expect(twin.needed).toBe(false);
    expect(twin.builds).toHaveLength(1);
    // Whole-strip clips adapt to any count.
    const plain = openingShow();
    expect(reviewAssignment(plain, assign(plain, wings({ ledCount: 48, design: undefined }))).needed).toBe(false);
    // A clip that was already broken is not blamed on an unrelated prop.
    const broken = assign(show, wings({ ledCount: 48, design: undefined }));
    const other = produce(broken, (d) => {
      addProfile(d, 'twin', wings({ id: 'twin', name: 'Twin' }));
      setProfile(d, idsOf(show, ['P10']), 'twin');
    });
    expect(reviewAssignment(broken, other).needed).toBe(false);
  });

  it('covers editing a shared build and removing hardware', () => {
    const show = designerShow();
    const shared = produce(show, (d) => {
      d.profiles[0]!.ledCount = 100;
      d.profiles[0]!.design = undefined;
    });
    const review = reviewAssignment(show, shared);
    expect(review.unchanged).toBe(0);
    expect(review.clips[0]!.performerIds).toHaveLength(18);
    const gone = reviewAssignment(
      show,
      produce(show, (d) => deleteProfile(d, 'std')),
    );
    expect(gone.builds[0]!.to).toBeNull();
    expect(gone.clips[0]).toMatchObject({ kind: 'size', targets: 18 });
  });

  it('leaves the original show and its receiver bytes alone', () => {
    const show = designerShow();
    const before = structuredClone(show),
      bytes = showBinary(compileShow(show).wire);
    reviewAssignment(show, assign(show, reversedWings()));
    expect(show).toEqual(before);
    expect(showBinary(compileShow(show).wire)).toEqual(bytes);
  });
});

describe('comparing direction', () => {
  const build = (points: HardwareProfile['design'], ledCount = 164): HardwareProfile =>
    wings({ ledCount, design: points });
  const route = (name: keyof typeof routes, reverse = false) => ({
    points: reverse ? [...routes[name]].reverse() : routes[name],
    parts: [],
  });
  it.each(['Staff', 'Flag', 'Arch', 'Ring', 'Star', 'Wings'] as const)(
    'tells a reversed %s from a shorter one',
    (name) => {
      const original = build(route(name));
      expect(compareDirection(original, build(route(name), 20))).toBe('same');
      expect(compareDirection(original, build(route(name, true)))).toBe('reversed');
      expect(compareDirection(original, build(route(name, true), 20))).toBe('reversed');
    },
  );
  it('does not guess without a drawing or between different shapes', () => {
    expect(compareDirection(build(route('Staff')), build(undefined))).toBe('unknown');
    expect(compareDirection(null, build(route('Staff')))).toBe('unknown');
    expect(compareDirection(build(route('Ring')), build(route('Staff')))).toBe('unknown');
  });
  it('compares mapped lights, not only the outline', () => {
    const drawing = inches(arch());
    const forward = mapped(drawing, strip({ leds: 48 }));
    const flipped = structuredClone(forward);
    flipped.design!.lights!.reverse();
    expect(profileLights(flipped.design!, 48)[0]).toEqual(profileLights(forward.design!, 48)[47]);
    expect(compareDirection(forward, flipped)).toBe('reversed');
    // Lights nobody has placed are skipped.
    const partial = structuredClone(forward);
    partial.design!.lights!.fill(null, 0, 20);
    expect(compareDirection(partial, partial)).toBe('same');
  });
});
