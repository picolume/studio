import { canvasRoute, drawnPieces } from './drawing';
import type { HardwareProfile, PropPlan, Show } from './model';

/**
 * A plan records a prop before its strip is installed. It lives beside the
 * hardware profiles and is never assigned or exported, so an unknown count
 * cannot reach a receiver as a guess.
 */
export function unresolvedPlan(plan: Omit<PropPlan, 'id' | 'name'>): string[] {
  const pieces = drawnPieces(plan.drawing);
  const missing: string[] = [];
  if (!pieces.length) missing.push('route');
  // Order, gaps and dark runs between pieces belong to the installation map.
  else if (pieces.length > 1) missing.push('connection between pieces');
  if (plan.ledCount === null) missing.push('LED count');
  if (plan.ledType === null) missing.push('LED type');
  if (plan.colorOrder === null) missing.push('color order');
  return missing;
}

/** Copies a resolved plan into new hardware. The plan itself stays unchanged. */
export function planProfile(plan: PropPlan, id: string, name = plan.name): HardwareProfile {
  const { ledCount, ledType, colorOrder, brightnessCap } = plan;
  const missing = unresolvedPlan(plan);
  if (ledCount === null || ledType === null || colorOrder === null || missing.length)
    throw Error('Resolve the ' + missing.join(', ') + ' before creating a profile.');
  return {
    id,
    name,
    ledCount,
    ledType,
    colorOrder,
    brightnessCap,
    design: { points: canvasRoute(plan.drawing), parts: structuredClone(plan.parts) },
  };
}

export function savePlan(show: Show, plan: PropPlan) {
  const i = show.plans.findIndex((p) => p.id === plan.id);
  if (i === -1) show.plans.push(plan);
  else show.plans[i] = plan;
}
