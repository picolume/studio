/**
 * What the receiver firmware fixes for some effects.
 *
 * The receiver has no setting for these: show.bin carries only speed, width,
 * a reverse flag and two colors per event, and the firmware's render functions
 * hard-code the rest. Studio therefore does not offer them as clip settings,
 * and the preview draws them at the firmware's values so it matches the props.
 *
 * Source: picolume_receiver.ino (renderCameraFlash, renderStrobe,
 * renderRainbowChaseShow, renderRainbowHold, renderSparkle, renderGlitch,
 * renderHeartbeat, renderEnergy). If the firmware starts reading any of these
 * from the event, update both tables.
 */
export const FIRMWARE_FIXED = Object.freeze({
    flashColor: '#ffffff',   // camera flash is always white
    strobeToggleMs: 33,      // strip flips on/off every 33 ms (about 15 flashes/s)
    rainbowFrequency: 1,     // one full rainbow across the strip
    sparkleDensity: 0.09,    // rand() % 100 > 90
    glitchAmount: 0.2,       // rand() % 10 > 7
    heartbeatPeriodMs: 1000, // one lub-dub a second, whatever the speed byte
    energyMsPerRadian: 500   // wave phase is localTime / 500, whatever the speed byte
});

/**
 * Clip props, by effect type, that the firmware ignores. Older projects may
 * still carry them; they are left in the file but hidden in the inspector.
 */
export const HARDWARE_IGNORED_PROPS = Object.freeze({
    flash: Object.freeze(['color']),
    heartbeat: Object.freeze(['speed']),
    energy: Object.freeze(['speed']),
    strobe: Object.freeze(['rate']),
    rainbow: Object.freeze(['frequency']),
    rainbowHold: Object.freeze(['frequency']),
    sparkle: Object.freeze(['density']),
    glitch: Object.freeze(['amount'])
});

/**
 * @param {string} clipType
 * @param {string} propKey
 * @returns {boolean} true if the receiver ignores this prop for this effect
 */
export function isHardwareIgnoredProp(clipType, propKey) {
    return (HARDWARE_IGNORED_PROPS[clipType] || []).includes(propKey);
}
