/**
 * Backend adapter for PicoLume Studio.
 *
 * Studio runs under Wails (window.go.main.App.*). The online version runs in a
 * plain browser and must not hard-depend on Wails being present.
 */

function hasWailsBackend() {
    return typeof window !== 'undefined'
        && window.go
        && window.go.main
        && window.go.main.App;
}

export function createWailsBackend(app) {
    return {
        kind: 'wails',
        capabilities: {
            fileIO: true,
            exportBinary: true,
            upload: true,
            picoStatus: true,
            // Can reuse audio already in the file on disk instead of being
            // sent it again on every save (see options.keepAudioIds).
            keepSavedAudio: typeof app.SaveProjectKeepingAudio === 'function'
        },
        autoSaveBlocker() {
            // Desktop saves straight to the path, so any saved project can auto-save.
            return null;
        },
        async requestSavePath() {
            return await app.RequestSavePath();
        },
        async saveProjectToPath(targetPath, projectJson, audioFiles, options = {}) {
            const keepAudioIds = Array.isArray(options?.keepAudioIds) ? options.keepAudioIds : [];
            if (keepAudioIds.length > 0) {
                return await app.SaveProjectKeepingAudio(targetPath, projectJson, audioFiles, keepAudioIds);
            }
            return await app.SaveProjectToPath(targetPath, projectJson, audioFiles);
        },
        async loadProject() {
            return await app.LoadProject();
        },
        async saveBinary(projectJson) {
            const project = JSON.parse(projectJson);
            const { generateBinaryBase64Async } = await import('./BinaryGeneratorWasm.js');
            const { base64 } = await generateBinaryBase64Async(project);
            return await app.SaveBinaryData(base64);
        },
        async uploadToPico(projectJson) {
            return await app.UploadToPico(projectJson);
        },
        async getPicoConnectionStatus() {
            return await app.GetPicoConnectionStatus();
        },
        async setDirty(dirty) {
            // Keeps the Go side informed so it can prompt about unsaved
            // changes before the window closes.
            try {
                await app.SetDirty(Boolean(dirty));
            } catch {
                // Older backend without SetDirty; close guard simply won't prompt.
            }
        }
    };
}

export function createOnlineBackend() {
    const saveHandleByName = new Map();
    const MAX_LUM_FILE_SIZE = 500 * 1024 * 1024; // 500MB

    async function pickSaveHandle(suggestedName = 'myshow.lum') {
        if (typeof window === 'undefined') return null;
        if (typeof window.showSaveFilePicker !== 'function') return null;

        try {
            return await window.showSaveFilePicker({
                suggestedName,
                types: [
                    {
                        description: 'PicoLume Project',
                        accept: { 'application/zip': ['.lum'] }
                    }
                ]
            });
        } catch {
            return null;
        }
    }

    async function pickOpenFile() {
        if (typeof window === 'undefined') return null;

        if (typeof window.showOpenFilePicker === 'function') {
            try {
                const [handle] = await window.showOpenFilePicker({
                    multiple: false,
                    types: [
                        {
                            description: 'PicoLume Project',
                            accept: { 'application/zip': ['.lum'] }
                        }
                    ]
                });
                if (!handle) return null;
                const file = await handle.getFile();
                return file ? { file, handle } : null;
            } catch {
                return null;
            }
        }

        // Fallback for browsers without File System Access API.
        return await new Promise((resolve) => {
            const input = document.createElement('input');
            input.type = 'file';
            input.accept = '.lum,application/zip';
            input.style.position = 'fixed';
            input.style.left = '-9999px';
            input.onchange = () => {
                const file = input.files && input.files[0] ? input.files[0] : null;
                input.remove();
                resolve(file ? { file, handle: null } : null);
            };
            document.body.appendChild(input);
            input.click();
        });
    }

    return {
        kind: 'online',
        capabilities: {
            fileIO: true,
            exportBinary: true,
            upload: false,
            picoStatus: false
        },
        autoSaveBlocker(filePath) {
            // Auto-save can only write in place through a file handle; a project
            // saved via the download fallback has a name but nothing to write to.
            if (saveHandleByName.has(filePath)) return null;
            if (typeof window === 'undefined' || typeof window.showSaveFilePicker !== 'function') {
                return 'Not supported in this browser. Use Save (Ctrl+S).';
            }
            return 'Use Save As to pick a file to auto-save to.';
        },
        async requestSavePath() {
            const handle = await pickSaveHandle('myshow.lum');
            if (!handle) {
                // Fallback path used by the anchor-download save flow.
                return 'myshow.lum';
            }
            saveHandleByName.set(handle.name, handle);
            return handle.name;
        },
        async saveProjectToPath() {
            // Lazy import to avoid pulling browser-only zip logic into environments that don't need it.
            const { createLumBytes } = await import('./LumFile.js');

            const targetPath = arguments[0];
            const projectJson = arguments[1];
            const audioFiles = arguments[2];
            const options = arguments[3] || {};
            const allowPrompt = options?.allowPrompt !== false;

            let handle = targetPath ? saveHandleByName.get(targetPath) : null;
            if (!handle && allowPrompt && typeof window !== 'undefined' && typeof window.showSaveFilePicker === 'function') {
                handle = await pickSaveHandle(targetPath || 'myshow.lum');
                if (handle) saveHandleByName.set(handle.name, handle);
            }

            const zipBytes = await createLumBytes(projectJson, audioFiles, { compress: false });
            const blob = new Blob([zipBytes], { type: 'application/zip' });

            if (handle) {
                try {
                    const writable = await handle.createWritable();
                    await writable.write(blob);
                    await writable.close();
                    return { status: 'ok', code: 'saved', message: 'Saved' };
                } catch (err) {
                    return { status: 'error', code: 'save_failed', message: `Error: ${err?.message || err}` };
                }
            }

            if (!allowPrompt) {
                return { status: 'error', code: 'autosave_skipped', message: 'Auto-save skipped: no file handle available' };
            }

            // Fallback: download via anchor.
            try {
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = targetPath && targetPath.endsWith('.lum') ? targetPath : 'myshow.lum';
                document.body.appendChild(a);
                a.click();
                a.remove();
                URL.revokeObjectURL(url);
                return { status: 'ok', code: 'saved', message: 'Saved' };
            } catch (err) {
                return { status: 'error', code: 'save_failed', message: `Error: ${err?.message || err}` };
            }
        },
        async loadProject() {
            const picked = await pickOpenFile();
            if (!picked) {
                return { status: 'cancelled', code: 'cancelled', message: 'Load cancelled' };
            }

            const file = picked.file;
            const handle = picked.handle;
            if (handle?.name) {
                saveHandleByName.set(handle.name, handle);
            }

            try {
                const { parseLumBytes } = await import('./LumFile.js');
                if (typeof file?.size === 'number' && file.size > MAX_LUM_FILE_SIZE) {
                    throw new Error(`Project file too large (max ${Math.floor(MAX_LUM_FILE_SIZE / (1024 * 1024))}MB)`);
                }
                const ab = await file.arrayBuffer();
                const { projectJson, audioFiles } = await parseLumBytes(new Uint8Array(ab));
                return {
                    status: 'ok',
                    code: 'loaded',
                    message: 'Loaded',
                    projectJson,
                    audioFiles,
                    filePath: file.name
                };
            } catch (err) {
                return { status: 'error', code: 'load_failed', message: `Failed to load .lum: ${err?.message || err}` };
            }
        },
        async saveBinary(projectJson) {
            const exportModal = document.getElementById('export-modal');
            const showExportModal = () => exportModal?.setAttribute('aria-hidden', 'false');
            const hideExportModal = () => exportModal?.setAttribute('aria-hidden', 'true');

            try {
                // Show loading modal while WASM initializes and generates binary
                showExportModal();

                const { generateBinaryBytesAsync } = await import('./BinaryGeneratorWasm.js');
                const project = JSON.parse(projectJson);
                const { bytes, eventCount } = await generateBinaryBytesAsync(project);

                // Hide modal before showing file picker
                hideExportModal();

                const blob = new Blob([bytes], { type: 'application/octet-stream' });

                // Try File System Access API first
                if (typeof window !== 'undefined' && typeof window.showSaveFilePicker === 'function') {
                    try {
                        const handle = await window.showSaveFilePicker({
                            suggestedName: 'show.bin',
                            types: [
                                {
                                    description: 'PicoLume Binary',
                                    accept: { 'application/octet-stream': ['.bin'] }
                                }
                            ]
                        });
                        const writable = await handle.createWritable();
                        await writable.write(blob);
                        await writable.close();
                        return { status: 'ok', code: 'saved', message: 'OK' };
                    } catch (err) {
                        // User cancelled or API not available, fall through to download
                        if (err?.name === 'AbortError') {
                            return { status: 'cancelled', code: 'cancelled', message: 'Cancelled' };
                        }
                    }
                }

                // Fallback: download via anchor
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = 'show.bin';
                document.body.appendChild(a);
                a.click();
                a.remove();
                URL.revokeObjectURL(url);
                return { status: 'ok', code: 'saved', message: 'OK' };
            } catch (err) {
                hideExportModal();
                return {
                    status: 'error',
                    code: 'export_failed',
                    message: `Error: ${err?.message || err} (WASM binary generator unavailable; rebuild and deploy /src/wasm/bingen.wasm + wasm_exec.js)`
                };
            }
        },
        async uploadToPico() {
            return { status: 'error', code: 'not_available', message: 'Not available in online version' };
        }
    };
}

export function getBackend() {
    if (hasWailsBackend()) {
        return createWailsBackend(window.go.main.App);
    }
    return createOnlineBackend();
}
