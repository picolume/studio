import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { StateManager, createInitialState, createAppHistoryOptions, DEFAULT_PALETTES, createPalette } from '../core/StateManager.js';

describe('StateManager', () => {
    let manager;

    beforeEach(() => {
        manager = new StateManager({
            count: 0,
            user: { name: 'Alice', age: 30 },
            items: [1, 2, 3]
        });
    });

    describe('Basic State Access', () => {
        it('should return current state', () => {
            expect(manager.state).toEqual({
                count: 0,
                user: { name: 'Alice', age: 30 },
                items: [1, 2, 3]
            });
        });

        it('should get value by path', () => {
            expect(manager.get('count')).toBe(0);
            expect(manager.get('user.name')).toBe('Alice');
            expect(manager.get('user.age')).toBe(30);
        });

        it('should return undefined for non-existent path', () => {
            expect(manager.get('foo.bar.baz')).toBeUndefined();
        });

        it('should freeze state to prevent direct mutation', () => {
            expect(() => {
                manager.state.count = 10;
            }).toThrow();
        });
    });

    describe('State Updates', () => {
        it('should update state immutably', () => {
            const oldState = manager.state;

            manager.update(draft => {
                draft.count = 42;
            });

            expect(manager.state.count).toBe(42);
            expect(oldState.count).toBe(0); // Old state unchanged
            expect(oldState).not.toBe(manager.state); // Different reference
        });

        it('should update nested properties', () => {
            manager.update(draft => {
                draft.user.age = 31;
            });

            expect(manager.get('user.age')).toBe(31);
        });

        it('should update arrays', () => {
            manager.update(draft => {
                draft.items.push(4);
            });

            expect(manager.state.items).toEqual([1, 2, 3, 4]);
        });

        it('should set value by path', () => {
            manager.set('count', 100);
            expect(manager.get('count')).toBe(100);

            manager.set('user.name', 'Bob');
            expect(manager.get('user.name')).toBe('Bob');
        });
    });

    describe('Observers', () => {
        it('should notify global listeners on state change', () => {
            const listener = vi.fn();
            manager.subscribe(listener);

            manager.update(draft => {
                draft.count = 5;
            });

            expect(listener).toHaveBeenCalledTimes(1);
            expect(listener).toHaveBeenCalledWith(
                expect.objectContaining({ count: 5 }),
                expect.objectContaining({ count: 0 })
            );
        });

        it('should notify path-specific listeners', () => {
            const countListener = vi.fn();
            const nameListener = vi.fn();

            manager.subscribeTo('count', countListener);
            manager.subscribeTo('user.name', nameListener);

            manager.update(draft => {
                draft.count = 10;
            });

            expect(countListener).toHaveBeenCalledWith(10, 0);
            expect(nameListener).not.toHaveBeenCalled(); // user.name didn't change
        });

        it('should not notify if value unchanged', () => {
            const listener = vi.fn();
            manager.subscribeTo('count', listener);

            manager.update(draft => {
                draft.user.name = 'Bob'; // Changed user.name, not count
            });

            expect(listener).not.toHaveBeenCalled();
        });

        it('should allow unsubscribe', () => {
            const listener = vi.fn();
            const unsubscribe = manager.subscribe(listener);

            manager.update(draft => { draft.count = 1; });
            expect(listener).toHaveBeenCalledTimes(1);

            unsubscribe();

            manager.update(draft => { draft.count = 2; });
            expect(listener).toHaveBeenCalledTimes(1); // Not called again
        });

        it('should handle errors in listeners gracefully', () => {
            const badListener = vi.fn(() => {
                throw new Error('Listener error');
            });
            const goodListener = vi.fn();

            manager.subscribe(badListener);
            manager.subscribe(goodListener);

            // Should not throw
            expect(() => {
                manager.update(draft => { draft.count = 5; });
            }).not.toThrow();

            expect(goodListener).toHaveBeenCalled();
        });
    });

    describe('Undo/Redo', () => {
        it('should undo state changes', () => {
            manager.update(draft => { draft.count = 1; });
            manager.update(draft => { draft.count = 2; });
            manager.update(draft => { draft.count = 3; });

            expect(manager.state.count).toBe(3);

            manager.undo();
            expect(manager.state.count).toBe(2);

            manager.undo();
            expect(manager.state.count).toBe(1);
        });

        it('should redo undone changes', () => {
            manager.update(draft => { draft.count = 1; });
            manager.update(draft => { draft.count = 2; });

            manager.undo();
            expect(manager.state.count).toBe(1);

            manager.redo();
            expect(manager.state.count).toBe(2);
        });

        it('should clear redo stack on new action', () => {
            manager.update(draft => { draft.count = 1; });
            manager.update(draft => { draft.count = 2; });

            manager.undo();
            expect(manager.getHistoryInfo().canRedo).toBe(true);

            manager.update(draft => { draft.count = 99; });
            expect(manager.getHistoryInfo().canRedo).toBe(false);
        });

        it('should return false when nothing to undo/redo', () => {
            expect(manager.undo()).toBe(false);
            expect(manager.redo()).toBe(false);
        });

        it('should provide history info', () => {
            const info1 = manager.getHistoryInfo();
            expect(info1.undoCount).toBe(0);
            expect(info1.canUndo).toBe(false);

            manager.update(draft => { draft.count = 1; });

            const info2 = manager.getHistoryInfo();
            expect(info2.undoCount).toBe(1);
            expect(info2.canUndo).toBe(true);
        });

        it('should skip history when requested', () => {
            manager.update(draft => { draft.count = 1; }, { skipHistory: true });

            expect(manager.getHistoryInfo().undoCount).toBe(0);
            expect(manager.undo()).toBe(false);
        });

        it('should notify listeners on undo/redo', () => {
            const listener = vi.fn();
            manager.subscribe(listener);

            manager.update(draft => { draft.count = 5; });
            listener.mockClear();

            manager.undo();
            expect(listener).toHaveBeenCalledTimes(1);
        });

        it('should clear history', () => {
            manager.update(draft => { draft.count = 1; });
            manager.update(draft => { draft.count = 2; });

            expect(manager.getHistoryInfo().undoCount).toBe(2);

            manager.clearHistory();

            expect(manager.getHistoryInfo().undoCount).toBe(0);
            expect(manager.undo()).toBe(false);
        });
    });

    describe('Coalesced history (one undo entry per gesture)', () => {
        beforeEach(() => {
            vi.useFakeTimers();
            vi.setSystemTime(new Date('2026-01-01T00:00:00Z'));
        });

        afterEach(() => {
            vi.useRealTimers();
        });

        const setCount = (value, coalesceKey) =>
            manager.update(draft => { draft.count = value; }, coalesceKey ? { coalesceKey } : {});

        it('records one entry for a run of updates with the same key', () => {
            for (const value of [1, 2, 3, 4]) {
                setCount(value, 'slider');
                vi.advanceTimersByTime(50);
            }

            expect(manager.getHistoryInfo().undoCount).toBe(1);
            manager.undo();
            expect(manager.get('count')).toBe(0);
        });

        it('starts a new entry when the key changes', () => {
            setCount(1, 'slider-a');
            manager.update(draft => { draft.user.age = 31; }, { coalesceKey: 'slider-b' });
            setCount(2, 'slider-a');

            expect(manager.getHistoryInfo().undoCount).toBe(3);
        });

        it('starts a new entry after a pause', () => {
            setCount(1, 'slider');
            vi.advanceTimersByTime(1500);
            setCount(2, 'slider');

            expect(manager.getHistoryInfo().undoCount).toBe(2);
            manager.undo();
            expect(manager.get('count')).toBe(1);
        });

        it('is not interrupted by updates that skip history', () => {
            setCount(1, 'slider');
            manager.update(draft => { draft.items = [9]; }, { skipHistory: true });
            setCount(2, 'slider');

            expect(manager.getHistoryInfo().undoCount).toBe(1);
        });

        it('starts a new entry after an ordinary edit or an undo', () => {
            setCount(1, 'slider');
            setCount(5);          // ordinary edit
            setCount(6, 'slider');
            expect(manager.getHistoryInfo().undoCount).toBe(3);

            manager.undo();
            setCount(7, 'slider'); // same key straight after an undo
            expect(manager.getHistoryInfo().undoCount).toBe(3);
            manager.undo();
            expect(manager.get('count')).toBe(5);
        });

        it('clears redo like any other edit', () => {
            setCount(1);
            manager.undo();
            expect(manager.getHistoryInfo().canRedo).toBe(true);

            setCount(2, 'slider');
            expect(manager.getHistoryInfo().canRedo).toBe(false);
        });
    });

    describe('App history (undo restores the project only)', () => {
        let app;

        const addClip = (id) => app.update(draft => {
            draft.project.tracks[1].clips.push({ id, type: 'solid', startTime: 0, duration: 1000, props: {} });
            draft.isDirty = true;
        });

        // What a successful save does to state.
        const markSaved = (filePath) => app.update(draft => {
            draft.filePath = filePath;
            draft.isDirty = false;
        }, { skipHistory: true });

        beforeEach(() => {
            app = new StateManager(createInitialState(), createAppHistoryOptions());
        });

        it('marks the project dirty when an edit is undone after a save', () => {
            addClip('c1');
            markSaved('C:/shows/demo.lum');

            app.undo();

            expect(app.get('project.tracks')[1].clips).toHaveLength(0);
            expect(app.get('isDirty')).toBe(true);
        });

        it('keeps the file path when undoing past the first save', () => {
            addClip('c1');
            markSaved('C:/shows/demo.lum');

            app.undo();

            expect(app.get('filePath')).toBe('C:/shows/demo.lum');
        });

        it('marks the project dirty on redo as well', () => {
            addClip('c1');
            app.undo();
            markSaved('C:/shows/demo.lum');

            app.redo();

            expect(app.get('project.tracks')[1].clips).toHaveLength(1);
            expect(app.get('isDirty')).toBe(true);
            expect(app.get('filePath')).toBe('C:/shows/demo.lum');
        });

        it('leaves playback, zoom and loaded audio alone', () => {
            addClip('c1');
            app.update(draft => {
                draft.playback.isPlaying = true;
                draft.playback.currentTime = 4200;
                draft.ui.zoom = 120;
                draft.audioLibrary.audio_1 = 'data:audio/wav;base64,UklGRg==';
            }, { skipHistory: true });

            app.undo();

            expect(app.get('playback.isPlaying')).toBe(true);
            expect(app.get('playback.currentTime')).toBe(4200);
            expect(app.get('ui.zoom')).toBe(120);
            expect(app.get('audioLibrary.audio_1')).toBe('data:audio/wav;base64,UklGRg==');
        });

        it('drops selected clips that no longer exist after undo', () => {
            addClip('c1');
            addClip('c2');
            app.update(draft => { draft.selection = ['c1', 'c2']; }, { skipHistory: true });

            app.undo();

            expect(app.get('selection')).toEqual(['c1']);
        });

        it('still freezes the restored state', () => {
            addClip('c1');
            app.undo();

            expect(Object.isFrozen(app.state)).toBe(true);
            expect(Object.isFrozen(app.get('selection'))).toBe(true);
        });
    });

    describe('Replace State', () => {
        it('should replace entire state', () => {
            manager.replaceState({
                count: 999,
                user: { name: 'Charlie', age: 40 },
                items: [10, 20]
            });

            expect(manager.state.count).toBe(999);
            expect(manager.get('user.name')).toBe('Charlie');
        });

        it('should clear history by default when replacing', () => {
            manager.update(draft => { draft.count = 5; });
            expect(manager.getHistoryInfo().undoCount).toBe(1);

            manager.replaceState({ count: 0 });

            expect(manager.getHistoryInfo().undoCount).toBe(0);
        });

        it('should preserve history if requested', () => {
            manager.update(draft => { draft.count = 5; });

            manager.replaceState({ count: 10 }, false);

            expect(manager.getHistoryInfo().undoCount).toBe(1);
        });

        it('should notify listeners when replacing', () => {
            const listener = vi.fn();
            manager.subscribe(listener);

            manager.replaceState({ count: 100 });

            expect(listener).toHaveBeenCalled();
        });
    });

    describe('Deep Cloning', () => {
        it('should handle nested objects', () => {
            const complex = new StateManager({
                a: {
                    b: {
                        c: { value: 1 }
                    }
                }
            });

            complex.update(draft => {
                draft.a.b.c.value = 2;
            });

            expect(complex.get('a.b.c.value')).toBe(2);
        });

        it('should handle arrays of objects', () => {
            const arrayState = new StateManager({
                items: [
                    { id: 1, name: 'First' },
                    { id: 2, name: 'Second' }
                ]
            });

            arrayState.update(draft => {
                draft.items[0].name = 'Updated';
            });

            expect(arrayState.state.items[0].name).toBe('Updated');
        });

        it('should preserve Date objects', () => {
            const date = new Date('2025-01-01');
            const dateState = new StateManager({ timestamp: date });

            dateState.update(draft => {
                draft.count = 1;
            });

            expect(dateState.state.timestamp).toBeInstanceOf(Date);
            expect(dateState.state.timestamp.getTime()).toBe(date.getTime());
        });

        it('should not clone binary data', () => {
            const buffer = new ArrayBuffer(8);
            const binaryState = new StateManager({ buffer });

            binaryState.update(draft => {
                draft.count = 1;
            });

            // Same reference (not cloned)
            expect(binaryState.state.buffer).toBe(buffer);
        });
    });
});

describe('createInitialState', () => {
    it('should create valid initial state structure', () => {
        const state = createInitialState();

        expect(state).toHaveProperty('project');
        expect(state.project).toHaveProperty('version');
        expect(state.project.version).toBe('1.0.0');
        expect(state.project).toHaveProperty('tracks');
        expect(state).toHaveProperty('playback');
        expect(state).toHaveProperty('ui');
        expect(state).toHaveProperty('audio');
    });

    it('should have default tracks', () => {
        const state = createInitialState();

        expect(state.project.tracks).toHaveLength(2);
        expect(state.project.tracks[0].type).toBe('audio');
        expect(state.project.tracks[1].type).toBe('led');
    });

    it('should have color palettes', () => {
        const state = createInitialState();

        expect(state.project.settings.palettes).toBeDefined();
        expect(Array.isArray(state.project.settings.palettes)).toBe(true);
        expect(state.project.settings.palettes.length).toBeGreaterThan(0);
    });
});

describe('Color Palettes', () => {
    describe('DEFAULT_PALETTES', () => {
        it('should have expected built-in palettes', () => {
            expect(DEFAULT_PALETTES).toBeDefined();
            expect(Array.isArray(DEFAULT_PALETTES)).toBe(true);
            expect(DEFAULT_PALETTES.length).toBeGreaterThanOrEqual(4);
        });

        it('should have valid palette structure', () => {
            for (const palette of DEFAULT_PALETTES) {
                expect(palette).toHaveProperty('id');
                expect(palette).toHaveProperty('name');
                expect(palette).toHaveProperty('colors');
                expect(palette).toHaveProperty('builtin');
                expect(palette.builtin).toBe(true);
                expect(Array.isArray(palette.colors)).toBe(true);
                expect(palette.colors.length).toBeGreaterThan(0);
            }
        });

        it('should have Warm palette', () => {
            const warm = DEFAULT_PALETTES.find(p => p.name === 'Warm');
            expect(warm).toBeDefined();
            expect(warm.colors.length).toBeGreaterThan(0);
        });

        it('should have Cool palette', () => {
            const cool = DEFAULT_PALETTES.find(p => p.name === 'Cool');
            expect(cool).toBeDefined();
            expect(cool.colors.length).toBeGreaterThan(0);
        });

        it('should have unique palette IDs', () => {
            const ids = DEFAULT_PALETTES.map(p => p.id);
            const uniqueIds = new Set(ids);
            expect(uniqueIds.size).toBe(ids.length);
        });

        it('should have valid hex colors', () => {
            const hexRegex = /^#[0-9A-Fa-f]{6}$/;
            for (const palette of DEFAULT_PALETTES) {
                for (const color of palette.colors) {
                    expect(color).toMatch(hexRegex);
                }
            }
        });
    });

    describe('createPalette', () => {
        it('should create a palette with given name', () => {
            const palette = createPalette('My Custom');
            expect(palette.name).toBe('My Custom');
        });

        it('should create palette with given colors', () => {
            const colors = ['#FF0000', '#00FF00', '#0000FF'];
            const palette = createPalette('Test', colors);
            expect(palette.colors).toEqual(colors);
        });

        it('should create palette with default colors if none provided', () => {
            const palette = createPalette('Default Test');
            expect(palette.colors).toEqual(['#FFFFFF', '#000000']);
        });

        it('should generate unique ID', async () => {
            const palette1 = createPalette('A');
            // Small delay to ensure Date.now() returns a different value
            await new Promise(resolve => setTimeout(resolve, 1));
            const palette2 = createPalette('B');
            expect(palette1.id).not.toBe(palette2.id);
        });

        it('should mark custom palettes as not builtin', () => {
            const palette = createPalette('Custom');
            expect(palette.builtin).toBe(false);
        });

        it('should have ID starting with pal_', () => {
            const palette = createPalette('Test');
            expect(palette.id.startsWith('pal_')).toBe(true);
        });

        it('should not mutate input colors array', () => {
            const colors = ['#FF0000', '#00FF00'];
            const palette = createPalette('Test', colors);
            palette.colors.push('#0000FF');
            expect(colors).toHaveLength(2);
        });
    });
});
