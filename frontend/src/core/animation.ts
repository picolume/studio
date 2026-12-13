import type { LightKey, SequenceStep } from './model';

export const MAX_KEYS = 1024;
export const KEY_BYTES = 10;

export function firstKey(step: SequenceStep): LightKey {
  return {
    at: 0,
    brightness: 100,
    color: String(step.params.color ?? '#ffffff'),
    speed: Math.max(0.05, Math.min(5, Number(step.params.speed) || 1)),
    width: Math.max(0.05, Math.min(1, Number(step.params.width) || 0.25)),
    curve: 'Smooth',
  };
}

export const animations = ['Steady', 'Fade in', 'Fade out', 'Swell', 'Color drift', 'Accelerate'] as const;
export function presetKeys(step: SequenceStep, name: (typeof animations)[number]): LightKey[] {
  const a = firstKey(step);
  const b = { ...a, at: 100 };
  switch (name) {
    case 'Fade in':
      return [{ ...a, brightness: 0 }, b];
    case 'Fade out':
      return [a, { ...b, brightness: 0 }];
    case 'Swell':
      return [
        { ...a, brightness: 5 },
        { ...a, at: 50 },
        { ...b, brightness: 5 },
      ];
    case 'Color drift':
      return [a, { ...b, color: a.color === '#ff9e43' ? '#38ceff' : '#ff9e43' }];
    case 'Accelerate':
      return [
        { ...a, speed: 0.2 },
        { ...b, speed: 4 },
      ];
    default:
      return [a, b];
  }
}

// Integral of the easing curve keeps moving effects continuous as the speed changes.
function curve(kind: LightKey['curve'], t: number) {
  switch (kind) {
    case 'Smooth':
      return { value: t * t * (3 - 2 * t), area: t * t * t * (1 - t / 2) };
    case 'Ease in':
      return { value: t * t, area: (t * t * t) / 3 };
    case 'Ease out':
      return { value: t * (2 - t), area: t * t * (1 - t / 3) };
    case 'Hold':
      return { value: t === 1 ? 1 : 0, area: 0 };
    default:
      return { value: t, area: (t * t) / 2 };
  }
}
const cache = new WeakMap<LightKey[], ReturnType<typeof interpolate>>();
export function keyAt(keys: LightKey[], at: number) {
  const hit = cache.get(keys);
  if (hit?.at === at) return hit;
  const result = interpolate(keys, at);
  cache.set(keys, result);
  return result;
}

export function keySpeed(k: LightKey) {
  return Math.round(k.speed * 50);
}
export function keyWidth(k: LightKey) {
  return Math.round(k.width * 100);
}
function interpolate(keys: LightKey[], at: number) {
  let integral = 0;
  for (let i = 1; i < keys.length; i++) {
    const a = keys[i - 1]!,
      b = keys[i]!;
    const span = b.at - a.at;
    const t = Math.max(0, Math.min(1, (at - a.at) / span));
    const { area, value } = curve(a.curve, t);
    const mix = (x: number, y: number) => x + (y - x) * value;
    integral += span * (keySpeed(a) * t + (keySpeed(b) - keySpeed(a)) * area);
    if (at <= b.at || i === keys.length - 1) {
      const x = parseInt(a.color.slice(1), 16),
        y = parseInt(b.color.slice(1), 16);
      const rgb = [16, 8, 0].map((shift) => Math.round(mix((x >> shift) & 255, (y >> shift) & 255))) as [
        number,
        number,
        number,
      ];
      return {
        at,
        rgb,
        brightness: Math.round(mix(a.brightness, b.brightness)),
        width: mix(keyWidth(a), keyWidth(b)) / 100,
        speed: mix(keySpeed(a), keySpeed(b)) / 50,
        averageSpeed: at > 0 ? integral / at / 50 : keySpeed(a) / 50,
        curve: a.curve,
      };
    }
  }
  throw Error('An animation requires two keys');
}
export function addKey(keys: LightKey[], at: number): LightKey[] {
  if (keys.length >= 16 || at <= 0 || at >= 100 || keys.some((k) => k.at === at)) return keys;
  const { rgb, brightness, speed, width, curve } = keyAt(keys, at);
  const color = '#' + rgb.map((v) => v.toString(16).padStart(2, '0')).join('');
  return [
    ...keys,
    {
      at,
      color,
      brightness,
      speed: Math.max(0.05, Math.round(speed * 100) / 100),
      width: Math.round(width * 100) / 100,
      curve,
    },
  ].sort((a, b) => a.at - b.at);
}
