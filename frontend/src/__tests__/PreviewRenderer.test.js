import { describe, expect, it } from 'vitest';
import { PreviewRenderer } from '../views/PreviewRenderer.js';
import { CONFIG } from '../utils.js';

// Timing must follow the firmware's render functions, so an effect runs at the
// same speed in the preview as on the props.
describe('PreviewRenderer: effect timing follows the firmware', () => {
    const renderer = new PreviewRenderer({ stateManager: null, elements: {} });
    const n = CONFIG.ledsPerTrack;
    const at = (clip, localTime, ledIndex = 0) =>
        renderer._getActiveColor({ duration: 10000, ...clip }, localTime, ledIndex);
    const colorAt = (clip, localTime, ledIndex = 0) => at(clip, localTime, ledIndex).color;
    const rgb = (color) => color.match(/[\d.]+/g).map(Number);

    it('takes 2 / speed seconds for one trip round the rainbow', () => {
        const rainbow = (speed) => ({ type: 'rainbow', props: { speed } });

        // Half way round the wheel (cyan) after 1 s at speed 1.
        expect(colorAt(rainbow(1), 1000)).toBe('rgb(0, 255, 255)');
        expect(colorAt(rainbow(1), 2000)).toBe(colorAt(rainbow(1), 0));
        expect(colorAt(rainbow(2), 500)).toBe('rgb(0, 255, 255)');
    });

    it('moves the chase by time, not by how long the clip is', () => {
        const chase = (duration) => ({ type: 'chase', duration, props: { color: '#00ff00', speed: 1, width: 0.1 } });
        const middle = Math.floor(n / 2);

        // Half a second at speed 1 puts it mid-strip for any clip length.
        for (const duration of [1000, 3000, 60000]) {
            expect(colorAt(chase(duration), 500, middle)).toBe('#00ff00');
            expect(colorAt(chase(duration), 500, 0)).toBe('#000000');
        }
    });

    it('does not wrap the chase round the ends of the strip', () => {
        const chase = { type: 'chase', props: { color: '#00ff00', speed: 1, width: 0.1 } };

        // Just after a restart the segment is at the start only.
        expect(colorAt(chase, 10, 0)).toBe('#00ff00');
        expect(colorAt(chase, 10, n - 1)).toBe('#000000');
    });

    it('runs a reversed chase from the far end', () => {
        const chase = { type: 'chase', props: { color: '#00ff00', speed: 1, width: 0.1, reverse: true } };

        expect(colorAt(chase, 100, n - 4)).toBe('#00ff00');
        expect(colorAt(chase, 100, 0)).toBe('#000000');
    });

    it('sweeps the scanner on sin(t * speed)', () => {
        const scanner = { type: 'scanner', props: { color: '#ff00ff', speed: 1, width: 0.1 } };
        const middle = Math.floor(n / 2);

        expect(colorAt(scanner, 0, middle)).toBe('#ff00ff');
        // A quarter cycle (π/2 s) later it is at the far end, not back in the middle.
        expect(colorAt(scanner, 1571, n - 1)).toBe('#ff00ff');
        expect(colorAt(scanner, 1571, middle)).toBe('#000000');
        // Half a cycle (π s) later it is back in the middle.
        expect(colorAt(scanner, 3142, middle)).toBe('#ff00ff');
    });

    it('restarts the meteor every 1 / speed seconds', () => {
        const meteor = { type: 'meteor', props: { color: '#ffaa00', speed: 1, tailLen: 0.3 } };
        const quarter = Math.floor(n / 4);

        expect(at(meteor, 300, quarter).glow).toBe(true);
        const oneCycleLater = rgb(colorAt(meteor, 1300, quarter));
        rgb(colorAt(meteor, 300, quarter)).forEach((channel, i) => {
            expect(oneCycleLater[i]).toBeCloseTo(channel, 6);
        });
        // The head has passed the end; nothing lingers past the tail length.
        expect(colorAt(meteor, 300, n - 1)).toBe('#000000');
    });

    it('takes 2 / speed seconds for one breath', () => {
        const breathe = (speed) => ({ type: 'breathe', props: { color: '#00ffff', speed } });

        expect(rgb(colorAt(breathe(1), 500))).toEqual([0, 255, 255]); // peak
        expect(rgb(colorAt(breathe(1), 1500))).toEqual([0, 0, 0]);    // trough
        expect(rgb(colorAt(breathe(2), 250))).toEqual([0, 255, 255]);
    });

    it('beats the heartbeat once a second whatever the stored speed', () => {
        const heartbeat = (speed) => ({ type: 'heartbeat', props: { color: '#ff0000', speed } });

        for (const t of [50, 100, 300, 600, 1075]) {
            expect(colorAt(heartbeat(3), t)).toBe(colorAt(heartbeat(1), t));
        }
        expect(colorAt(heartbeat(3), 1075)).toBe(colorAt(heartbeat(3), 75));
        expect(at(heartbeat(3), 600).glow).toBe(false); // resting between beats
    });

    it('flows the energy effect at a fixed rate whatever the stored speed', () => {
        const energy = (speed) => ({ type: 'energy', props: { color: '#ff00ff', color2: '#00ffff', speed } });

        for (const led of [0, 10, 30]) {
            expect(colorAt(energy(4), 700, led)).toBe(colorAt(energy(1), 700, led));
        }
        expect(colorAt(energy(1), 700, 10)).not.toBe(colorAt(energy(1), 0, 10));
    });

    it('flashes white whatever color the clip carries', () => {
        const flash = { type: 'flash', props: { color: '#00ff00' } };

        expect(colorAt(flash, 0)).toBe('#ffffff');
        expect(colorAt(flash, 49)).toBe('#ffffff');
        expect(colorAt(flash, 50)).toBe('#000000');
        expect(colorAt(flash, 500)).toBe('#ffffff');
    });

    it('treats a missing speed as 1, like the exporter', () => {
        const withSpeed = { type: 'breathe', props: { color: '#00ffff', speed: 1 } };
        const without = { type: 'breathe', props: { color: '#00ffff' } };

        expect(colorAt(without, 700)).toBe(colorAt(withSpeed, 700));
    });
});

// The preview must draw these effects at the values the receiver firmware
// hard-codes, whatever an older project has stored in the clip.
describe('PreviewRenderer: effects fixed by the firmware', () => {
    const renderer = new PreviewRenderer({ stateManager: null, elements: {} });
    const colorAt = (clip, localTime, ledIndex = 0) =>
        renderer._getActiveColor({ duration: 10000, ...clip }, localTime, ledIndex).color;

    it('flips the strobe every 33 ms regardless of a stored rate', () => {
        const strobe = { type: 'strobe', props: { color: '#ff0000', rate: 1 } };

        expect(colorAt(strobe, 0)).toBe('#ff0000');
        expect(colorAt(strobe, 32)).toBe('#ff0000');
        expect(colorAt(strobe, 33)).toBe('#000000');
        expect(colorAt(strobe, 65)).toBe('#000000');
        expect(colorAt(strobe, 66)).toBe('#ff0000');
    });

    it('spreads exactly one rainbow across the strip regardless of a stored frequency', () => {
        const withFrequency = (frequency) => ({ type: 'rainbowHold', props: { frequency } });
        const quarter = Math.floor(CONFIG.ledsPerTrack / 4);

        expect(colorAt(withFrequency(4), 0, quarter)).toBe(colorAt(withFrequency(1), 0, quarter));
        // With frequency honoured, 4 rainbows would put LED n/4 back at red.
        expect(colorAt(withFrequency(4), 0, quarter)).not.toBe(colorAt(withFrequency(4), 0, 0));

        const moving = (frequency) => ({ type: 'rainbow', props: { speed: 1, frequency } });
        expect(colorAt(moving(4), 250, quarter)).toBe(colorAt(moving(1), 250, quarter));
    });

    it('lights about 9% of sparkle pixels regardless of a stored density', () => {
        const sparkle = { type: 'sparkle', props: { color: '#0000ff', density: 1 } };

        let white = 0;
        let total = 0;
        for (let block = 0; block < 100; block++) {
            for (let led = 0; led < CONFIG.ledsPerTrack; led++) {
                if (colorAt(sparkle, block * 50, led) === '#ffffff') white++;
                total++;
            }
        }

        const share = white / total;
        expect(share).toBeGreaterThan(0.05);
        expect(share).toBeLessThan(0.13);
    });

    it('shows the second glitch color about 20% of the time regardless of a stored amount', () => {
        const glitch = { type: 'glitch', props: { color: '#ff0000', color2: '#00ff00', amount: 1 } };

        let second = 0;
        const blocks = 2000;
        for (let block = 0; block < blocks; block++) {
            if (colorAt(glitch, block * 50) === '#00ff00') second++;
        }

        const share = second / blocks;
        expect(share).toBeGreaterThan(0.15);
        expect(share).toBeLessThan(0.25);
    });
});
