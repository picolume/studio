/**
 * ProjectService - Handles project save/load/new operations
 *
 * Responsibilities:
 * - Save projects to disk
 * - Load projects from disk
 * - Create new projects
 * - Export binary files
 * - Upload to devices
 */

import { createInitialState, migrateProjectProfiles, createDefaultCues, DEFAULT_PALETTES } from '../core/StateManager.js';
import { validateProject } from '../core/validators.js';
import { getBackend } from '../core/Backend.js';
import { showConfirm, findProfileOverlaps, formatProfileOverlaps } from '../utils.js';

export class ProjectService {
    constructor(stateManager, audioService, backend = getBackend(), appEvents = null) {
        this.stateManager = stateManager;
        this.audioService = audioService;
        this.backend = backend;
        this.appEvents = appEvents;

        // Which audio the file on disk is known to hold: the path last saved to
        // or loaded from, and the audio ids in it. A save to that same path
        // sends only audio the file does not have yet (when the backend can
        // reuse the rest), instead of every audio file every time.
        this._savedAudio = { path: null, ids: new Set() };
    }

    /**
     * Save project to specified path
     * @param {string} path - File path (optional, will prompt if not provided)
     * @param {boolean} forceSaveAs - Force "Save As" dialog
     * @param {boolean} silent - Suppress success notification
     * @param {{allowPrompt?: boolean}} options - Optional save behavior overrides
     * @returns {Promise<{success: boolean, message: string, path?: string}>}
     */
    async save(path = null, forceSaveAs = false, silent = false, options = {}) {
        try {
            if (!this.backend?.capabilities?.fileIO) {
                return { success: false, message: 'Save is not available in the online version' };
            }

            const allowPrompt = options?.allowPrompt !== false;

            let targetPath = path || this.stateManager.get('filePath');

            // Request path if needed
            if (forceSaveAs || !targetPath) {
                if (!allowPrompt) {
                    return { success: false, message: 'Auto-save skipped: no save path yet' };
                }
                targetPath = await this.backend.requestSavePath();
                if (!targetPath) {
                    return { success: false, message: 'Save cancelled' };
                }
            }

            // Prepare project data, leaving out audio the file already holds
            let projectData = this._prepareProjectForSave(targetPath);
            const saveOptions = () => (
                projectData.keepAudioIds.length > 0
                    ? { allowPrompt, keepAudioIds: projectData.keepAudioIds }
                    : { allowPrompt }
            );

            // Call backend to save
            let result = await this.backend.saveProjectToPath(
                targetPath,
                JSON.stringify(projectData.project),
                projectData.audio,
                saveOptions()
            );

            // The file on disk no longer has the audio we expected (moved,
            // replaced or edited outside Studio). Nothing was written; save
            // again sending all the audio.
            if (result?.code === 'audio_missing' && projectData.keepAudioIds.length > 0) {
                this._savedAudio = { path: null, ids: new Set() };
                projectData = this._prepareProjectForSave(targetPath);
                result = await this.backend.saveProjectToPath(
                    targetPath,
                    JSON.stringify(projectData.project),
                    projectData.audio,
                    saveOptions()
                );
            }

            if (result?.status === 'ok' || result?.status === 'warning') {
                // A warning means some audio may not have been written, so
                // only a clean save is trusted for reuse next time.
                this._savedAudio = result.status === 'ok'
                    ? { path: targetPath, ids: new Set([...Object.keys(projectData.audio), ...projectData.keepAudioIds]) }
                    : { path: null, ids: new Set() };

                // Update state
                this.stateManager.update(draft => {
                    draft.filePath = targetPath;
                    draft.isDirty = false;
                }, { skipHistory: true });

                if (result.status === 'warning') {
                    // Saved, but something (e.g. an audio file) was dropped.
                    return {
                        success: true,
                        warning: true,
                        message: result.message || 'Saved with warnings',
                        path: targetPath
                    };
                }

                return {
                    success: true,
                    message: silent ? '' : 'Project Saved',
                    path: targetPath
                };
            }

            return { success: false, message: result?.message || 'Save failed' };
        } catch (error) {
            return {
                success: false,
                message: `Save Error: ${error.message || error}`
            };
        }
    }

    /**
     * Load project from disk
     * @param {boolean} confirm - Whether to confirm if there are unsaved changes
     * @returns {Promise<{success: boolean, message: string}>}
     */
    async load(confirm = true) {
        try {
            if (!this.backend?.capabilities?.fileIO) {
                return { success: false, message: 'Load is not available in the online version' };
            }

            // Opening replaces the current project, so ask first (same as New).
            if (confirm && this.stateManager.get('isDirty')) {
                const shouldContinue = await showConfirm(
                    'You have unsaved changes. Open another project anyway?'
                );
                if (!shouldContinue) {
                    return { success: false, message: 'Load cancelled' };
                }
            }

            const result = await this.backend.loadProject();

            if (!result || result.status === 'cancelled') {
                return { success: false, message: result?.message || 'Load cancelled' };
            }

            if (result.status === 'error') {
                return { success: false, message: result.message || 'Load failed' };
            }

            // Parse the project JSON string from the response
            const project = JSON.parse(result.projectJson);

            // Validate project data before it can reach app state
            if (!project || typeof project !== 'object') {
                return { success: false, message: 'Invalid project file' };
            }
            const validation = validateProject(project);
            if (!validation.valid) {
                return {
                    success: false,
                    message: `Invalid project file: ${validation.errors.join('; ')}`
                };
            }

            this._migrateProject(project);

            // The file is good and is about to replace the current project, so
            // stop its audio now. Replacing the state alone would leave the old
            // project's audio playing with nothing left to stop it. (Not done
            // earlier: cancelling the dialog should not interrupt playback.)
            this.audioService.stopPlayback?.();

            // Replace state with loaded project FIRST
            const newState = createInitialState();
            newState.project = project;
            newState.filePath = result.filePath;
            newState.isDirty = false;

            this.stateManager.replaceState(newState, true);

            // The file just read holds exactly this audio.
            this._savedAudio = {
                path: result.filePath || null,
                ids: new Set(Object.keys(result.audioFiles || {}))
            };

            // Load audio assets AFTER state is replaced (so they don't get wiped)
            if (result.audioFiles) {
                for (const bufferId of Object.keys(result.audioFiles)) {
                    try {
                        await this.audioService.loadAudioFromDataURL(
                            bufferId,
                            result.audioFiles[bufferId]
                        );
                    } catch (err) {
                        console.error(`Failed to load audio buffer ${bufferId}:`, err);
                    }
                }
            }

            return { success: true, message: 'Project Loaded' };
        } catch (error) {
            return {
                success: false,
                message: `Load Error: ${error.message || error}`
            };
        }
    }

    /**
     * Create new project
     * @param {boolean} confirm - Whether to confirm if there are unsaved changes
     * @returns {Promise<{success: boolean, message: string}>}
     */
    async createNew(confirm = true) {
        // Check for unsaved changes
        if (confirm && this.stateManager.get('isDirty')) {
            const shouldContinue = await showConfirm(
                'You have unsaved changes. Create new project anyway?'
            );
            if (!shouldContinue) {
                return { success: false, message: 'New project cancelled' };
            }
        }

        // Stop playback if playing
        const isPlaying = this.stateManager.get('playback.isPlaying');
        if (isPlaying) {
            this.audioService.stopPlayback?.();
        }

        // Clear audio assets
        this.audioService.clearAll();
        this._savedAudio = { path: null, ids: new Set() };

        // Reset to initial state
        const newState = createInitialState();
        this.stateManager.replaceState(newState, true);

        return { success: true, message: 'New Project Created' };
    }

    /**
     * Export project as binary
     * @returns {Promise<{success: boolean, message: string}>}
     */
    async exportBinary() {
        try {
            if (!this.backend?.capabilities?.exportBinary) {
                return { success: false, message: 'Export is not available in the online version' };
            }

            const project = this.stateManager.get('project');

            // Check for profile overlaps before export
            const profiles = project?.settings?.profiles || [];
            const conflicts = findProfileOverlaps(profiles);
            if (conflicts.length > 0) {
                const message = formatProfileOverlaps(conflicts, profiles);
                return {
                    success: false,
                    message: `Cannot export: Hardware profile conflicts detected.\n\n${message}\n\nPlease fix overlapping prop assignments in Settings before exporting.`
                };
            }

            const result = await this.backend.saveBinary(
                JSON.stringify(project)
            );

            if (result?.status === 'ok') {
                return { success: true, message: 'Binary Exported' };
            }

            return { success: false, message: result?.message || 'Export failed' };
        } catch (error) {
            return {
                success: false,
                message: `Export Error: ${error.message || error}`
            };
        }
    }

    /**
     * Upload project to PicoLume device
     * @returns {Promise<{success: boolean, message: string}>}
     */
    async uploadToDevice() {
        try {
            if (!this.backend?.capabilities?.upload) {
                return { success: false, message: 'Upload is not available in the online version' };
            }

            const project = this.stateManager.get('project');

            // Check for profile overlaps before upload
            const profiles = project?.settings?.profiles || [];
            const conflicts = findProfileOverlaps(profiles);
            if (conflicts.length > 0) {
                const message = formatProfileOverlaps(conflicts, profiles);
                return {
                    success: false,
                    message: `Cannot upload: Hardware profile conflicts detected.\n\n${message}\n\nPlease fix overlapping prop assignments in Settings before uploading.`
                };
            }

            const result = await this.backend.uploadToPico(
                JSON.stringify(project)
            );

            if (result?.status === 'ok' || result?.status === 'warning') {
                return { success: true, message: result.message };
            }

            return { success: false, message: result?.message || 'Upload failed' };
        } catch (error) {
            return {
                success: false,
                message: `Upload Error: ${error.message || error}`
            };
        }
    }

    /**
     * Check if there are unsaved changes
     * @returns {boolean}
     */
    hasUnsavedChanges() {
        return this.stateManager.get('isDirty') === true;
    }

    /**
     * Get current project name
     * @returns {string}
     */
    getProjectName() {
        return this.stateManager.get('project.name') || 'Untitled';
    }

    /**
     * Get current file path
     * @returns {string|null}
     */
    getFilePath() {
        return this.stateManager.get('filePath');
    }

    /**
     * Explain why auto-save can't run for the current project, if it can't.
     * @returns {string|null} User-facing reason, or null when auto-save can run
     */
    getAutoSaveBlocker() {
        if (!this.backend?.capabilities?.fileIO) return 'Not available.';
        const filePath = this.stateManager.get('filePath');
        if (!filePath) return 'Starts after the project is first saved.';
        return this.backend.autoSaveBlocker?.(filePath) ?? null;
    }

    // ==================== Private Methods ====================

    /**
     * Migrate a loaded project (possibly from an older version) to the
     * current format, filling in any missing structures in place.
     * @private
     */
    _migrateProject(project) {
        if (!project.version) {
            project.version = '1.0.0';
        }

        project.settings = migrateProjectProfiles({
            profiles: [],
            patch: {},
            fieldLayout: {},
            palettes: DEFAULT_PALETTES.map(p => ({ ...p })),
            ...(project.settings || {})
        });

        if (!Array.isArray(project.propGroups)) {
            project.propGroups = [];
        }
        if (!Array.isArray(project.cues) || project.cues.length === 0) {
            project.cues = createDefaultCues();
        }
    }

    /**
     * Prepare project data for saving
     * @param {string} [targetPath] - Where the project is being saved. Audio
     *   the file at this path already holds is listed in keepAudioIds instead
     *   of being included in audio, when the backend can reuse it.
     * @returns {{project: Object, audio: Object<string, string>, keepAudioIds: string[]}}
     * @private
     */
    _prepareProjectForSave(targetPath = null) {
        const project = JSON.parse(
            JSON.stringify(this.stateManager.get('project'))
        );
        const audio = {};
        const keep = new Set();

        const canKeep = this.backend?.capabilities?.keepSavedAudio === true
            && Boolean(targetPath)
            && this._savedAudio.path === targetPath;

        // Extract audio library references
        project.tracks.forEach(track => {
            if (track.type === 'audio') {
                track.clips.forEach(clip => {
                    if (!clip.bufferId) return;

                    if (canKeep && this._savedAudio.ids.has(clip.bufferId)) {
                        keep.add(clip.bufferId);
                    } else {
                        const audioData = this.audioService.getAudioDataURL(clip.bufferId);
                        if (!audioData) return;
                        audio[clip.bufferId] = audioData;
                    }

                    clip.props.audioSrcPath = `audio/${clip.bufferId}.bin`;
                    delete clip.props.sourceData;
                });
            }
        });

        return { project, audio, keepAudioIds: [...keep] };
    }
}
