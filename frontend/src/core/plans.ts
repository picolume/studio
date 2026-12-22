import { canvasFit, canvasRoute, drawnPieces, ledPositions, tracePiece } from './drawing';
import { mapInstallation, traceRuns, unresolvedMap, type Light, type LightMap } from './installation';
import { toRanges } from './layers';
import type { HardwareProfile, PlanDrawing, PropDesign, PropPlan, Show } from './model';

/**
 * A plan records a prop before its strip is installed. It lives beside the
 * hardware profiles and is never assigned or exported, so an unknown count
 * cannot reach a receiver as a guess.
 */
export function unresolvedPlan(plan: Omit<PropPlan, 'id' | 'name'>): string[] {
  const pieces = drawnPieces(plan.drawing);
  const missing: string[] = [];
  if (!pieces.length) missing.push('route');
  else if (plan.installation.runs.length) missing.push(...unresolvedMap(planLights(plan)));
  // One piece can stand in for one evenly spaced strip. More pieces need runs.
  else if (pieces.length > 1) missing.push('runs that connect the pieces');
  if (plan.ledCount === null) missing.push('LED count');
  if (plan.ledType === null) missing.push('LED type');
  if (plan.colorOrder === null) missing.push('color order');
  return missing;
}

export const planLights = (plan: Omit<PropPlan, 'id' | 'name'>) =>
  mapInstallation(plan.drawing, plan.installation, plan.ledCount);

/** Every known light. Without runs, one drawn piece stands in for one evenly spaced strip. */
export function stripLights(drawing: PlanDrawing, map: LightMap, ledCount: number | null): Light[] {
  if (map.runs.length) return map.lights;
  const [only, ...more] = drawnPieces(drawing);
  if (ledCount === null || !only || more.length) return [];
  return ledPositions(tracePiece(only), ledCount).map((point, i) => ({
    address: i + 1,
    run: '',
    dark: false,
    back: false,
    pinned: false,
    distance: null,
    section: null,
    corner: false,
    point,
  }));
}

/** The mapped position of every light, plus an outline within the profile's point limit. */
function mappedDesign(plan: PropPlan, ledCount: number): Pick<PropDesign, 'points' | 'lights'> {
  const route = traceRuns(plan.drawing, plan.installation);
  const fit = canvasFit(route);
  const keep = Math.min(128, route.length);
  const lights: PropDesign['lights'] = Array.from({ length: ledCount }, () => null);
  for (const l of planLights(plan).lights) lights[l.address - 1] = l.point && fit(l.point);
  return {
    points: Array.from({ length: keep }, (_, i) =>
      fit(route[Math.round((i * (route.length - 1)) / Math.max(1, keep - 1))]!),
    ),
    lights,
  };
}
/** Suggests one named part per run of lights, so dark and visible stretches start out separate. */
export function partsByRun(map: LightMap): PropDesign['parts'] {
  const used = new Set<string>();
  return map.runs
    .filter((r) => r.count)
    .map(({ run, count }) => {
      let name = run.name,
        n = 2;
      while (used.has(name.toLowerCase())) name = run.name.slice(0, 28) + ' ' + n++;
      used.add(name.toLowerCase());
      return { name, leds: count! };
    });
}

/** Copies a resolved plan into new hardware. The plan itself stays unchanged. */
export function planProfile(plan: PropPlan, id: string, name = plan.name): HardwareProfile {
  const { ledCount, ledType, colorOrder, brightnessCap } = plan;
  const missing = unresolvedPlan(plan);
  if (ledCount === null || ledType === null || colorOrder === null || missing.length)
    throw Error('Resolve the ' + missing.join(', ') + ' before creating a profile.');
  const dark = toRanges(
    planLights(plan)
      .lights.filter((l) => l.dark)
      .map((l) => l.address)
      .sort((a, b) => a - b),
  );
  return {
    id,
    name,
    ...(dark.length && { dark }),
    ledCount,
    ledType,
    colorOrder,
    brightnessCap,
    design: {
      ...(plan.installation.runs.length ? mappedDesign(plan, ledCount) : { points: canvasRoute(plan.drawing) }),
      parts: structuredClone(plan.parts),
    },
  };
}

export function savePlan(show: Show, plan: PropPlan) {
  const i = show.plans.findIndex((p) => p.id === plan.id);
  if (i === -1) show.plans.push(plan);
  else show.plans[i] = plan;
}
