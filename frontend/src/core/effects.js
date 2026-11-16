/**
 * Catalog of LED effects offered in the palette, in palette order: display
 * name, short description, and the props a new clip starts with.
 *
 * Defaults list only settings the receiver reads. Values the firmware fixes
 * (strobe rate, rainbow frequency, and so on) are in core/firmwareEffects.js.
 */

export const EFFECTS = [
    { type: 'solid', name: 'Solid Color', description: 'Static color', defaults: { color: '#ff0000' } },
    { type: 'rainbowHold', name: 'Rainbow Hold', description: 'Static rainbow', defaults: {} },
    { type: 'alternate', name: 'Alternate', description: 'Alternating colors', defaults: { colorA: '#ff0000', colorB: '#0000ff' } },
    { type: 'flash', name: 'Camera Flash', description: 'Quick white bursts', defaults: {} },
    { type: 'strobe', name: 'Strobe', description: 'Rapid flashing', defaults: { color: '#ff0000' } },
    { type: 'breathe', name: 'Breathe', description: 'Pulse in and out', defaults: { color: '#00ffff', speed: 1 } },
    { type: 'heartbeat', name: 'Heartbeat', description: 'Double-pulse rhythm', defaults: { color: '#ff0000' } },
    { type: 'wipe', name: 'Wipe', description: 'Linear fill', defaults: { color: '#0000ff', reverse: false } },
    { type: 'chase', name: 'Chase', description: 'Moving segment', defaults: { color: '#00ff00', speed: 1, width: 0.1, reverse: false } },
    { type: 'scanner', name: 'Scanner', description: 'Bouncing eye', defaults: { color: '#ff00ff', speed: 1, width: 0.1 } },
    { type: 'meteor', name: 'Meteor', description: 'Projectile with a trail', defaults: { color: '#ffaa00', speed: 1, tailLen: 0.3, reverse: false } },
    { type: 'rainbow', name: 'Rainbow', description: 'Moving hue shift', defaults: { speed: 1 } },
    { type: 'fire', name: 'Fire', description: 'Heat flicker', defaults: {} },
    { type: 'sparkle', name: 'Sparkle', description: 'Random glitter', defaults: { color: '#0000ff' } },
    { type: 'glitch', name: 'Glitch', description: 'Digital noise', defaults: { color: '#ff0000', color2: '#00ff00' } },
    { type: 'energy', name: 'Energy', description: 'Flowing plasma', defaults: { color: '#ff00ff', color2: '#00ffff' } }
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
