import { describe, expect, it } from 'vitest';
import { audioStartFor, bpmFromTaps, computePeaks, peakRange } from './audio';

describe('computePeaks', () => {
  it('keeps min and max per bucket across mixed-down channels', () => {
    const sr = 1000;
    const left = new Float32Array(1000);
    const right = new Float32Array(1000);
    left[10] = 1;
    right[10] = 0.5; // 5 samples per bucket: bucket 2 max 0.75
    left[600] = -1;
    right[600] = -1; // bucket 120 min -1
    const p = computePeaks([left, right], sr, 200);
    expect(p.durationMs).toBe(1000);
    expect(p.perSecond).toBe(200);
    expect(p.data[2 * 2 + 1]).toBeCloseTo(0.75);
    expect(p.data[1]).toBe(0);
    expect(p.data[120 * 2]).toBe(-1);
  });

  it('finds the range for a time span and nothing outside the audio', () => {
    const p = computePeaks([Float32Array.from({ length: 2000 }, (_, i) => (i === 1500 ? 0.9 : 0))], 1000, 100);
    expect(peakRange(p, 1400, 1600)![1]).toBeCloseTo(0.9);
    expect(peakRange(p, 0, 100)).toEqual([0, 0]);
    expect(peakRange(p, 2500, 2600)).toBeNull();
    expect(peakRange(p, -500, -100)).toBeNull();
  });
});

describe('audioStartFor', () => {
  it('starts inside the file, delays before the music, and stops after it', () => {
    expect(audioStartFor(1000, 2500, 60000)).toEqual({ delaySec: 0, offsetSec: 3.5 });
    expect(audioStartFor(0, -1200, 60000)).toEqual({ delaySec: 1.2, offsetSec: 0 });
    expect(audioStartFor(59000, 2000, 60000)).toBeNull();
  });
});

describe('bpmFromTaps', () => {
  it('needs four taps and uses the median interval', () => {
    expect(bpmFromTaps([0, 500, 1000])).toBeNull();
    expect(bpmFromTaps([0, 500, 1000, 1500])).toBe(120);
    // one sloppy tap does not move the median
    expect(bpmFromTaps([0, 417, 833, 1300, 1667, 2083])).toBeCloseTo(144, 0);
  });

  it('ignores pauses between tapping bursts', () => {
    expect(bpmFromTaps([0, 5000, 5500, 6000, 6500])).toBe(120);
  });
});
