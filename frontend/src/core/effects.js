/**
 * Catalog of LED effects offered in the palette: display name, short
 * description, palette group, and the props a new clip starts with.
 */

export const EFFECT_CATEGORIES = [
    { id: 'static', label: 'Static' },
    { id: 'pulse', label: 'Pulse' },
    { id: 'motion', label: 'Motion' },
    { id: 'texture', label: 'Texture' }
];

export const EFFECTS = [
    { type: 'solid', name: 'Solid Color', description: 'Static color', category: 'static', defaults: { color: '#ff0000' } },
    { type: 'rainbowHold', name: 'Rainbow Hold', description: 'Static rainbow', category: 'static', defaults: { frequency: 1 } },
    { type: 'alternate', name: 'Alternate', description: 'Alternating colors', category: 'static', defaults: { colorA: '#ff0000', colorB: '#0000ff' } },

    { type: 'flash', name: 'Camera Flash', description: 'Quick white bursts', category: 'pulse', defaults: { color: '#ffffff' } },
    { type: 'strobe', name: 'Strobe', description: 'Rapid flashing', category: 'pulse', defaults: { color: '#ff0000', rate: 10 } },
    { type: 'breathe', name: 'Breathe', description: 'Pulse in and out', category: 'pulse', defaults: { color: '#00ffff', speed: 1 } },
    { type: 'heartbeat', name: 'Heartbeat', description: 'Double-pulse rhythm', category: 'pulse', defaults: { color: '#ff0000', speed: 1 } },

    { type: 'wipe', name: 'Wipe', description: 'Linear fill', category: 'motion', defaults: { color: '#0000ff', reverse: false } },
    { type: 'chase', name: 'Chase', description: 'Moving segment', category: 'motion', defaults: { color: '#00ff00', speed: 1, width: 0.1, reverse: false } },
    { type: 'scanner', name: 'Scanner', description: 'Bouncing eye', category: 'motion', defaults: { color: '#ff00ff', speed: 1, width: 0.1 } },
    { type: 'meteor', name: 'Meteor', description: 'Projectile with a trail', category: 'motion', defaults: { color: '#ffaa00', speed: 1, tailLen: 0.3, reverse: false } },
    { type: 'rainbow', name: 'Rainbow', description: 'Moving hue shift', category: 'motion', defaults: { speed: 1, frequency: 1 } },

    { type: 'fire', name: 'Fire', description: 'Heat flicker', category: 'texture', defaults: {} },
    { type: 'sparkle', name: 'Sparkle', description: 'Random glitter', category: 'texture', defaults: { color: '#0000ff', density: 0.3 } },
    { type: 'glitch', name: 'Glitch', description: 'Digital noise', category: 'texture', defaults: { color: '#ff0000', color2: '#00ff00', amount: 0.2 } },
    { type: 'energy', name: 'Energy', description: 'Flowing plasma', category: 'texture', defaults: { color: '#ff00ff', color2: '#00ffff', speed: 1 } }
];

const BY_TYPE = new Map(EFFECTS.map(effect => [effect.type, effect]));

/** @returns {object|undefined} Catalog entry for an effect type */
export function getEffect(type) {
    return BY_TYPE.get(type);
}

/** Fresh copy of an effect's starting props (never shared between clips). */
export function createEffectProps(type) {
    return { ...(BY_TYPE.get(type)?.defaults || {}) };
}
