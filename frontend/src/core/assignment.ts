import type { Clip, HardwareProfile, Id, Performer, PropDesign, RoutePoint, Show } from './model';
import { profileLights } from './props';
import { customDirectional } from './customEffect';
import { stripLength } from './segments';

/**
 * Compares a show before and after a hardware change. Clips and saved sequences
 * own their part layouts, so a different build never resizes them. This lists
 * what the change leaves behind before anybody accepts it.
 */
export interface AssignmentReview {
  builds: BuildChange[];
  clips: AffectedClips[];
  /** Saved sequences sized for a build these props no longer have. */
  saved: { id: Id; name: string; leds: number }[];
  /** Performers whose hardware is exactly as it was. */
  unchanged: number;
  needed: boolean;
}
export interface BuildChange {
  from: HardwareProfile | null;
  to: HardwareProfile | null;
  performerIds: Id[];
  direction: Direction;
}
export type Direction = 'same' | 'reversed' | 'unknown';
export interface AffectedClips {
  /**
   * size: split for another LED count, so the show cannot export.
   * parts: the count fits, but the named parts sit elsewhere on the new build.
   * direction: plays, starting from the opposite end of the prop.
   */
  kind: 'size' | 'parts' | 'direction';
  trackId: Id;
  clipIds: Id[];
  /** The LEDs a split clip was made for. Null covers the whole strip. */
  leds: number | null;
  parts: string[];
  start: number;
  end: number;
  /** The props on this track with the problem. */
  performerIds: Id[];
  /** Every prop on the track. Unlisted ones still match or were already different. */
  targets: number;
}

/** Whole-strip effects with a visible direction or starting end. */
const directional = new Set(['chase', 'wipe', 'scanner', 'meteor', 'rainbow', 'rainbowHold']);
const SAMPLES = 32;

/** Resamples a build at even steps along its strip, ignoring where and how large it was drawn. */
function outline(profile: HardwareProfile): (RoutePoint | null)[] | null {
  if (!profile.design) return null;
  const lights = profileLights(profile.design, profile.ledCount);
  const known = lights.filter((p) => p !== null);
  if (known.length < 2) return null;
  const xs = known.map((p) => p.x),
    ys = known.map((p) => p.y);
  const [left, right, top, bottom] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const size = Math.max(right - left, bottom - top);
  if (!size) return null;
  return Array.from({ length: SAMPLES }, (_, i) => {
    const p = lights[Math.round((i * (lights.length - 1)) / (SAMPLES - 1))];
    return p ? { x: (p.x - (left + right) / 2) / size, y: (p.y - (top + bottom) / 2) / size } : null;
  });
}

/** Whether LED 1 moved to the other end. Unknown when a drawing is missing or the shapes differ. */
export function compareDirection(from: HardwareProfile | null, to: HardwareProfile | null): Direction {
  const a = from && outline(from),
    b = to && outline(to);
  if (!a || !b) return 'unknown';
  const gap = (other: (RoutePoint | null)[]) => {
    const gaps = a.flatMap((p, i) => {
      const q = other[i];
      return p && q ? [Math.hypot(p.x - q.x, p.y - q.y)] : [];
    });
    return gaps.length < SAMPLES / 4 ? Infinity : gaps.reduce((sum, v) => sum + v, 0) / gaps.length;
  };
  const forward = gap(b),
    backward = gap([...b].reverse());
  const close = 0.25;
  if (backward < close && backward < forward / 2) return 'reversed';
  return forward < close ? 'same' : 'unknown';
}

const layout = (parts: PropDesign['parts'] | undefined) =>
  JSON.stringify(parts?.map((p) => [p.name.trim().toLowerCase(), p.leds]) ?? []);

function sameBuild(a: HardwareProfile | null, b: HardwareProfile | null) {
  if (a === b) return true;
  if (!a || !b) return false;
  // Names do not affect the hardware.
  return JSON.stringify({ ...a, name: '' }) === JSON.stringify({ ...b, name: '' });
}

export function reviewAssignment(before: Show, after: Show): AssignmentReview {
  const find = (show: Show, p: Performer | undefined) => show.profiles.find((h) => h.id === p?.profileId) ?? null;
  const previous = new Map(before.performers.map((p) => [p.id, p]));
  const changes = new Map<Id, BuildChange>();
  const builds: BuildChange[] = [];
  for (const p of after.performers) {
    const old = previous.get(p.id);
    const from = find(before, old),
      to = find(after, p);
    if (!old || sameBuild(from, to)) continue;
    let change = builds.find((b) => b.from === from && b.to === to);
    if (!change) builds.push((change = { from, to, performerIds: [], direction: compareDirection(from, to) }));
    change.performerIds.push(p.id);
    changes.set(p.id, change);
  }

  const people = new Map(after.performers.map((p) => [p.id, p]));
  const clips: AffectedClips[] = [];
  for (const track of after.tracks) {
    // The same props the compiler targets.
    const targets = (after.groups.find((g) => g.id === track.groupId)?.performerIds ?? []).filter(
      (id) => people.get(id)?.propId != null,
    );
    const changed = targets.filter((id) => changes.has(id));
    if (!changed.length) continue;
    const found = new Map<string, AffectedClips>();
    const add = (clip: Clip, kind: AffectedClips['kind'], performerIds: Id[]) => {
      if (!performerIds.length) return;
      const parts = clip.segments?.map(({ name, leds }) => ({ name, leds }));
      const key = kind + layout(parts);
      const end = clip.start + clip.length;
      const entry = found.get(key);
      if (entry) {
        entry.clipIds.push(clip.id);
        entry.start = Math.min(entry.start, clip.start);
        entry.end = Math.max(entry.end, end);
      } else
        found.set(key, {
          kind,
          trackId: track.id,
          clipIds: [clip.id],
          leds: clip.segments ? stripLength(clip.segments) : null,
          parts: parts?.map((p) => p.name) ?? [],
          start: clip.start,
          end,
          performerIds,
          targets: targets.length,
        });
    };
    for (const clip of after.clips) {
      if (clip.trackId !== track.id) continue;
      const reversed = (id: Id) => changes.get(id)!.direction === 'reversed';
      if (!clip.segments) {
        if (clip.custom ? customDirectional(clip.custom) : directional.has(clip.effect))
          add(clip, 'direction', changed.filter(reversed));
        continue;
      }
      const leds = stripLength(clip.segments);
      const fits = (id: Id) => changes.get(id)!.to?.ledCount === leds;
      add(
        clip,
        'size',
        changed.filter((id) => !fits(id)),
      );
      const own = layout(clip.segments);
      add(
        clip,
        'parts',
        changed.filter((id) => {
          const { from, to } = changes.get(id)!;
          const parts = to?.design?.parts;
          return (
            fits(id) &&
            (parts?.length ?? 0) > 1 &&
            layout(parts) !== own &&
            layout(parts) !== layout(from?.design?.parts)
          );
        }),
      );
      add(
        clip,
        'direction',
        changed.filter((id) => fits(id) && reversed(id)),
      );
    }
    clips.push(...found.values());
  }
  const order = { size: 0, parts: 1, direction: 2 };
  clips.sort((a, b) => order[a.kind] - order[b.kind]);

  const lost = new Set(
    builds.flatMap((b) => (b.from && b.from.ledCount !== b.to?.ledCount ? [b.from.ledCount] : [])),
  );
  const saved = (after.sequences ?? []).flatMap((s) => {
    const parts = s.steps.find((step) => step.segments)?.segments;
    const leds = parts && stripLength(parts);
    return leds !== undefined && lost.has(leds) ? [{ id: s.id, name: s.name, leds }] : [];
  });
  return {
    builds,
    clips,
    saved,
    unchanged: after.performers.length - changes.size,
    needed: !!clips.length || !!saved.length || builds.some((b) => b.direction === 'reversed'),
  };
}
