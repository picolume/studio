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
        // The props flip every 33 ms (a 66 ms cycle) whatever rate an older
        // project stored: at 200 px/s that is a 13.2 px period, lit for half.
        const { background } = getClipAppearance({ type: 'strobe', props: { color: '#ffffff', rate: 4 } }, 200);
        expect(background).toBe('repeating-linear-gradient(90deg, #ffffff 0 6.6px, #0b0b0b 6.6px 13.2px)');
    });

    it('falls back to a fine hatch when the period is too small to see', () => {
        const { background } = getClipAppearance({ type: 'strobe', props: { color: '#ffffff' } }, 10);
        expect(background).toContain(' 4px)');
    });

    it('draws flash bursts white whatever color the clip carries', () => {
        const { background } = getClipAppearance({ type: 'flash', props: { color: '#00ff00' } }, 100);
        expect(background).toContain('#ffffff');
        expect(background).not.toContain('#00ff00');
    });

    it('spaces heartbeats one second apart whatever speed the clip carries', () => {
        const slow = getClipAppearance({ type: 'heartbeat', props: { color: '#ff0000', speed: 1 } }, 100).background;
        const fast = getClipAppearance({ type: 'heartbeat', props: { color: '#ff0000', speed: 4 } }, 100).background;
        expect(fast).toBe(slow);
        expect(slow).toContain(' 100px)'); // 1 s at 100 px/s
    });

    it('spaces breaths 2 / speed seconds apart', () => {
        const { background } = getClipAppearance({ type: 'breathe', props: { color: '#00ffff', speed: 1 } }, 100);
        expect(background).toContain(' 200px)'); // 2 s at 100 px/s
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
