import { it, expect } from 'vitest';
import { estimateBpm } from './pulse';
import { computePeaks } from './audio';
import { readFileSync } from 'node:fs';
import { openingShow } from './studio';
import { tempoMapOf } from './tempo';

it('matches the opening show tempo and duration to its soundtrack', () => {
  const show = openingShow();
  const wav = readFileSync('public/' + show.audio!.file.split('/').pop());
  const rate = wav.readUInt32LE(24);
  const pcm = Float32Array.from(
    new Int16Array(wav.buffer, wav.byteOffset + 44, (wav.length - 44) / 2),
    (v) => v / 32768,
  );
  expect((pcm.length * 1000) / rate).toBe(tempoMapOf(show.tempo).beatToMs(show.lengthBeats));
  expect(estimateBpm(computePeaks([pcm], rate))).toBe(show.tempo[0]!.bpm);
});

it('detects the score and an isolated click track, and rejects silence', () => {
  const wav = readFileSync('public/Afterglow.wav');
  const pcm = Float32Array.from(
    new Int16Array(wav.buffer, wav.byteOffset + 44, (wav.length - 44) / 2),
    (v) => v / 32768,
  );
  expect(estimateBpm(computePeaks([pcm], 24000))).toBe(120);
  const samples = new Float32Array(200 * 30);
  expect(estimateBpm(computePeaks([samples], 200))).toBeNull();
  for (let i = 0; i < samples.length; i += 80) samples[i] = 1;
  expect(Math.abs(estimateBpm(computePeaks([samples], 200))! - 150)).toBeLessThan(1);
});
