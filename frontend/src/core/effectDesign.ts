import { z } from 'zod';
import { startCustom } from './customEffect';
import type { CustomEffect } from './model';
import { customEffectSchema } from './schema';

/**
 * A custom effect as an AI app writes and reads it. It has the same controls as the
 * effect editor, so what an app read can be changed and sent back. Controls that are
 * left out start where a new effect starts in the editor.
 */
const start = startCustom();
const given = z.record(z.string(), z.unknown());
export const effectDesign = z
  .object(
    {
      name: z.unknown().optional(),
      follows: z.unknown().optional(),
      color: given,
      motion: given.nullable().default(null),
      brightness: given.default({}),
    },
    {
      error: (i) =>
        i.code === 'invalid_type' && i.input === undefined ? 'A custom effect needs its design' : undefined,
    },
  )
  .strict()
  .transform(({ name, follows, color, motion, brightness }) => ({
    name: name ?? 'Custom effect',
    ...(follows !== undefined && { follows }),
    color: {
      ...start.color,
      ...color,
      stops: Array.isArray(color.stops)
        ? color.stops.map((s: unknown) => (s && typeof s === 'object' ? { name: '', ...s } : s))
        : color.stops,
    },
    motion: motion && { ...start.motion, ...motion },
    // Steady at the level that was given, unless it says how low to go.
    brightness: { ...start.brightness, low: brightness.high ?? start.brightness.low, ...brightness },
  }))
  .pipe(customEffectSchema);

/** Every control, in the form `effectDesign` takes. Names are what somebody typed, so they are left out unless shared. */
export function readDesign({ name, ...effect }: CustomEffect, names: boolean) {
  const { stops, ...color } = effect.color;
  return {
    ...(names ? { name } : {}),
    ...effect,
    color: {
      stops: stops.map(({ at, color, name }) => ({ at, color, ...(names && name ? { name } : {}) })),
      ...color,
    },
  };
}
