import { describe, expect, it, vi } from 'vitest';
import { EFFECTS, createEffectProps } from '../core/effects.js';
import { renderEffectPalette } from '../views/EffectPalette.js';

describe('effect catalog', () => {
    it('lists each effect type once', () => {
        const types = EFFECTS.map(effect => effect.type);
        expect(types).toHaveLength(16);
        expect(new Set(types).size).toBe(types.length);
    });

    it('hands each new clip its own copy of the default props', () => {
        const a = createEffectProps('chase');
        const b = createEffectProps('chase');
        a.color = '#123456';
        expect(b.color).toBe('#00ff00');
    });
});

describe('renderEffectPalette', () => {
    const render = () => {
        const container = document.createElement('div');
        document.body.appendChild(container);
        const onAdd = vi.fn();
        renderEffectPalette(container, { onAdd });
        return { container, onAdd };
    };

    it('renders one labelled tile per effect, in catalog order', () => {
        const { container } = render();

        expect(container.querySelectorAll('.palette-item')).toHaveLength(EFFECTS.length);
        expect([...container.querySelectorAll('.palette-item')].map(el => el.dataset.type))
            .toEqual(EFFECTS.map(effect => effect.type));
        const chase = container.querySelector('[data-type="chase"]');
        expect(chase.getAttribute('aria-label')).toBe('Add Chase at playhead');
        expect(chase.querySelector('.palette-swatch')).not.toBeNull();
    });

    it('adds on click, and on Enter/Space with focus moved to the new clip', () => {
        const { container, onAdd } = render();
        const tile = container.querySelector('[data-type="sparkle"]');

        tile.click();
        tile.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
        tile.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }));

        expect(onAdd.mock.calls).toEqual([
            ['sparkle', {}],
            ['sparkle', { focus: true }],
            ['sparkle', { focus: true }]
        ]);
    });

    it('keeps Space on a tile from reaching the global playback shortcut', () => {
        const { container } = render();
        const globalHandler = vi.fn();
        window.addEventListener('keydown', globalHandler);

        container.querySelector('.palette-item')
            .dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }));

        window.removeEventListener('keydown', globalHandler);
        expect(globalHandler).not.toHaveBeenCalled();
    });
});
