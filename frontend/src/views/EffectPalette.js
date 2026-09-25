/**
 * Effect palette: grouped tiles that add an effect on click/Enter or by
 * dragging onto an LED track. Each tile's swatch is drawn the same way as a
 * timeline clip, and hovering (or focusing) a tile plays the effect on a small
 * LED strip using the preview renderer's own color math.
 */

import { CONFIG } from '../utils.js';
import { EFFECTS, EFFECT_CATEGORIES } from '../core/effects.js';
import { getClipAppearance } from './clipAppearance.js';
import { getActiveColor } from './PreviewRenderer.js';

// The swatch shows one default-length clip; this zoom makes 3 s fill a tile.
const SWATCH_ZOOM = 36;
const PREVIEW_LEDS = 16;

/**
 * @param {HTMLElement} container
 * @param {{onAdd: (type: string, options: {focus?: boolean}) => void}} options
 */
export function renderEffectPalette(container, { onAdd }) {
    container.innerHTML = '';
    const preview = createHoverPreview();

    for (const category of EFFECT_CATEGORIES) {
        const effects = EFFECTS.filter(effect => effect.category === category.id);
        if (!effects.length) continue;

        const heading = document.createElement('div');
        heading.className = 'palette-group-label';
        heading.id = `palette-group-${category.id}`;
        heading.textContent = category.label;

        const grid = document.createElement('div');
        grid.className = 'palette-grid';
        grid.setAttribute('role', 'group');
        grid.setAttribute('aria-labelledby', heading.id);

        for (const effect of effects) {
            grid.appendChild(createTile(effect, onAdd, preview));
        }
        container.append(heading, grid);
    }
}

function createTile(effect, onAdd, preview) {
    const clip = { type: effect.type, duration: CONFIG.defaultDuration, props: { ...effect.defaults } };

    const tile = document.createElement('div');
    tile.className = 'palette-item';
    tile.draggable = true;
    tile.tabIndex = 0;
    tile.dataset.type = effect.type;
    tile.setAttribute('role', 'button');
    tile.setAttribute('aria-label', `Add ${effect.name} at playhead`);
    tile.title = `${effect.name}: ${effect.description}`;

    const swatch = document.createElement('div');
    swatch.className = 'palette-swatch';
    swatch.style.background = getClipAppearance(clip, SWATCH_ZOOM).background;

    const name = document.createElement('div');
    name.className = 'palette-name';
    name.textContent = effect.name;

    tile.append(swatch, name);

    tile.addEventListener('dragstart', (e) => {
        preview.stop();
        e.dataTransfer.setData('type', effect.type);
        e.dataTransfer.setData('text/plain', effect.type);
        e.dataTransfer.effectAllowed = 'copy';
    });
    tile.addEventListener('click', () => onAdd(effect.type, {}));
    tile.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter' && e.key !== ' ') return;
        e.preventDefault();
        e.stopPropagation(); // Space would otherwise toggle playback.
        onAdd(effect.type, { focus: true });
    });

    tile.addEventListener('pointerenter', () => preview.start(swatch, clip));
    tile.addEventListener('pointerleave', () => preview.stop(swatch));
    tile.addEventListener('focus', () => preview.start(swatch, clip));
    tile.addEventListener('blur', () => preview.stop(swatch));

    return tile;
}

/** One shared canvas that animates over whichever swatch is hovered/focused. */
function createHoverPreview() {
    const canvas = document.createElement('canvas');
    canvas.className = 'palette-swatch-preview';
    canvas.setAttribute('aria-hidden', 'true');
    let frame = 0;
    let activeSwatch = null;

    const reducedMotion = () => typeof window.matchMedia === 'function'
        && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const draw = (clip, startedAt) => {
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        const { width, height } = canvas;
        const localTime = (performance.now() - startedAt) % clip.duration;
        ctx.fillStyle = '#0b0b0b';
        ctx.fillRect(0, 0, width, height);
        const step = width / PREVIEW_LEDS;
        const radius = Math.min(step, height) * 0.32;
        for (let i = 0; i < PREVIEW_LEDS; i++) {
            // Sample across the full strip so effect geometry matches the preview.
            const ledIndex = Math.round((i + 0.5) * CONFIG.ledsPerTrack / PREVIEW_LEDS);
            const { color, glow } = getActiveColor(clip, localTime, ledIndex);
            ctx.beginPath();
            ctx.arc(step * (i + 0.5), height / 2, radius, 0, Math.PI * 2);
            ctx.fillStyle = glow ? color : '#222';
            ctx.shadowColor = glow ? color : 'transparent';
            ctx.shadowBlur = glow ? radius * 2 : 0;
            ctx.fill();
        }
    };

    return {
        start(swatch, clip) {
            if (reducedMotion() || activeSwatch === swatch) return;
            this.stop();
            activeSwatch = swatch;
            const dpr = window.devicePixelRatio || 1;
            canvas.width = Math.max(1, Math.round(swatch.clientWidth * dpr));
            canvas.height = Math.max(1, Math.round(swatch.clientHeight * dpr));
            swatch.appendChild(canvas);
            const startedAt = performance.now();
            const tick = () => {
                draw(clip, startedAt);
                frame = requestAnimationFrame(tick);
            };
            tick();
        },
        stop(swatch) {
            if (swatch && swatch !== activeSwatch) return;
            cancelAnimationFrame(frame);
            canvas.remove();
            activeSwatch = null;
        }
    };
}
