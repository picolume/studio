import { APP_EVENTS, subscribeAppEvent } from '../core/AppEventHub.js';
import { countShowEvents, formatClipBudget } from '../core/firmwareEffects.js';

export function setupProjectWorkflow(options = {}) {
    const {
        appEvents,
        stateManager,
        projectService,
        cueController,
        errorHandler,
        els,
        timeline,
        showConfirm,
        formatPicoStatus,
        onSelectionChanged = null
    } = options;

    const statusEls = {
        project: document.getElementById('status-project'),
        dirty: document.getElementById('status-dirty'),
        pico: document.getElementById('status-pico'),
        selection: document.getElementById('status-selection'),
        snap: document.getElementById('status-snap'),
        grid: document.getElementById('status-grid'),
        clips: document.getElementById('status-clips'),
    };

    const uploadModal = document.getElementById('upload-modal');
    const uploadMessage = document.getElementById('upload-message');
    const uploadButtonIcon = els.btnUpload?.querySelector('i') || null;
    const uploadButtonLabel = els.btnUpload?.querySelector('span') || null;
    const uploadButtonDefaultIconClass = uploadButtonIcon?.className || 'fas fa-microchip';
    const uploadButtonDefaultLabel = uploadButtonLabel?.textContent || 'Upload';

    let uploadInProgress = false;
    let picoStatusText = 'Pico: Not detected';
    let picoStatusTitle = 'No PicoLume device detected';

    const setUploadStatus = (message) => {
        if (!uploadMessage) return;
        const text = String(message || '').trim();
        if (text) uploadMessage.textContent = text;
    };

    const setUploadUiBusy = (busy) => {
        uploadInProgress = busy;

        uploadModal?.setAttribute('aria-hidden', String(!busy));

        if (busy) {
            document.body?.setAttribute('aria-busy', 'true');
            setUploadStatus('Preparing upload...');
        } else {
            document.body?.removeAttribute('aria-busy');
        }

        if (els.btnUpload) {
            els.btnUpload.disabled = busy;
        }

        if (uploadButtonIcon) {
            uploadButtonIcon.className = busy ? 'fas fa-spinner fa-spin' : uploadButtonDefaultIconClass;
        }

        if (uploadButtonLabel) {
            uploadButtonLabel.textContent = busy ? 'Uploading...' : uploadButtonDefaultLabel;
        }
    };

    try {
        if (window.runtime?.EventsOn) {
            window.runtime.EventsOn('upload:status', (message) => {
                if (!uploadInProgress) return;
                setUploadStatus(message);
            });
            window.runtime.EventsOn('upload:manual-eject', async (payload) => {
                const drive = payload?.drive ? String(payload.drive) : '';
                const reason = payload?.reason ? String(payload.reason) : '';

                // Studio waits up to 20 seconds for receivers to drop off after
                // the reset, so this can arrive after the upload has finished.
                // Use a toast then: the shared confirm dialog may be in use.
                if (!uploadInProgress) {
                    const where = drive ? ` on ${drive}` : '';
                    errorHandler.warning(`A receiver${where} did not reload after the upload. Safely eject it to load the new show.`);
                    return;
                }

                let title = 'Manual Eject Required';
                let explanation = '';

                if (reason.startsWith('PORT_LOCKED:')) {
                    const port = reason.split(':')[1] || 'serial port';
                    title = 'Serial Port In Use';
                    explanation = `Another application is using ${port}.\n\nClose any other application that utilizes the serial port (i.e. Arduino IDE, PuTTY, Serial Monitor...) then try uploading again.`;
                } else if (reason === 'RESET_FAILED') {
                    explanation = 'The device did not respond to the reset command.';
                } else if (reason) {
                    explanation = reason;
                }

                const driveText = drive ? ` (${drive})` : '';
                const message = [
                    `Upload complete${driveText}, but auto-reset failed.`,
                    ' ',
                    explanation,
                    ' ',
                    'Alternatively, you can Safely eject the Pico drive. This will flush and load the show.bin file',
                ].filter(Boolean).join('\n');

                await showConfirm(message, title);
            });
        }
    } catch { }

    const formatGridSize = (ms) => {
        const n = Number(ms);
        if (!Number.isFinite(n) || n <= 0) return '—';
        if (n % 1000 === 0) return `${n / 1000}s`;
        return `${n}ms`;
    };

    const findClipInProject = (project, clipId) => {
        if (!project?.tracks || !clipId) return null;
        for (const track of project.tracks) {
            const clip = (track?.clips || []).find(c => c.id === clipId);
            if (clip) return clip;
        }
        return null;
    };

    const updateStatusBar = () => {
        if (statusEls.project) {
            statusEls.project.textContent = projectService.getProjectName() || 'Untitled';
        }

        const isDirty = Boolean(stateManager.get('isDirty'));
        if (statusEls.dirty) {
            statusEls.dirty.classList.toggle('hidden', !isDirty);
        }

        const selection = stateManager.get('selection') || [];
        if (statusEls.selection) {
            if (selection.length === 0) {
                statusEls.selection.textContent = 'Selection: none';
            } else if (selection.length === 1) {
                const project = stateManager.get('project');
                const clip = findClipInProject(project, selection[0]);
                const typeLabel = clip?.type ? String(clip.type) : 'clip';
                statusEls.selection.textContent = `Selection: ${typeLabel}`;
            } else {
                statusEls.selection.textContent = `Selection: ${selection.length} clips`;
            }
        }

        const snapEnabled = Boolean(stateManager.get('ui.snapEnabled'));
        const gridSize = stateManager.get('ui.gridSize') || 1000;

        if (statusEls.snap) statusEls.snap.textContent = `Snap: ${snapEnabled ? 'On' : 'Off'}`;
        if (statusEls.grid) statusEls.grid.textContent = `Grid: ${formatGridSize(gridSize)}`;

        if (statusEls.clips) {
            const clipStatus = formatClipBudget(countShowEvents(stateManager.get('project')));
            statusEls.clips.textContent = clipStatus.text;
            statusEls.clips.title = clipStatus.title;
            statusEls.clips.style.color = clipStatus.color;
            statusEls.clips.style.fontWeight = clipStatus.level === 'ok' ? '' : '600';
        }
    };

    const renderPicoStatus = () => {
        if (!statusEls.pico) return;
        if (!projectService?.backend?.capabilities?.picoStatus) {
            statusEls.pico.style.display = 'none';
            const picoSep = document.getElementById('status-pico-sep');
            if (picoSep) picoSep.style.display = 'none';
            return;
        }
        statusEls.pico.textContent = picoStatusText;
        statusEls.pico.title = picoStatusTitle;
    };

    const startPicoStatusPolling = () => {
        if (!projectService?.backend?.capabilities?.picoStatus) return;
        if (typeof projectService.backend.getPicoConnectionStatus !== 'function') return;
        if (!statusEls.pico) return;

        let inflight = false;
        const tick = async () => {
            if (inflight) return;
            inflight = true;
            try {
                const status = await projectService.backend.getPicoConnectionStatus();
                const formatted = formatPicoStatus(status);
                picoStatusText = formatted.text;
                picoStatusTitle = formatted.title;
                renderPicoStatus();
            } catch {
                // Ignore transient errors (e.g., enumerator failures)
            } finally {
                inflight = false;
            }
        };

        tick();
        window.setInterval(tick, 1500);
    };

    const refreshUIForProject = () => {
        // New and Open both stop playback, so the transport shows "play" again.
        // (Same markup and labels as showPlaying(false) in main.js.)
        if (els.btnPlay) {
            els.btnPlay.innerHTML = '<i class="fas fa-play" aria-hidden="true"></i>';
            els.btnPlay.setAttribute('aria-label', 'Play');
            els.btnPlay.title = 'Play (Space)';
        }
        stateManager?.set('selection', [], { skipHistory: true });
        timeline.populateInspector(null);
        timeline.buildTimeline();
        timeline.updatePlayheadUI();
        timeline.updateGridBackground();
        try { timeline.renderPreview(); } catch { }
        updateStatusBar();
        onSelectionChanged?.();
    };

    // Project actions are exposed as functions so the header buttons, the menu,
    // and keyboard shortcuts all share one implementation (not every action has
    // a header button).
    const newProject = async () => {
        const result = await projectService.createNew(true);
        if (result.success) {
            errorHandler.success(result.message);
            refreshUIForProject();
        }
    };

    const notifySaveResult = (result) => {
        if (result.success) {
            if (result.warning) {
                errorHandler.warning(result.message);
            } else if (result.message) {
                errorHandler.success(result.message);
            }
            updateStatusBar();
        } else {
            errorHandler.handle(result.message);
        }
    };

    const save = async () => {
        notifySaveResult(await projectService.save());
    };

    const saveAs = async () => {
        notifySaveResult(await projectService.save(null, true));
    };

    const openProject = async () => {
        const result = await projectService.load();
        if (result.success) {
            errorHandler.success(result.message);
            refreshUIForProject();
        } else if (result.message !== 'Load cancelled') {
            errorHandler.handle(result.message);
        }
    };

    const exportBinary = async () => {
        const result = await projectService.exportBinary();
        if (result.success) {
            errorHandler.success(result.message);
        } else {
            errorHandler.handle(result.message);
        }
    };

    const appTitle = document.getElementById('app-title');
    if (appTitle && projectService?.backend?.kind === 'online') {
        appTitle.style.cursor = 'pointer';
        appTitle.title = 'Visit picolume.com';
        appTitle.addEventListener('click', () => {
            window.open('https://picolume.com', '_blank', 'noopener,noreferrer');
        });
    }

    const upload = async () => {
        if (uploadInProgress) return;
        if (!projectService?.backend?.capabilities?.upload) return;

        setUploadUiBusy(true);
        await new Promise((resolve) => (
            window.requestAnimationFrame ? window.requestAnimationFrame(resolve) : setTimeout(resolve, 0)
        ));

        try {
            const result = await projectService.uploadToDevice();
            if (result.success) {
                errorHandler.success(result.message);
            } else {
                errorHandler.handle(result.message);
            }
        } finally {
            setUploadUiBusy(false);
        }
    };

    const showProjectSettings = () => {
        stateManager.set('selection', [], { skipHistory: true });
        timeline.updateSelectionUI();
        onSelectionChanged?.();
        if (cueController.getSelectedCue()) {
            cueController.selectCue(null);
        }
        timeline.populateInspector(null);
        updateStatusBar();
    };

    if (els.btnUpload && !projectService?.backend?.capabilities?.upload) {
        els.btnUpload.disabled = true;
        els.btnUpload.title = 'Upload requires the desktop app';
    }

    const actions = { newProject, save, saveAs, openProject, exportBinary, upload, showProjectSettings };
    const buttonActions = {
        btnNew: newProject,
        btnSave: save,
        btnSaveAs: saveAs,
        btnOpen: openProject,
        btnExportBin: exportBinary,
        btnUpload: upload,
        btnSettings: showProjectSettings
    };
    for (const [key, action] of Object.entries(buttonActions)) {
        if (els[key]) els[key].onclick = action;
    }

    subscribeAppEvent(appEvents, APP_EVENTS.TIMELINE_CHANGED, updateStatusBar);
    subscribeAppEvent(appEvents, APP_EVENTS.SELECTION_CHANGED, updateStatusBar);
    subscribeAppEvent(appEvents, APP_EVENTS.GRID_CHANGED, updateStatusBar);
    // Undo, redo, loading and group edits change the clip count without a
    // timeline event, so follow the project itself as well.
    stateManager?.subscribeTo?.('project', updateStatusBar);

    updateStatusBar();
    renderPicoStatus();
    startPicoStatusPolling();

    return {
        actions,
        refreshUIForProject,
        updateStatusBar
    };
}
