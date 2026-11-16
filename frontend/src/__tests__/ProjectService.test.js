import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ProjectService } from '../services/ProjectService.js';
import { StateManager, createInitialState } from '../core/StateManager.js';

function createStateManager() {
    const initial = createInitialState();
    initial.project.name = 'Demo';
    initial.project.settings.profiles = [];
    initial.project.tracks = [];
    initial.isDirty = true;
    return new StateManager(initial);
}

function createBackend(overrides = {}) {
    return {
        capabilities: {
            fileIO: true,
            exportBinary: true,
            upload: true
        },
        requestSavePath: vi.fn(),
        saveProjectToPath: vi.fn(),
        loadProject: vi.fn(),
        saveBinary: vi.fn(),
        uploadToPico: vi.fn(),
        ...overrides
    };
}

describe('ProjectService', () => {
    let stateManager;
    let audioService;
    let backend;
    let service;

    beforeEach(() => {
        stateManager = createStateManager();
        audioService = {
            getAudioDataURL: vi.fn(),
            loadAudioFromDataURL: vi.fn(),
            clearAll: vi.fn()
        };
        backend = createBackend();
        service = new ProjectService(stateManager, audioService, backend);

        // The test state starts dirty, so load() asks before replacing it.
        // There is no confirm modal in the test DOM, so showConfirm falls
        // back to window.confirm (which happy-dom does not provide); answer
        // "OK" unless a test overrides it.
        window.confirm = vi.fn(() => true);
    });

    it('saves using structured backend results and clears dirty state', async () => {
        stateManager.update(draft => {
            draft.project.tracks = [
                {
                    type: 'audio',
                    clips: [
                        {
                            id: 'clip1',
                            bufferId: 'buffer1',
                            props: { sourceData: 'inline-audio' }
                        }
                    ]
                }
            ];
        }, { skipHistory: true });
        audioService.getAudioDataURL.mockReturnValue('data:audio/wav;base64,UklGRg==');
        backend.saveProjectToPath.mockResolvedValue({ status: 'ok', code: 'saved', message: 'Saved' });

        const result = await service.save('C:/shows/demo.lum');

        expect(result).toEqual({
            success: true,
            message: 'Project Saved',
            path: 'C:/shows/demo.lum'
        });
        expect(stateManager.get('filePath')).toBe('C:/shows/demo.lum');
        expect(stateManager.get('isDirty')).toBe(false);
        expect(backend.saveProjectToPath).toHaveBeenCalledWith(
            'C:/shows/demo.lum',
            expect.any(String),
            { buffer1: 'data:audio/wav;base64,UklGRg==' },
            { allowPrompt: true }
        );
    });

    it('returns the backend message when save fails', async () => {
        backend.saveProjectToPath.mockResolvedValue({
            status: 'error',
            code: 'invalid_path',
            message: 'Error: Invalid path - path must be absolute'
        });

        const result = await service.save('demo.lum');

        expect(result).toEqual({
            success: false,
            message: 'Error: Invalid path - path must be absolute'
        });
        expect(stateManager.get('isDirty')).toBe(true);
    });

    it('treats save warnings as success and surfaces the warning message', async () => {
        backend.saveProjectToPath.mockResolvedValue({
            status: 'warning',
            code: 'saved_with_audio_errors',
            message: 'Saved, but 1 audio file(s) could not be written: decode error for buffer9'
        });

        const result = await service.save('C:/shows/demo.lum');

        expect(result.success).toBe(true);
        expect(result.warning).toBe(true);
        expect(result.message).toContain('audio');
        expect(stateManager.get('isDirty')).toBe(false);
        expect(stateManager.get('filePath')).toBe('C:/shows/demo.lum');
    });

    describe('audio already in the file on disk', () => {
        const SAVED = { status: 'ok', code: 'saved', message: 'Saved' };
        const AUDIO = { buffer1: 'data:audio/wav;base64,AAAA', buffer2: 'data:audio/wav;base64,BBBB' };

        const setAudioClips = (...bufferIds) => stateManager.update(draft => {
            draft.project.tracks = [{
                id: 't1',
                type: 'audio',
                clips: bufferIds.map((bufferId, i) => ({
                    id: `clip${i}`, type: 'audio', startTime: 0, duration: 1000, bufferId, props: {}
                }))
            }];
            draft.isDirty = true;
        }, { skipHistory: true });

        // Arguments of the n-th saveProjectToPath call: audio sent and ids kept.
        const sent = (n) => {
            const [, , audio, options] = backend.saveProjectToPath.mock.calls[n];
            return { audio, keep: options.keepAudioIds || [] };
        };

        beforeEach(() => {
            backend = createBackend({
                capabilities: { fileIO: true, keepSavedAudio: true },
                saveProjectToPath: vi.fn().mockResolvedValue(SAVED)
            });
            service = new ProjectService(stateManager, audioService, backend);
            audioService.getAudioDataURL.mockImplementation(id => AUDIO[id]);
        });

        it('sends audio once, then only what the file does not have yet', async () => {
            setAudioClips('buffer1');
            await service.save('C:/shows/demo.lum');
            expect(sent(0)).toEqual({ audio: { buffer1: AUDIO.buffer1 }, keep: [] });

            setAudioClips('buffer1');
            await service.save('C:/shows/demo.lum');
            expect(sent(1)).toEqual({ audio: {}, keep: ['buffer1'] });

            setAudioClips('buffer1', 'buffer2');
            await service.save('C:/shows/demo.lum');
            expect(sent(2)).toEqual({ audio: { buffer2: AUDIO.buffer2 }, keep: ['buffer1'] });
        });

        it('sends all audio again when saving to a different file', async () => {
            setAudioClips('buffer1');
            await service.save('C:/shows/demo.lum');
            await service.save('C:/shows/copy.lum');

            expect(sent(1)).toEqual({ audio: { buffer1: AUDIO.buffer1 }, keep: [] });
        });

        it('sends all audio again if the file no longer has it', async () => {
            setAudioClips('buffer1');
            await service.save('C:/shows/demo.lum');

            backend.saveProjectToPath
                .mockResolvedValueOnce({ status: 'error', code: 'audio_missing', message: 'gone' })
                .mockResolvedValueOnce(SAVED);
            setAudioClips('buffer1');
            const result = await service.save('C:/shows/demo.lum');

            expect(result.success).toBe(true);
            expect(sent(1)).toEqual({ audio: {}, keep: ['buffer1'] });
            expect(sent(2)).toEqual({ audio: { buffer1: AUDIO.buffer1 }, keep: [] });
            expect(stateManager.get('isDirty')).toBe(false);
        });

        it('does not resend audio that came from the file it loaded', async () => {
            const loaded = { ...createInitialState().project, name: 'Loaded' };
            loaded.tracks = [{
                id: 't1', type: 'audio',
                clips: [{ id: 'c1', type: 'audio', startTime: 0, duration: 1000, bufferId: 'buffer1', props: {} }]
            }];
            backend.loadProject = vi.fn().mockResolvedValue({
                status: 'ok', code: 'loaded', message: 'Loaded',
                projectJson: JSON.stringify(loaded),
                filePath: 'C:/shows/loaded.lum',
                audioFiles: { buffer1: AUDIO.buffer1 }
            });
            await service.load();

            // Even audio the app could not decode stays in the file.
            audioService.getAudioDataURL.mockReturnValue(undefined);
            await service.save();

            expect(sent(0)).toEqual({ audio: {}, keep: ['buffer1'] });
        });

        it('forgets the file after New', async () => {
            setAudioClips('buffer1');
            await service.save('C:/shows/demo.lum');
            await service.createNew(false);

            setAudioClips('buffer1');
            await service.save('C:/shows/demo.lum');

            expect(sent(1)).toEqual({ audio: { buffer1: AUDIO.buffer1 }, keep: [] });
        });

        it('always sends all audio to a backend that cannot reuse it', async () => {
            backend.capabilities.keepSavedAudio = false;
            setAudioClips('buffer1');
            await service.save('C:/shows/demo.lum');
            await service.save('C:/shows/demo.lum');

            expect(sent(1)).toEqual({ audio: { buffer1: AUDIO.buffer1 }, keep: [] });
        });
    });

    it('loads using status-based responses and restores audio assets', async () => {
        const loadedProject = {
            ...createInitialState().project,
            name: 'Loaded Project'
        };
        backend.loadProject.mockResolvedValue({
            status: 'ok',
            code: 'loaded',
            message: 'Loaded',
            projectJson: JSON.stringify(loadedProject),
            filePath: 'loaded.lum',
            audioFiles: {
                buffer1: 'data:audio/wav;base64,UklGRg=='
            }
        });

        const result = await service.load();

        expect(result).toEqual({ success: true, message: 'Project Loaded' });
        expect(stateManager.get('project.name')).toBe('Loaded Project');
        expect(stateManager.get('filePath')).toBe('loaded.lum');
        expect(stateManager.get('isDirty')).toBe(false);
        expect(audioService.loadAudioFromDataURL).toHaveBeenCalledWith(
            'buffer1',
            'data:audio/wav;base64,UklGRg=='
        );
    });

    it('asks before opening over unsaved changes and keeps the project if declined', async () => {
        const confirmSpy = window.confirm.mockReturnValue(false);

        const result = await service.load();

        expect(confirmSpy).toHaveBeenCalledTimes(1);
        expect(result).toEqual({ success: false, message: 'Load cancelled' });
        expect(backend.loadProject).not.toHaveBeenCalled();
        expect(stateManager.get('project.name')).toBe('Demo');
        expect(stateManager.get('isDirty')).toBe(true);
    });

    it('opens without asking when there are no unsaved changes', async () => {
        const confirmSpy = window.confirm.mockReturnValue(false);
        stateManager.update(draft => { draft.isDirty = false; }, { skipHistory: true });
        backend.loadProject.mockResolvedValue({
            status: 'cancelled',
            code: 'cancelled',
            message: 'Load cancelled'
        });

        await service.load();

        expect(confirmSpy).not.toHaveBeenCalled();
        expect(backend.loadProject).toHaveBeenCalledTimes(1);
    });

    describe('playback when opening a project', () => {
        const loadedResponse = () => ({
            status: 'ok',
            code: 'loaded',
            message: 'Loaded',
            projectJson: JSON.stringify({ ...createInitialState().project, name: 'Loaded Project' }),
            filePath: 'loaded.lum',
            audioFiles: {}
        });

        beforeEach(() => {
            audioService.stopPlayback = vi.fn();
        });

        it('stops the old project\'s audio before the new project replaces it', async () => {
            let projectWhenStopped = null;
            audioService.stopPlayback.mockImplementation(() => {
                projectWhenStopped = stateManager.get('project.name');
            });
            backend.loadProject.mockResolvedValue(loadedResponse());

            await service.load();

            expect(audioService.stopPlayback).toHaveBeenCalledTimes(1);
            expect(projectWhenStopped).toBe('Demo');
            expect(stateManager.get('project.name')).toBe('Loaded Project');
            expect(stateManager.get('playback.isPlaying')).toBe(false);
        });

        it('leaves playback alone when the open dialog is cancelled', async () => {
            backend.loadProject.mockResolvedValue({ status: 'cancelled', code: 'cancelled', message: 'Load cancelled' });

            await service.load();

            expect(audioService.stopPlayback).not.toHaveBeenCalled();
        });

        it('leaves playback alone when the file is rejected', async () => {
            backend.loadProject.mockResolvedValue({
                ...loadedResponse(),
                projectJson: JSON.stringify({ name: 'Broken' }) // no tracks array
            });

            const result = await service.load();

            expect(result.success).toBe(false);
            expect(audioService.stopPlayback).not.toHaveBeenCalled();
        });
    });

    it('migrates legacy projects on load', async () => {
        const legacyProject = {
            name: 'Legacy',
            duration: 60000,
            settings: {
                profiles: [{ id: 'p1', name: 'Old', assignedIds: '1-10', ledCount: 60 }]
            },
            propGroups: [],
            tracks: []
        };
        backend.loadProject.mockResolvedValue({
            status: 'ok',
            code: 'loaded',
            message: 'Loaded',
            projectJson: JSON.stringify(legacyProject),
            filePath: 'legacy.lum',
            audioFiles: {}
        });

        const result = await service.load();

        expect(result).toEqual({ success: true, message: 'Project Loaded' });
        const project = stateManager.get('project');
        expect(project.version).toBe('1.0.0');
        expect(project.cues).toHaveLength(4);
        expect(project.settings.palettes.length).toBeGreaterThan(0);
        expect(project.settings.patch).toEqual({});
        expect(project.settings.fieldLayout).toEqual({});

        // Legacy profile gains firmware fields with defaults
        const profile = project.settings.profiles[0];
        expect(profile.ledType).toBe(0);
        expect(profile.brightnessCap).toBe(255);
        expect(profile.ledCount).toBe(60);
    });

    it('rejects structurally invalid project files', async () => {
        backend.loadProject.mockResolvedValue({
            status: 'ok',
            code: 'loaded',
            message: 'Loaded',
            projectJson: JSON.stringify({ name: 'Broken' }), // no tracks array
            filePath: 'broken.lum',
            audioFiles: {}
        });

        const result = await service.load();

        expect(result.success).toBe(false);
        expect(result.message).toContain('Invalid project file');
        expect(stateManager.get('project.name')).not.toBe('Broken');
        expect(audioService.loadAudioFromDataURL).not.toHaveBeenCalled();
    });

    it('treats cancelled loads as a non-success without parsing project data', async () => {
        backend.loadProject.mockResolvedValue({
            status: 'cancelled',
            code: 'cancelled',
            message: 'Load cancelled'
        });

        const result = await service.load();

        expect(result).toEqual({ success: false, message: 'Load cancelled' });
        expect(audioService.loadAudioFromDataURL).not.toHaveBeenCalled();
    });

    it('exports binary when the backend returns an ok status', async () => {
        backend.saveBinary.mockResolvedValue({ status: 'ok', code: 'saved', message: 'OK' });

        const result = await service.exportBinary();

        expect(result).toEqual({ success: true, message: 'Binary Exported' });
    });

    it('treats upload warnings as successful user-visible outcomes', async () => {
        backend.uploadToPico.mockResolvedValue({
            status: 'warning',
            code: 'manual_eject_required',
            message: 'Success! Uploaded 42 events to E:/. Manual eject required.'
        });

        const result = await service.uploadToDevice();

        expect(result).toEqual({
            success: true,
            message: 'Success! Uploaded 42 events to E:/. Manual eject required.'
        });
    });

    it('reports why auto-save cannot run yet', () => {
        stateManager.update(draft => { draft.filePath = null; }, { skipHistory: true });
        expect(service.getAutoSaveBlocker()).toBe('Starts after the project is first saved.');

        stateManager.update(draft => { draft.filePath = 'show.lum'; }, { skipHistory: true });
        expect(service.getAutoSaveBlocker()).toBeNull();

        backend.autoSaveBlocker = vi.fn(() => 'No handle');
        expect(service.getAutoSaveBlocker()).toBe('No handle');
        expect(backend.autoSaveBlocker).toHaveBeenCalledWith('show.lum');
    });
});
