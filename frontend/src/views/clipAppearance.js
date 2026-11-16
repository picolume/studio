/**
 * Timeline appearance for LED clips.
 *
 * Clips are drawn in the colors they will actually light, with a pattern that
 * echoes the effect's rhythm. Time-based patterns (flash, strobe, breathe,
 * heartbeat) are laid out in real seconds at the current zoom, so their stripes
 * line up with the ruler.
 */

import { getEffect } from '../core/effects.js';
import { FIRMWARE_FIXED } from '../core/firmwareEffects.js';

// Fallbacks match the defaults a freshly dropped clip gets.
const DEFAULT_COLORS = {
    color: '#ff0000',
    color2: '#00ff00',
    colorA: '#ff0000',
    colorB: '#0000ff'
};

const HEX_COLOR = /^#([0-9a-f]{6}|[0-9a-f]{3})$/i;
const RAINBOW = 'linear-gradient(90deg, #ff0000, #ffff00, #00ff00, #00ffff, #0000ff, #ff00ff, #ff0000)';
// Below this many pixels a repeating time pattern turns to mush, so blend instead.
const MIN_PATTERN_PX = 6;

/**
 * Read a color prop, falling back when it is missing or not a plain hex color.
 * Values come from project files, so nothing else is allowed into the CSS.
 */
function colorProp(props, key, fallback = DEFAULT_COLORS[key]) {
    const value = props?.[key];
    if (typeof value !== 'string' || !HEX_COLOR.test(value)) return fallback;
    if (value.length === 4) {
        return '#' + value.slice(1).split('').map(ch => ch + ch).join('');
    }
    return value.toLowerCase();
}

/** Darken a hex color toward black; amount 0 = unchanged, 1 = black. */
function dim(hex, amount) {
    const n = parseInt(hex.slice(1), 16);
    const k = 1 - amount;
    const r = Math.round(((n >> 16) & 255) * k);
    const g = Math.round(((n >> 8) & 255) * k);
    const b = Math.round((n & 255) * k);
    return `rgb(${r}, ${g}, ${b})`;
}

function positiveNumber(value, fallback) {
    const n = Number(value);
    return Number.isFinite(n) && n > 0 ? n : fallback;
}

/** Pixel width of `seconds` at `zoom` px/s. */
function px(seconds, zoom) {
    return Math.round(seconds * zoom * 100) / 100;
}

/**
 * Stripes of `on` color for `dutyPct` of each period, `off` for the rest.
 * Falls back to a blend when the period is too short to see.
 */
function timedStripes(on, off, periodPx, dutyPct) {
    if (periodPx < MIN_PATTERN_PX) return blend(on, off, dutyPct);
    const onPx = Math.max(1, Math.round(periodPx * dutyPct * 100) / 100);
    return `repeating-linear-gradient(90deg, ${on} 0 ${onPx}px, ${off} ${onPx}px ${periodPx}px)`;
}

function blend(on, off, dutyPct) {
    // A fine hatch reads as "rapid on/off" without implying a specific period.
    const onPx = Math.max(1, Math.round(4 * dutyPct));
    return `repeating-linear-gradient(90deg, ${on} 0 ${onPx}px, ${off} ${onPx}px 4px)`;
}

/**
 * @param {{type: string, props?: object}} clip
 * @param {number} zoom - Timeline zoom in px per second
 * @returns {{background: string, label: string}}
 */
export function getClipAppearance(clip, zoom) {
    const props = clip?.props || {};
    const color = colorProp(props, 'color');
    const dark = dim(color, 0.8);
    let background;

    switch (clip?.type) {
        case 'solid':
            background = color;
            break;
        case 'flash': {
            // One 50 ms burst every 500 ms, always white on the props.
            const period = px(0.5, zoom);
            background = timedStripes(FIRMWARE_FIXED.flashColor, '#0b0b0b', period, 0.1);
            break;
        }
        case 'strobe': {
            // The props flip on/off at a fixed rate; one cycle is two flips.
            const cycleSeconds = (FIRMWARE_FIXED.strobeToggleMs * 2) / 1000;
            background = timedStripes(color, '#0b0b0b', px(cycleSeconds, zoom), 0.5);
            break;
        }
        case 'wipe':
            background = props.reverse
                ? `linear-gradient(90deg, ${color}, ${dark})`
                : `linear-gradient(90deg, ${dark}, ${color})`;
            break;
        case 'chase':
            background = `repeating-linear-gradient(${props.reverse ? 65 : 115}deg, ${color} 0 8px, ${dark} 8px 18px)`;
            break;
        case 'scanner':
            background = `repeating-linear-gradient(90deg, ${dark} 0, ${color} 20px, ${dark} 40px)`;
            break;
        case 'meteor':
            // Bright head with a fading tail behind it.
            background = props.reverse
                ? `repeating-linear-gradient(90deg, ${dark} 0 6px, ${color} 6px, ${dark} 40px)`
                : `repeating-linear-gradient(90deg, ${dark} 0, ${color} 34px, ${dark} 34px 40px)`;
            break;
        case 'rainbow':
        case 'rainbowHold':
            background = RAINBOW;
            break;
        case 'fire':
            background = 'linear-gradient(90deg, #ff0000, #ff5500 45%, #ffcc00 75%, #ff0000)';
            break;
        case 'sparkle':
            background = [
                'radial-gradient(circle, #ffffff 0 1.2px, transparent 1.8px) 0 0 / 9px 9px',
                'radial-gradient(circle, #ffffff 0 1px, transparent 1.6px) 4px 5px / 13px 11px',
                dim(color, 0.55)
            ].join(', ');
            break;
        case 'glitch': {
            const color2 = colorProp(props, 'color2');
            background = `repeating-linear-gradient(90deg, ${color} 0 11px, ${color2} 11px 13px, ${color} 13px 21px, ${color2} 21px 25px, ${color} 25px 34px)`;
            break;
        }
        case 'breathe': {
            // One breath takes 2 / speed seconds on the props.
            const period = px(2 / positiveNumber(props.speed, 1), zoom);
            background = period < MIN_PATTERN_PX
                ? dim(color, 0.4)
                : `repeating-linear-gradient(90deg, ${dark} 0, ${color} ${period / 2}px, ${dark} ${period}px)`;
            break;
        }
        case 'heartbeat': {
            // Strong beat at 0–15% of each period, softer echo at 25–45%.
            // The props always beat once a second.
            const period = px(FIRMWARE_FIXED.heartbeatPeriodMs / 1000, zoom);
            if (period < MIN_PATTERN_PX * 2) {
                background = dim(color, 0.5);
                break;
            }
            const at = (pct) => `${Math.round(period * pct * 100) / 100}px`;
            const echo = dim(color, 0.4);
            background = `repeating-linear-gradient(90deg, ${dark} 0, ${color} ${at(0.075)}, ${dark} ${at(0.15)}, ${dark} ${at(0.25)}, ${echo} ${at(0.35)}, ${dark} ${at(0.45)}, ${dark} ${period}px)`;
            break;
        }
        case 'alternate': {
            const a = colorProp(props, 'colorA');
            const b = colorProp(props, 'colorB');
            background = `repeating-linear-gradient(90deg, ${a} 0 8px, ${b} 8px 16px)`;
            break;
        }
        case 'energy': {
            const color2 = colorProp(props, 'color2', '#00ffff');
            background = `linear-gradient(90deg, ${color}, ${color2}, ${color}, ${color2})`;
            break;
        }
        default:
            background = color;
    }

    return { background, label: effectLabel(clip?.type) };
}

/** Display name for an effect type, e.g. "solid" -> "Solid Color". */
export function effectLabel(type) {
    const known = getEffect(type)?.name;
    if (known) return known;
    const text = String(type || 'Clip').replace(/([a-z])([A-Z])/g, '$1 $2');
    return text.charAt(0).toUpperCase() + text.slice(1);
}
