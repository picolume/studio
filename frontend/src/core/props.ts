import type { HardwareProfile, PropDesign, RoutePoint, SequenceStep } from './model';
import { paramsFor } from './effects';
import { profileSchema } from './schema';

export const partColors = ['#47d5ff', '#ba8aff', '#ffbc64', '#50edaf', '#ff789e', '#7a9eff'];
const path = (...pairs: number[][]): RoutePoint[] => pairs.map(([x, y]) => ({ x: x!, y: y! }));
function radial(n: number, inner = 1) {
  return Array.from({ length: n + 1 }, (_, i) => {
    const angle = ((i % n) * Math.PI * 2) / n,
      r = 135 * (i % 2 ? inner : 1);
    return { x: Math.round(240 + Math.sin(angle) * r), y: Math.round(160 - Math.cos(angle) * r) };
  });
}
export const routes = {
  Staff: path([240, 290], [240, 30]),
  Flag: path([110, 290], [110, 40], [370, 40], [370, 175], [110, 175]),
  Arch: path(
    [80, 285],
    [80, 165],
    [92, 117],
    [125, 72],
    [176, 41],
    [240, 30],
    [304, 41],
    [355, 72],
    [388, 117],
    [400, 165],
    [400, 285],
  ),
  Ring: radial(32),
  Star: radial(10, 0.46),
  Wings: path(
    [240, 245],
    [56, 145],
    [32, 43],
    [175, 84],
    [240, 163],
    [305, 84],
    [448, 43],
    [424, 145],
    [240, 245],
  ),
};

export function routeLength(points: RoutePoint[]) {
  let length = 0;
  return points.map((p, i) => {
    if (i) length += Math.hypot(p.x - points[i - 1]!.x, p.y - points[i - 1]!.y);
    return length;
  });
}

// Sample by physical distance, independent of how many corners the user drew.
export function ledPositions(points: RoutePoint[], count: number) {
  if (!points.length) return [];
  const lengths = routeLength(points);
  const total = lengths.at(-1)!;
  const closed =
    points.length > 2 && !Math.hypot(points[0]!.x - points.at(-1)!.x, points[0]!.y - points.at(-1)!.y);
  let j = 1;
  return Array.from({ length: count }, (_, i) => {
    const d = (total * i) / Math.max(1, closed ? count : count - 1);
    while (j < points.length - 1 && lengths[j]! < d) j++;
    const a = points[j - 1]!,
      b = points[j] ?? a;
    const t = (d - lengths[j - 1]!) / (lengths[j]! - lengths[j - 1]! || 1);
    return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
  });
}

export function resizeParts(parts: PropDesign['parts'], count: number) {
  if (count < parts.length) throw Error('Merge parts first. Each part needs at least one LED.');
  const old = parts.reduce((sum, p) => sum + p.leds, 0);
  let cursor = 0,
    used = 0;
  return parts.map((p, i) => {
    cursor += p.leds;
    const end = Math.max(used + 1, Math.min(count - parts.length + i + 1, Math.round((cursor * count) / old)));
    const leds = end - used;
    used = end;
    return { ...p, leds };
  });
}

export function profileSteps(parts: PropDesign['parts']): SequenceStep[] {
  return ['solid', 'chase', 'breathe'].map((effect, i) => {
    const length = [2, 4, 2][i]!;
    const settings = (index: number) => ({
      effect,
      params: paramsFor(effect, { color: partColors[index % partColors.length]! }),
    });
    if (parts.length === 1) return { length, ...settings(0) };
    return {
      length,
      effect: 'segments',
      params: {},
      segments: parts.map((part, j) => ({ ...part, ...settings(j) })),
    };
  });
}

export function readProfiles(raw: string | null): HardwareProfile[] {
  if (!raw) return [];
  const data: unknown = JSON.parse(raw);
  return profileSchema.array().parse(data);
}
export const libraryKey = 'PicoLume.propProfiles.1';
