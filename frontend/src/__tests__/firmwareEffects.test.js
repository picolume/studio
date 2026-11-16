import { describe, expect, it } from 'vitest';
import { RECEIVER_MAX_EVENTS, countShowEvents, formatClipBudget } from '../core/firmwareEffects.js';

const clips = (n) => Array.from({ length: n }, (_, i) => ({ id: `c${i}`, type: 'solid', startTime: i * 100, duration: 100, props: {} }));

describe('countShowEvents', () => {
    const propGroups = [
        { id: 'g_all', ids: '1-18' },
        { id: 'g_empty', ids: '' },
        { id: 'g_bad', ids: '900' } // outside 1-224, so no valid props
    ];

    it('counts one event per clip on LED tracks that light at least one prop', () => {
        const project = {
            propGroups,
            tracks: [
                { type: 'led', groupId: 'g_all', clips: clips(3) },
                { type: 'led', groupId: 'g_all', clips: clips(2) }
            ]
        };

        expect(countShowEvents(project)).toBe(5);
    });

    it('ignores audio tracks and tracks the exporter skips', () => {
        const project = {
            propGroups,
            tracks: [
                { type: 'audio', groupId: null, clips: clips(4) },
                { type: 'led', groupId: 'g_empty', clips: clips(4) },
                { type: 'led', groupId: 'g_bad', clips: clips(4) },
                { type: 'led', groupId: 'g_deleted', clips: clips(4) },
                { type: 'led', groupId: null, clips: clips(4) },
                { type: 'led', groupId: 'g_all', clips: clips(1) }
            ]
        };

        expect(countShowEvents(project)).toBe(1);
    });

    it('handles a missing or empty project', () => {
        expect(countShowEvents(null)).toBe(0);
        expect(countShowEvents({})).toBe(0);
    });
});

describe('formatClipBudget', () => {
    it('shows the count against the receiver limit', () => {
        const status = formatClipBudget(120);

        expect(status.text).toBe(`Clips: 120 / ${RECEIVER_MAX_EVENTS}`);
        expect(status.level).toBe('ok');
        expect(status.color).toBe('');
    });

    it('warns from 90% of the limit', () => {
        expect(formatClipBudget(460).level).toBe('ok');
        expect(formatClipBudget(461).level).toBe('near');
        expect(formatClipBudget(RECEIVER_MAX_EVENTS).level).toBe('near');
        expect(formatClipBudget(500).title).toContain('12 left');
    });

    it('flags a show the exporter will refuse and says how many to remove', () => {
        const over = formatClipBudget(RECEIVER_MAX_EVENTS + 1);
        expect(over.level).toBe('over');
        expect(over.title).toContain('1 clip is removed');

        expect(formatClipBudget(RECEIVER_MAX_EVENTS + 30).title).toContain('30 clips are removed');
    });
});
