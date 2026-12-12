import type { FieldPoint } from './model';
import type { SweepDirection } from './effects';

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

/**
 * Normalized 0-1 coordinate of a field position along a sweep direction.
 * 0 is where the sweep starts, 1 where it ends. Covers the playable field
 * between the 15-yard lines so sweeps finish inside typical drill.
 */
export function sweepCoordinate(direction: SweepDirection, p: FieldPoint): number {
  switch (direction) {
    case 'rl':
      return 1 - clamp01((p.x - 15) / 70);
    case 'fb':
      return clamp01((p.y - 4) / 44);
    case 'co':
      return clamp01(Math.hypot((p.x - 50) / 1.3, p.y - 26.67) / 26);
    case 'lr':
    default:
      return clamp01((p.x - 15) / 70);
  }
}

export function isSweepDirection(v: unknown): v is SweepDirection {
  return v === 'lr' || v === 'rl' || v === 'fb' || v === 'co';
}
export const FIELD_WIPE_BANDS = 8;
export const bandOf = (dir: SweepDirection, point: FieldPoint) =>
  Math.min(FIELD_WIPE_BANDS - 1, Math.floor(sweepCoordinate(dir, point) * FIELD_WIPE_BANDS));
export function bandColor(start: string, end: string, band: number) {
  const t = band / (FIELD_WIPE_BANDS - 1);
  return (
    '#' +
    [1, 3, 5]
      .map((i) =>
        Math.round(parseInt(start.slice(i, i + 2), 16) * (1 - t) + parseInt(end.slice(i, i + 2), 16) * t)
          .toString(16)
          .padStart(2, '0'),
      )
      .join('')
  );
}
