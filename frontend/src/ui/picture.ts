import type { Frame } from '../core/pictures';
import { render, scenery } from './stadium';

/** Draws frames on one sheet, so an AI that takes pictures can see a prop or a passage at a glance. */
const W = 760;
const H = 440;
const BAR = 26;

type PropFrame = Extract<Frame, { kind: 'prop' }>;
function drawProp(c: CanvasRenderingContext2D, { lights, labels }: PropFrame, W: number, H: number) {
  c.fillStyle = '#080c18';
  c.fillRect(0, 0, W, H);
  if (!lights.length) return;
  const xs = lights.map((l) => l.at.x),
    ys = lights.map((l) => l.at.y);
  const [left, right] = [Math.min(...xs), Math.max(...xs)],
    [top, bottom] = [Math.min(...ys), Math.max(...ys)];
  const scale = Math.min((W - 110) / Math.max(1e-6, right - left), (H - 90) / Math.max(1e-6, bottom - top));
  const middle = { x: (left + right) / 2, y: (top + bottom) / 2 };
  const spots = lights.map(({ at }) => ({
    x: W / 2 + (at.x - middle.x) * scale,
    y: H / 2 + (at.y - middle.y) * scale,
  }));
  // The strip, faint where it jumps from one stroke to the next.
  c.strokeStyle = '#2a3350';
  c.lineWidth = 1.5;
  c.beginPath();
  spots.forEach((p, i) => (i ? c.lineTo(p.x, p.y) : c.moveTo(p.x, p.y)));
  c.stroke();
  const gaps = spots
    .slice(1)
    .map((p, i) => Math.hypot(p.x - spots[i]!.x, p.y - spots[i]!.y))
    .sort((a, b) => a - b);
  const r = Math.max(1.6, Math.min(6, (gaps[gaps.length >> 1] ?? 12) * 0.42));
  lights.forEach((l, i) => {
    const p = spots[i]!;
    c.beginPath();
    c.arc(p.x, p.y, r, 0, Math.PI * 2);
    c.fillStyle = l.dark ? '#080c18' : l.color;
    c.fill();
    if (!l.dark) return;
    c.strokeStyle = '#8b93ad';
    c.lineWidth = 1;
    c.stroke();
  });
  c.font = 'bold 12px Inter Variable, sans-serif';
  c.textAlign = 'center';
  c.lineWidth = 3;
  c.strokeStyle = '#080c18';
  c.fillStyle = '#fff';
  const taken: { x: number; y: number }[] = [];
  for (const n of labels) {
    const p = spots[n - 1];
    if (!p) continue;
    // Beside the strip, on the side away from the middle, so a number never covers a light.
    const a = spots[n - 2] ?? p,
      b = spots[n] ?? p;
    const length = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    let side = { x: -(b.y - a.y) / length, y: (b.x - a.x) / length };
    if (!side.x && !side.y) side = { x: 0, y: -1 };
    if (side.x * (p.x - W / 2) + side.y * (p.y - H / 2) < 0) side = { x: -side.x, y: -side.y };
    const spot = { x: p.x + side.x * 20, y: p.y + side.y * 17 + 4 };
    // Where a strip meets itself, a second number moves further out.
    while (taken.some((t) => Math.abs(t.x - spot.x) < 34 && Math.abs(t.y - spot.y) < 14)) {
      spot.x += side.x * 6;
      spot.y += side.y * 6 || 6;
    }
    taken.push({ ...spot });
    const text = n === 1 ? 'IN 1' : String(n);
    c.strokeText(text, spot.x, spot.y);
    c.fillText(text, spot.x, spot.y);
  }
}

/** Props side by side, for somebody checking a draft. */
export function drawProps(c: CanvasRenderingContext2D, frames: PropFrame[], w: number, h: number) {
  c.fillStyle = '#080c18';
  c.fillRect(0, 0, w, h);
  c.textAlign = 'left';
  c.font = 'bold 15px Inter Variable, sans-serif';
  if (!frames.length) {
    c.fillStyle = '#c2c6db';
    c.fillText('The original has none of these props.', 16, 28);
  }
  const each = w / Math.max(1, frames.length);
  frames.forEach((frame, i) => {
    c.save();
    c.translate(i * each, 30);
    c.beginPath();
    c.rect(0, 0, each, h - 30);
    c.clip();
    drawProp(c, frame, each, h - 30);
    c.restore();
    c.fillStyle = '#fff';
    c.fillText(frame.caption, i * each + 16, 22, each - 24);
  });
}

export function drawFrames(frames: Frame[]): string {
  const columns = frames.length === 1 ? 1 : 2;
  const rows = Math.ceil(frames.length / columns);
  const canvas = document.createElement('canvas');
  canvas.width = columns * W;
  canvas.height = rows * (H + BAR);
  const c = canvas.getContext('2d');
  if (!c) throw Error('Studio could not draw a picture.');
  frames.forEach((frame, i) => {
    c.save();
    c.translate((i % columns) * W, Math.floor(i / columns) * (H + BAR));
    c.fillStyle = '#1b2136';
    c.fillRect(0, 0, W, BAR);
    c.fillStyle = '#fff';
    c.font = 'bold 13px Inter Variable, sans-serif';
    c.textAlign = 'left';
    c.fillText(frame.caption, 10, 18, W - 20);
    c.translate(0, BAR);
    c.beginPath();
    c.rect(0, 0, W, H);
    c.clip();
    if (frame.kind === 'prop') drawProp(c, frame, W, H);
    else {
      const lens = { camera: frame.camera, w: W, h: H, zoom: 1, dx: 0, dy: 0, grid: true };
      scenery(c, lens);
      render(c, lens, frame.show, frame.ms, false, [], false, true);
    }
    c.restore();
  });
  return canvas.toDataURL('image/jpeg', 0.88);
}
