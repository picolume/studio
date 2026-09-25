import { describe, expect, it } from 'vitest';
import { getClipAppearance, effectLabel } from '../views/clipAppearance.js';

describe('getClipAppearance', () => {
    it('paints solid clips in their own color', () => {
        const { background } = getClipAppearance({ type: 'solid', props: { color: '#12AB34' } }, 50);
        expect(background).toBe('#12ab34');
    });

    it('uses both colors for two-color effects', () => {
        const { background } = getClipAppearance({ type: 'alternate', props: { colorA: '#ff0000', colorB: '#0000ff' } }, 50);
        expect(background).toContain('#ff0000');
        expect(background).toContain('#0000ff');
    });

    it('lays out strobe stripes in real time at the current zoom', () => {
        // 4 Hz at 100 px/s -> a 25 px period, lit for half of it.
        const { background } = getClipAppearance({ type: 'strobe', props: { color: '#ffffff', rate: 4 } }, 100);
        expect(background).toBe('repeating-linear-gradient(90deg, #ffffff 0 12.5px, #0b0b0b 12.5px 25px)');
    });

    it('falls back to a fine hatch when the period is too small to see', () => {
        const { background } = getClipAppearance({ type: 'strobe', props: { color: '#ffffff', rate: 50 } }, 10);
        expect(background).toContain(' 4px)');
    });

    it('ignores color values that are not plain hex colors', () => {
        const { background } = getClipAppearance({
            type: 'solid',
            props: { color: 'red; background-image: url(https://example.com/x)' }
        }, 50);
        expect(background).toBe('#ff0000');
    });

    it('expands shorthand hex colors', () => {
        expect(getClipAppearance({ type: 'solid', props: { color: '#0f0' } }, 50).background).toBe('#00ff00');
    });

    it('survives missing props and unknown types', () => {
        expect(() => getClipAppearance({ type: 'breathe' }, 50)).not.toThrow();
        expect(getClipAppearance({ type: 'mystery', props: {} }, 50).background).toBe('#ff0000');
    });
});

describe('effectLabel', () => {
    it('turns effect types into readable names', () => {
        expect(effectLabel('rainbowHold')).toBe('Rainbow Hold');
        expect(effectLabel('chase')).toBe('Chase');
    });
});
