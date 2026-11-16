import { beforeEach, describe, expect, it, vi } from 'vitest';
import { APP_EVENTS } from '../core/AppEventHub.js';
import { renderClipProperties } from '../views/inspector/ClipPropertiesSection.js';
import { createInspectorSectionContext, createStateManager } from './inspectorTestUtils.js';
import { StateManager, createInitialState, createAppHistoryOptions } from '../core/StateManager.js';

describe('ClipPropertiesSection', () => {
    beforeEach(() => {
        localStorage.clear();
    });

    it('updates clip timing, toggles effect props, and syncs audio volume', () => {
        const clip = {
            id: 'clip1',
            type: 'audio',
            startTime: 0,
            duration: 1000,
            props: {
                name: 'song.wav',
                volume: 0.5,
                reverse: false,
                speed: 1.5,
                accent: '#ff0000',
                accentPaletteIdx: 0,
            }
        };
        const state = {
            project: {
                settings: {
                    palettes: [{ id: 'p1', name: 'Warm', colors: ['#ff0000', '#ffaa00'] }]
                },
                tracks: [{ clips: [clip] }]
            },
            isDirty: false,
        };
        const stateManager = createStateManager(state);
        const emit = vi.fn();
        const timelineController = { deleteClip: vi.fn() };
        const audioService = { setClipVolume: vi.fn() };
        const { context } = createInspectorSectionContext(stateManager, {
            emit,
            timelineController,
            audioService,
        });
        const container = document.createElement('div');

        renderClipProperties(container, 'clip1', state.project, context);

        const timingInputs = [...container.querySelectorAll('input[type="text"]')];
        timingInputs[0].value = '00:01.500';
        timingInputs[0].dispatchEvent(new Event('input', { bubbles: true }));

        expect(state.project.tracks[0].clips[0].startTime).toBe(1500);
        expect(emit).toHaveBeenCalledWith(APP_EVENTS.TIMELINE_CHANGED);

        emit.mockClear();

        const reverseToggle = container.querySelector('input[type="checkbox"]');
        reverseToggle.checked = true;
        reverseToggle.dispatchEvent(new Event('change', { bubbles: true }));

        expect(state.project.tracks[0].clips[0].props.reverse).toBe(true);
        expect(emit).toHaveBeenCalledWith(APP_EVENTS.TIMELINE_CHANGED);

        const volumeSlider = container.querySelector('#audio-volume-slider');
        volumeSlider.value = '0.8';
        volumeSlider.dispatchEvent(new Event('input', { bubbles: true }));

        expect(state.project.tracks[0].clips[0].props.volume).toBeCloseTo(0.8);
        expect(audioService.setClipVolume).toHaveBeenCalledWith('clip1', 0.8);

        const deleteButton = [...container.querySelectorAll('button')]
            .find(button => button.textContent.includes('Delete Clip'));
        deleteButton.click();

        expect(timelineController.deleteClip).toHaveBeenCalledWith('clip1');
    });

    describe('undo for inspector edits', () => {
        const setup = () => {
            const initial = createInitialState();
            initial.project.tracks[1].clips = [{
                id: 'c1', type: 'chase', startTime: 0, duration: 1000,
                props: { color: '#00ff00', speed: 1, width: 0.1, reverse: false }
            }];
            const stateManager = new StateManager(initial, createAppHistoryOptions());
            const { context } = createInspectorSectionContext(stateManager);
            const container = document.createElement('div');
            const render = () => renderClipProperties(container, 'c1', stateManager.get('project'), context);
            render();
            const clipProps = () => stateManager.get('project').tracks[1].clips[0].props;
            return { stateManager, container, render, clipProps };
        };

        it('records one undo entry for a whole slider drag', () => {
            const { stateManager, container, clipProps } = setup();
            const speedSlider = container.querySelector('input[type="range"]');

            for (const value of ['1.5', '2', '2.5']) {
                speedSlider.value = value;
                speedSlider.dispatchEvent(new Event('input', { bubbles: true }));
            }

            expect(clipProps().speed).toBe(2.5);
            expect(stateManager.getHistoryInfo().undoCount).toBe(1);

            stateManager.undo();
            expect(clipProps().speed).toBe(1);
        });

        it('records an undo entry for a toggle', () => {
            const { stateManager, container, clipProps } = setup();
            const reverseToggle = container.querySelector('input[type="checkbox"]');

            reverseToggle.checked = true;
            reverseToggle.dispatchEvent(new Event('change', { bubbles: true }));

            expect(clipProps().reverse).toBe(true);
            expect(stateManager.getHistoryInfo().undoCount).toBe(1);

            stateManager.undo();
            expect(clipProps().reverse).toBe(false);
        });
    });

    describe('settings the receiver ignores', () => {
        const renderClip = (clip) => {
            const state = {
                project: {
                    settings: { palettes: [{ id: 'p1', name: 'Warm', colors: ['#ff0000', '#ffaa00'] }] },
                    tracks: [{ clips: [clip] }]
                },
                isDirty: false,
            };
            const { context } = createInspectorSectionContext(createStateManager(state));
            const container = document.createElement('div');
            renderClipProperties(container, clip.id, state.project, context);
            return container;
        };

        const sliderCount = (container) => container.querySelectorAll('input[type="range"]').length;

        it.each([
            ['strobe', { color: '#ff0000', rate: 10 }],
            ['rainbowHold', { frequency: 2 }],
            ['sparkle', { color: '#0000ff', density: 0.3 }],
            ['glitch', { color: '#ff0000', color2: '#00ff00', amount: 0.2 }],
        ])('offers no slider for a %s clip from an older project', (type, props) => {
            const container = renderClip({ id: 'c1', type, startTime: 0, duration: 1000, props });

            expect(sliderCount(container)).toBe(0);
            expect(container.textContent).not.toMatch(/rate|frequency|density|amount/i);
        });

        it.each([
            ['heartbeat', { color: '#ff0000', speed: 1 }],
            ['energy', { color: '#ff00ff', color2: '#00ffff', speed: 1 }],
        ])('offers no speed slider for a %s clip', (type, props) => {
            const container = renderClip({ id: 'c1', type, startTime: 0, duration: 1000, props });

            expect(sliderCount(container)).toBe(0);
            expect(container.textContent).not.toMatch(/speed/i);
        });

        it('offers no color for a flash clip, which is always white on the props', () => {
            const container = renderClip({
                id: 'c1', type: 'flash', startTime: 0, duration: 1000,
                props: { color: '#00ff00' }
            });

            expect(container.textContent).not.toMatch(/effect properties/i);
            expect(container.querySelector('input[type="color"]')).toBeNull();
        });

        it('keeps the rainbow speed slider and drops frequency', () => {
            const container = renderClip({
                id: 'c1', type: 'rainbow', startTime: 0, duration: 1000,
                props: { speed: 1, frequency: 2 }
            });

            expect(sliderCount(container)).toBe(1);
            expect(container.textContent).toMatch(/speed/i);
            expect(container.textContent).not.toMatch(/frequency/i);
        });

        it('still offers the settings the receiver does read', () => {
            const container = renderClip({
                id: 'c1', type: 'meteor', startTime: 0, duration: 1000,
                props: { color: '#ffaa00', speed: 1, tailLen: 0.3, reverse: false }
            });

            expect(sliderCount(container)).toBe(2); // speed, tail length
        });
    });
});
