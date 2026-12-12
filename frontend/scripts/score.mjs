// Original scores rendered offline, in seconds at 120 BPM.
import { writeFileSync } from 'node:fs';
const rate = 24000;
const mix = new Float32Array(rate * 48);
const hz = (note) => 440 * 2 ** ((note - 69) / 12);
const sin = (phase) => Math.sin(phase * Math.PI * 2);
let seed = 681;
const noise = () => (seed = (seed * 16807) % 2147483647) / 1073741824 - 1;
function voice(start, seconds, amp, fn) {
  const offset = Math.floor(start * rate);
  for (let i = 0; i < seconds * rate && offset + i < mix.length; i++) {
    const t = i / rate;
    mix[offset + i] += amp * fn(t) * Math.min(1, (seconds - t) * 25, t * 300);
  }
}
const chords = [
  [45, 52, 59, 60, 64],
  [41, 48, 55, 57, 60],
  [48, 55, 59, 62, 64],
  [43, 50, 57, 59, 62],
];
for (let bar = 0; bar < 24; bar++) {
  const notes = chords[bar % 4],
    at = bar * 2,
    lift = (bar >= 6 && bar < 12) || bar >= 18;
  for (const note of notes) {
    const f = hz(note);
    voice(
      at,
      2.45,
      0.064,
      (t) => Math.min(1, t * 4, (2.45 - t) * 1.6) * (sin(f * t) + sin(f * 1.005 * t) + 0.18 * sin(2 * f * t)),
    );
  }
  for (let i = 0; i < 8; i++) {
    const start = at + i / 4;
    if (i % 2 === 0 && (lift || i === 0 || i === 4)) {
      voice(start, 0.44, 0.63, (t) => Math.exp(-9 * t) * sin(50 * t + 2.2 * (1 - Math.exp(-40 * t))));
      voice(start + 0.025, 0.42, 0.24, (t) => Math.exp(-4 * t) * sin(hz(notes[0] - 12) * t));
    }
    if (i % 2 && bar > 1) voice(start, 0.1, 0.09, (t) => noise() * Math.exp(-45 * t));
    if (i % 4 === 2 && bar > 3)
      voice(start, 0.25, 0.21, (t) => Math.exp(-17 * t) * (noise() + 0.4 * sin(177 * t)));
    if (!lift && i % 2) continue;
    const f = hz(notes[[1, 3, 4, 2, 3, 4, 2, 3][i]] + 12 + (i === 6 && bar % 2 ? 12 : 0));
    for (let j = 0; j < 3; j++)
      voice(
        start + j * 0.375,
        1.35,
        0.2 * 0.4 ** j,
        (t) => Math.exp(-6 * t) * (sin(t * f) + 0.4 * sin(t * f * 2.001) + 0.2 * sin(t * f * 3)),
      );
  }
}
save('Afterglow.wav', 48);

// Field Lights. Each four-bar phrase lands on a new formation.
mix.fill(0);
seed = 1927;
const harmony = [
  [35, 54, 57, 62, 66], // B minor
  [31, 55, 59, 62, 69], // G add9
  [38, 54, 57, 62, 64], // D add9
  [33, 52, 57, 61, 64], // A
];
const progression = [0, 1, 2, 3, 0, 1, 2, 3, 1, 0, 3, 3, 0, 1, 3, 2];
// Eighth-note pickups, answering figures and the final sustained D.
const tune = [
  [74, 0, 69, 0, 71, 0, 0, 69],
  [67, 0, 0, 69, 71, 0, 74, 0],
  [78, 0, 76, 74, 0, 0, 69, 0],
  [73, 0, 0, 71, 69, 0, 0, 0],
  [74, 0, 69, 0, 71, 0, 78, 0],
  [79, 0, 78, 0, 74, 0, 71, 0],
  [69, 0, 74, 76, 78, 0, 0, 74],
  [76, 0, 73, 0, 69, 0, 0, 0],
  [67, 0, 0, 0, 71, 0, 0, 0],
  [74, 0, 0, 0, 78, 0, 0, 0],
  [69, 71, 73, 76, 69, 71, 73, 76],
  [73, 76, 78, 81, 0, 0, 0, 0],
  [81, 0, 78, 0, 74, 0, 0, 69],
  [71, 0, 74, 0, 79, 0, 78, 0],
  [76, 0, 73, 0, 69, 71, 73, 0],
  [74, 0, 0, 0, 0, 0, 0, 0],
];
function mallet(start, pitch, gain) {
  const f = hz(pitch);
  for (const [delay, level] of [
    [0, 1],
    [0.375, 0.23],
    [0.75, 0.1],
  ]) {
    voice(
      start + delay,
      1.4,
      gain * level,
      (t) =>
        Math.exp(-4.7 * t) * sin(f * t) +
        Math.exp(-13 * t) * (0.46 * sin(2.01 * f * t) + 0.24 * sin(4.02 * f * t)),
    );
  }
}
function snare(start, gain) {
  let last = 0;
  voice(start, 0.23, gain, (t) => {
    const v = noise(),
      high = v - last;
    last = v;
    return Math.exp(-21 * t) * (high * 0.72 + 0.62 * sin(190 * t + 0.4 * (1 - Math.exp(-55 * t))));
  });
}
progression.forEach((chord, bar) => {
  const notes = harmony[chord],
    at = bar * 2;
  const sweep = bar === 8 || bar === 9,
    last = bar === 15;
  const full = bar >= 4 && !sweep && !last;
  for (const note of notes.slice(1)) {
    const f = hz(note);
    voice(
      at,
      2.24,
      full ? 0.061 : 0.047,
      (t) =>
        Math.min(1, t * 6, (2.24 - t) * 2.5) *
        (0.74 + 0.26 * sin(2 * t - 0.18)) *
        (sin(f * t) + 0.67 * sin(1.004 * f * t) + 0.23 * sin(2 * f * t)),
    );
  }
  for (let i = 0; i < 8; i++) {
    const start = at + i * 0.25,
      melody = tune[bar][i];
    if (melody) {
      mallet(start, melody, 0.23);
      if ((full && i % 2 === 0) || last) {
        const f = hz(melody - 12);
        voice(
          start,
          last ? 1.9 : 0.48,
          0.13,
          (t) =>
            Math.min(1, t * 26) *
            Math.exp(-(last ? 0.8 : 4) * t) *
            (sin(f * t) + 0.6 * sin(2 * f * t) + 0.31 * sin(3 * f * t) + 0.17 * sin(4 * f * t)),
        );
      }
    }
    if (last && i > 0) break;
    if (full && i % 2) mallet(start, notes[1 + (i - 1) / 2] + 12, 0.065);
    if (i % 2 === 0 && (!sweep || i % 4 === 0)) {
      voice(
        start,
        0.44,
        i === 0 ? 0.74 : 0.53,
        (t) => Math.exp(-9 * t) * sin(52 * t + 2.5 * (1 - Math.exp(-36 * t))),
      );
      const bass = hz(notes[0] + (i === 6 && full ? 12 : 0));
      voice(
        start + 0.03,
        last ? 1.8 : 0.45,
        0.25,
        (t) => Math.exp(-(last ? 1.3 : 3.4) * t) * (sin(bass * t) + 0.4 * sin(2 * bass * t)),
      );
    }
    if (full && i % 4 === 2) snare(start, 0.21);
    if (full && i % 2) voice(start, 0.11, 0.084, (t) => noise() * Math.exp(-34 * t));
  }
  if ([3, 7, 11, 14].includes(bar)) {
    for (let k = 0; k < 8; k++) snare(at + 1.5 + k / 16, 0.025 + k * 0.017);
  }
  if ([4, 8, 12, 15].includes(bar)) {
    voice(at, 1.6, 0.11, (t) => noise() * Math.exp(-3.7 * t));
  }
});
save('FieldLights.wav', 32);

function save(file, seconds) {
  const n = seconds * rate;
  const b = Buffer.alloc(44 + n * 2);
  b.write('RIFF');
  b.writeUInt32LE(b.length - 8, 4);
  b.write('WAVEfmt ', 8);
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20);
  b.writeUInt16LE(1, 22);
  b.writeUInt32LE(rate, 24);
  b.writeUInt32LE(rate * 2, 28);
  b.writeUInt16LE(2, 32);
  b.writeUInt16LE(16, 34);
  b.write('data', 36);
  b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) b.writeInt16LE(26000 * Math.tanh(mix[i]) * Math.min(1, (n - i) / rate), 44 + i * 2);
  writeFileSync(new URL('../public/' + file, import.meta.url), b);
}
