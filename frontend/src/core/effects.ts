import type { Hex, ParamValue } from './model';

/**
 * Effect catalogue.
 *
 * "native" effects map one-to-one to a receiver firmware effect code and
 * compile to a single event. "compiled" effects do not exist in firmware; the
 * compiler expands them into several native events (see compile.ts). "design"
 * effects only preview in Studio. No receiver plays them, so they block export.
 */

export type ParamKey = 'color' | 'color2' | 'speed' | 'width' | 'reverse' | 'direction';
export type EffectCategory = 'Basic' | 'Motion' | 'Texture' | 'Field' | 'Tempo' | 'Custom';
export type SweepDirection = 'lr' | 'rl' | 'fb' | 'co';

export interface EffectDef {
  id: string;
  name: string;
  description: string;
  category: EffectCategory;
  kind: 'native' | 'compiled' | 'design';
  params: ParamKey[];
  defaults: Record<string, ParamValue>;
  /** Default length in beats when added from the library. */
  defaultLength: number;
}

const def = (d: EffectDef): EffectDef => d;
const WHITE: Hex = '#ffffff';

export const EFFECTS: Record<string, EffectDef> = Object.fromEntries(
  [
    def({
      id: 'solid',
      name: 'Solid',
      description: 'One steady color',
      category: 'Basic',
      kind: 'native',
      params: ['color'],
      defaults: { color: '#f2a93b' },
      defaultLength: 8,
    }),
    def({
      id: 'flash',
      name: 'Flash',
      description: 'White camera flash every half second',
      category: 'Basic',
      kind: 'native',
      params: [],
      defaults: {},
      defaultLength: 1,
    }),
    def({
      id: 'strobe',
      name: 'Strobe',
      description: 'Fixed 33 ms on / off',
      category: 'Basic',
      kind: 'native',
      params: ['color'],
      defaults: { color: WHITE },
      defaultLength: 2,
    }),
    def({
      id: 'breathe',
      name: 'Breathe',
      description: 'Slow swell in and out',
      category: 'Basic',
      kind: 'native',
      params: ['color', 'speed'],
      defaults: { color: '#5aa9ff', speed: 1 },
      defaultLength: 16,
    }),
    def({
      id: 'heartbeat',
      name: 'Heartbeat',
      description: 'Double pulse',
      category: 'Basic',
      kind: 'native',
      params: ['color'],
      defaults: { color: '#ff3b3b' },
      defaultLength: 8,
    }),
    def({
      id: 'alternate',
      name: 'Alternate',
      description: 'Alternating colors along the strip',
      category: 'Basic',
      kind: 'native',
      params: ['color', 'color2'],
      defaults: { color: '#f2a93b', color2: '#13235b' },
      defaultLength: 8,
    }),
    def({
      id: 'chase',
      name: 'Chase',
      description: 'Segment travels along the prop',
      category: 'Motion',
      kind: 'native',
      params: ['color', 'speed', 'width', 'reverse'],
      defaults: { color: '#f2a93b', speed: 1.5, width: 0.25, reverse: false },
      defaultLength: 8,
    }),
    def({
      id: 'wipe',
      name: 'Wipe',
      description: 'Fills the prop across the clip',
      category: 'Motion',
      kind: 'native',
      params: ['color', 'reverse'],
      defaults: { color: '#7fd3ff', reverse: false },
      defaultLength: 8,
    }),
    def({
      id: 'scanner',
      name: 'Scanner',
      description: 'Bouncing eye',
      category: 'Motion',
      kind: 'native',
      params: ['color', 'speed', 'width'],
      defaults: { color: '#ff3b3b', speed: 1, width: 0.15 },
      defaultLength: 8,
    }),
    def({
      id: 'meteor',
      name: 'Meteor',
      description: 'Head with a fading tail',
      category: 'Motion',
      kind: 'native',
      params: ['color', 'speed', 'width', 'reverse'],
      defaults: { color: WHITE, speed: 1, width: 0.33, reverse: false },
      defaultLength: 8,
    }),
    def({
      id: 'rainbow',
      name: 'Rainbow',
      description: 'Moving hue gradient',
      category: 'Motion',
      kind: 'native',
      params: ['speed'],
      defaults: { speed: 1 },
      defaultLength: 16,
    }),
    def({
      id: 'rainbowHold',
      name: 'Rainbow Hold',
      description: 'Still rainbow gradient',
      category: 'Motion',
      kind: 'native',
      params: [],
      defaults: {},
      defaultLength: 8,
    }),
    def({
      id: 'energy',
      name: 'Energy',
      description: 'Flowing two-color plasma',
      category: 'Texture',
      kind: 'native',
      params: ['color', 'color2'],
      defaults: { color: '#3ecfcf', color2: '#6f7cff' },
      defaultLength: 16,
    }),
    def({
      id: 'sparkle',
      name: 'Sparkle',
      description: 'Random glints',
      category: 'Texture',
      kind: 'native',
      params: ['color'],
      defaults: { color: WHITE },
      defaultLength: 16,
    }),
    def({
      id: 'glitch',
      name: 'Glitch',
      description: 'Digital interference',
      category: 'Texture',
      kind: 'native',
      params: ['color', 'color2'],
      defaults: { color: '#3ecf8e', color2: '#ff3b6b' },
      defaultLength: 4,
    }),
    def({
      id: 'fire',
      name: 'Fire',
      description: 'Flickering embers',
      category: 'Texture',
      kind: 'native',
      params: [],
      defaults: {},
      defaultLength: 16,
    }),
    def({
      id: 'prism',
      name: 'Prism',
      description: 'Paint a gradient by field position',
      category: 'Field',
      kind: 'compiled',
      params: ['color', 'color2', 'direction'],
      defaults: { color: '#3ff3ff', color2: '#ff409c', direction: 'co' },
      defaultLength: 16,
    }),
    def({
      id: 'fieldWipe',
      name: 'Field Wipe',
      description: 'Color sweeps across the field by position',
      category: 'Field',
      kind: 'compiled',
      params: ['color', 'color2', 'direction'],
      defaults: { color: '#f2a93b', color2: '#13235b', direction: 'lr' },
      defaultLength: 8,
    }),
    def({
      id: 'beatPulse',
      name: 'Beat Pulse',
      description: 'Flash on every count, full on count 1',
      category: 'Tempo',
      kind: 'compiled',
      params: ['color'],
      defaults: { color: WHITE },
      defaultLength: 16,
    }),
    def({
      id: 'custom',
      name: 'Custom effect',
      description: 'Your own colors, trail and brightness. Preview only: receivers cannot play it yet',
      category: 'Custom',
      kind: 'design',
      params: [],
      defaults: {},
      defaultLength: 16,
    }),
  ].map((d) => [d.id, d]),
);

export const CATEGORIES: { id: EffectCategory; label: string }[] = [
  { id: 'Basic', label: 'Basic' },
  { id: 'Motion', label: 'Motion' },
  { id: 'Texture', label: 'Texture' },
  { id: 'Field', label: 'Field-aware' },
  { id: 'Tempo', label: 'Tempo-aware' },
  { id: 'Custom', label: 'Your own · preview only' },
];

export function effectDef(id: string): EffectDef {
  const d = EFFECTS[id];
  if (!d) throw new Error(`Unknown effect "${id}"`);
  return d;
}

/** Params for a new clip, merged over the effect's defaults. */
export function paramsFor(effect: string, overrides: Record<string, ParamValue> = {}): Record<string, ParamValue> {
  return { ...effectDef(effect).defaults, ...overrides };
}

export const HEX_RE = /^#[0-9a-fA-F]{6}$/;
