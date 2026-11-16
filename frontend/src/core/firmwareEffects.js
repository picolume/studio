import { parseIdString } from '../utils.js';

/**
 * The most events a receiver can hold (MAX_EVENTS in picolume_receiver.ino,
 * MaxEvents in bingen). It ignores anything past this, so the exporter refuses
 * to build a larger show.
 */
export const RECEIVER_MAX_EVENTS = 512;

/**
 * How many events the exporter would write for a project: one per clip on an
 * LED track whose prop group contains at least one valid prop. Tracks with no
 * group or an empty group are skipped by the exporter, so their clips do not
 * count.
 * @param {Object} project
 * @returns {number}
 */
export function countShowEvents(project) {
    const groups = project?.propGroups || [];
    let count = 0;
    for (const track of project?.tracks || []) {
        if (track?.type !== 'led') continue;
        const group = groups.find(g => g.id === track.groupId);
        if (!group || parseIdString(group.ids).length === 0) continue;
        count += (track.clips || []).length;
    }
    return count;
}

/**
 * Status-bar text for how much of the receiver's event budget a show uses.
 * @param {number} count - events the exporter would write (countShowEvents)
 * @returns {{text: string, title: string, level: 'ok'|'near'|'over', color: string}}
 *   color is empty for 'ok' so the element keeps its normal color.
 */
export function formatClipBudget(count) {
    const max = RECEIVER_MAX_EVENTS;
    const text = `Clips: ${count} / ${max}`;

    if (count > max) {
        const extra = count - max;
        return {
            text,
            level: 'over',
            color: '#f87171',
            title: `Too many clips. A receiver holds ${max}, so this show cannot be exported or uploaded until ${extra} ${extra === 1 ? 'clip is' : 'clips are'} removed or merged.`
        };
    }

    if (count >= max * 0.9) {
        const left = max - count;
        return {
            text,
            level: 'near',
            color: '#fbbf24',
            title: `Close to the limit: a receiver holds ${max} clips across all LED tracks. ${left} left.`
        };
    }

    return {
        text,
        level: 'ok',
        color: '',
        title: `Clips on LED tracks. A receiver holds ${max}.`
    };
}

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
