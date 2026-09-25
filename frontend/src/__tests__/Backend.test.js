import { afterEach, describe, expect, it, vi } from 'vitest';
import { createOnlineBackend } from '../core/Backend.js';

describe('Backend', () => {
    afterEach(() => {
        delete window.showOpenFilePicker;
        delete window.showSaveFilePicker;
    });

    it('returns a structured error for online uploads', async () => {
        const backend = createOnlineBackend();

        const result = await backend.uploadToPico();

        expect(result).toEqual({
            status: 'error',
            code: 'not_available',
            message: 'Not available in online version'
        });
    });

    it('returns a structured cancelled response when online load is aborted', async () => {
        window.showOpenFilePicker = vi.fn(() => {
            throw new DOMException('cancelled', 'AbortError');
        });
        const backend = createOnlineBackend();

        const result = await backend.loadProject();

        expect(result).toEqual({
            status: 'cancelled',
            code: 'cancelled',
            message: 'Load cancelled'
        });
    });

    it('only allows online auto-save for files it holds a writable handle for', async () => {
        const handle = { name: 'show.lum' };
        window.showSaveFilePicker = vi.fn(async () => handle);
        const backend = createOnlineBackend();

        expect(backend.autoSaveBlocker('show.lum')).toBe('Use Save As to pick a file to auto-save to.');

        await backend.requestSavePath();

        expect(backend.autoSaveBlocker('show.lum')).toBeNull();
    });

    it('explains that online auto-save needs the File System Access API', () => {
        const backend = createOnlineBackend();

        expect(backend.autoSaveBlocker('myshow.lum')).toBe('Not supported in this browser. Use Save (Ctrl+S).');
    });
});
