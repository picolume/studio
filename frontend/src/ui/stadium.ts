import type { FieldPoint, Show } from '../core/model';
import { positionAt } from '../core/drill';
import { buildFrameContext, performerLeds, type LayerView, type RGB } from '../core/render';
import { tempoMapOf } from '../core/tempo';
import { routeStrokes } from '../core/props';

export type Camera = 'Stadium' | 'Overhead' | 'Strips';
export interface Lens {
  w: number;
  h: number;
  zoom: number;
  dx: number;
  dy: number;
  camera: Camera;
  grid: boolean;
}
export interface Pin {
  id: string;
  x: number;
  y: number;
  label: string;
  prop: number | null;
}
const depth = 53.33;
type Ctx = CanvasRenderingContext2D;
export function projection({ w, h, zoom, dx, dy, camera }: Lens) {
  const overhead = camera === 'Overhead';
  const width = overhead ? Math.min(w * 0.94, ((h - 54) * 100) / depth) : w * 1.07;
  const height = overhead ? (width * depth) / 100 : h * 0.73;
  const top = overhead ? (h - height) / 2 : h * 0.17;
  const k = overhead ? 0 : 0.52;
  const scale = (y: number) => 1 / (1 + (k * y) / depth);
  const project = ({ x, y }: FieldPoint) => ({
    x: w / 2 + dx + (((x - 50) * width) / 100) * scale(y) * zoom,
    y: h / 2 + dy + (top + height * (1 - y / depth) * scale(y) - h / 2) * zoom,
    scale: scale(y) * zoom,
  });
  function invert(x: number, y: number) {
    const u = ((y - h / 2 - dy) / zoom + h / 2 - top) / height;
    const fy = (depth * (1 - u)) / (1 + u * k);
    return { x: 50 + ((x - w / 2 - dx) * 100) / zoom / width / scale(fy), y: fy };
  }
  return { project, invert };
}
function glow(ctx: Ctx, x: number, y: number, rx: number, ry: number, color: string, alpha: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(rx, ry);
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
  g.addColorStop(0, color);
  g.addColorStop(0.35, color + '66');
  g.addColorStop(1, color + '00');
  ctx.globalAlpha = alpha;
  ctx.fillStyle = g;
  ctx.fillRect(-1, -1, 2, 2);
  ctx.restore();
}
export function scenery(c: Ctx, lens: Lens) {
  const { w, h, camera, grid } = lens;
  const { project: p } = projection(lens);
  const stadium = camera === 'Stadium';
  const horizon = p({ x: 50, y: depth }).y;
  c.fillStyle = '#080c18';
  c.fillRect(0, 0, w, h);
  if (camera === 'Strips') return;
  // Raked seating, scattered house lights and reflected light on the far sideline.
  if (stadium) {
    const grad = c.createLinearGradient(0, 0, 0, horizon);
    grad.addColorStop(0, '#080b16');
    grad.addColorStop(1, '#1a2443');
    c.fillStyle = grad;
    c.fillRect(0, 0, w, horizon);
    let seed = 148;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let y = horizon - 7; y > 0; y -= 4) {
      c.fillStyle = '#05081466';
      c.fillRect(0, y, w, 2);
      for (let x = 1; x < w; x += 3) {
        if (x % 97 < 10 || random() < 0.54) continue;
        c.globalAlpha = random() ** 4 * 0.43;
        c.fillStyle = random() < 0.75 ? '#aebafe' : '#ffdea5';
        c.fillRect(x, y - 1, 1.4, 1);
      }
    }
    c.globalAlpha = 1;
    for (let j = 0; j < 6; j++) {
      const x = ((j + 0.5) * w) / 6;
      glow(c, x, horizon - 6, 105, 26, '#596eea', 0.21);
      for (let i = -6; i <= 6; i++) {
        c.fillStyle = '#99baff88';
        c.fillRect(x + i * 4, horizon - 5, 3, 1);
      }
    }
  }
  const t = stadium ? horizon : 0;
  const turf = c.createLinearGradient(0, t, 0, h);
  turf.addColorStop(0, '#18243f');
  turf.addColorStop(0.42, '#10192f');
  turf.addColorStop(1, '#090e1b');
  c.fillStyle = turf;
  c.fillRect(0, t, w, h - t);
  const line = (x: number, y: number, b: number, d: number, alpha: number, weight = 1) => {
    const u = p({ x, y }),
      v = p({ x: b, y: d });
    c.beginPath();
    c.moveTo(u.x, u.y);
    c.lineTo(v.x, v.y);
    c.strokeStyle = 'rgba(167,192,240,' + alpha + ')';
    c.lineWidth = weight;
    c.stroke();
  };
  for (let x = 0; x < 100; x += 10) {
    c.beginPath();
    for (const pt of [p({ x, y: 0 }), p({ x, y: depth }), p({ x: x + 5, y: depth }), p({ x: x + 5, y: 0 })])
      c.lineTo(pt.x, pt.y);
    c.fillStyle = '#90aaff06';
    c.fill();
  }
  if (grid) {
    for (let x = 0; x <= 100; x += 5) line(x, 0, x, depth, x % 10 ? 0.15 : 0.29, x === 50 ? 1.3 : 0.9);
    for (let x = 1; x < 100; x++)
      for (const y of [1.2, 17.78, 35.55, 52.1]) line(x, y - 0.46, x, y + 0.46, 0.37, 0.8);
    for (let x = 10; x < 100; x += 10) {
      for (const y of [5, depth - 5]) {
        const a = p({ x, y });
        c.save();
        c.translate(a.x, a.y);
        c.scale(1, stadium ? 0.65 : 1);
        if (y > 26) c.rotate(Math.PI);
        c.fillStyle = '#bbceff70';
        c.font = 'bold ' + Math.min(w / 60, 23) * a.scale + 'px Inter Variable,Arial';
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        const label = String(Math.min(x, 100 - x));
        c.fillText(label[0]!, -7 * a.scale, 0);
        c.fillText('0', 7 * a.scale, 0);
        c.restore();
      }
    }
    for (const y of [0, depth]) line(0, y, 100, y, 0.4, 1.35);
    for (const x of [0, 100]) line(x, 0, x, depth, 0.38, 1.4);
  }
  const edge = c.createRadialGradient(w / 2, h * 0.52, w * 0.2, w / 2, h * 0.52, Math.max(w * 0.61, h * 0.6));
  edge.addColorStop(0, '#02050d00');
  edge.addColorStop(1, '#02050dbb');
  c.fillStyle = edge;
  c.fillRect(0, 0, w, h);
}

function ledColor([red, green, blue]: RGB, scale: number) {
  const channel = (v: number) =>
    Math.round(v * scale)
      .toString(16)
      .padStart(2, '0');
  return '#' + channel(red) + channel(green) + channel(blue);
}

// Sample the halo locally. Averaging the whole strip turns a rainbow white.
function spill(c: Ctx, x: number, y: number, r: number, ht: number, leds: RGB[], cap: number) {
  if (!leds.length || !cap) return;
  const span = ht || r * 3.2;
  for (let i = 0; i < 4; i++) {
    const start = Math.floor((i * leds.length) / 4);
    const end = Math.floor(((i + 1) * leds.length) / 4);
    const rgb: RGB = [0, 0, 0];
    for (let j = start; j < end; j++) {
      const v = leds[j]!;
      rgb[0] += v[0];
      rgb[1] += v[1];
      rgb[2] += v[2];
    }
    const peak = Math.max(...rgb);
    if (!peak) continue;
    const color = ledColor(rgb, 255 / peak);
    const power = (peak * cap) / (255 * (end - start));
    const center = y + span * (0.5 - (i + 0.5) / 4);
    glow(c, x, center, 4.2 * r, span * 0.55, color, power * 0.32);
    if (ht && i === 0) glow(c, x, y + ht * 0.56, 5 * r, 1.4 * r, color, power * 0.23);
  }
}

export function render(
  c: Ctx,
  lens: Lens,
  s: Show,
  ms: number,
  labels: boolean,
  selected: string[],
  editing: boolean,
  propGlow: boolean,
  view?: LayerView | null,
) {
  const tm = tempoMapOf(s.tempo),
    beat = tm.msToBeat(ms);
  const ctx = buildFrameContext(s, tm, ms, view);
  const { project } = projection(lens),
    { camera, w, h } = lens;
  const strips = camera === 'Strips',
    flat = camera === 'Overhead';
  const shaped = s.profiles.some((p) => p.design);
  const cols = Math.ceil(Math.sqrt(((s.performers.length * w) / h) * (shaped ? 0.75 : 0.28))),
    rows = Math.ceil(s.performers.length / cols);
  const cw = (w - 36) / cols,
    ch = (h - 95) / rows;
  const samples = strips && shaped ? 128 : strips ? 48 : 20;
  const paths = new Map(
    s.profiles.map((profile) => [
      profile.id,
      profile.design && routeStrokes(profile.design, profile.ledCount, samples),
    ]),
  );
  const pins = s.performers
    .map((p, i) => {
      const point = project(positionAt(s, p.id, beat));
      const ht = flat ? 0 : Math.max(9, Math.min(w / 47, h / 15)) * point.scale;
      return {
        id: p.id,
        label: p.label,
        prop: p.propId,
        x: strips ? 18 + ((i % cols) + 0.5) * cw : point.x,
        y: strips ? 50 + (Math.floor(i / cols) + 0.5) * ch : point.y - ht / 2,
        ht,
        r: Math.max(2, Math.min(w / 280, h / 90)) * point.scale,
        leds: performerLeds(ctx, i, samples) ?? [],
        route: paths.get(p.profileId ?? ''),
        cap: (s.profiles.find((pr) => pr.id === p.profileId)?.brightnessCap ?? 255) / 255,
      };
    })
    .sort((a, b) => a.y - b.y);
  // Paint all light spill before any prop, including for tightly packed formations.
  if (propGlow && !strips) {
    for (const p of pins) spill(c, p.x, p.y, p.r, p.ht, p.leds, p.cap);
  }
  for (const p of pins) {
    const { x, y, ht, leds, cap, r } = p;
    const focus = selected.includes(p.id);
    if (p.route && leds.length) {
      const scale = strips ? Math.max(0.01, Math.min((cw - 30) / 480, (ch - 4) / 320)) : (flat ? r * 4 : ht) / 320;
      c.lineWidth = Math.max(1.5, scale * 13);
      c.lineCap = 'round';
      for (let i = 0; i < leds.length; i++) {
        const stroke = p.route[i];
        if (!stroke) continue;
        const [a, b] = stroke;
        const color = leds[i]!;
        c.strokeStyle = Math.max(...color) * cap < 1 ? '#343e54' : ledColor(color, cap);
        c.beginPath();
        c.moveTo(x + (strips ? 12 : 0) + (a.x - 240) * scale, y + (a.y - 160) * scale);
        c.lineTo(x + (strips ? 12 : 0) + (b.x - 240) * scale, y + (b.y - 160) * scale);
        c.stroke();
      }
      if (strips) {
        c.fillStyle = '#c2c6db';
        c.textAlign = 'left';
        c.font = '10px Inter Variable';
        c.fillText(p.label, x - cw * 0.46, y + 3);
        continue;
      }
    } else if (strips) {
      c.fillStyle = '#c2c6db';
      c.textAlign = 'left';
      c.font = '10px Inter Variable';
      c.fillText(p.label, x - cw * 0.46, y + 3);
      c.fillStyle = '#262b38';
      c.fillRect(x - cw * 0.46 + 29, y - 3, cw * 0.92 - 29, 6);
      const dx = (cw * 0.92 - 29) / leds.length;
      leds.forEach((rgb, i) => {
        c.fillStyle = 'rgb(' + rgb.map((v) => v * cap).join(',') + ')';
        c.fillRect(x - cw * 0.46 + 29 + i * dx, y - 3, dx + 0.5, 6);
      });
      continue;
    }
    if (!p.route || !leds.length) {
      const half = flat ? r * 1.6 : ht / 2;
      const width = Math.max(2.6, r * 1.48);
      // Opaque samples keep the light behind the prop from bleaching its colors.
      const lit = cap > 0 && leds.some(([red, green, blue]) => Math.max(red, green, blue) * cap >= 1);
      if (lit) {
        const face = c.createLinearGradient(x, y + half, x, y - half);
        leds.forEach((v, i) => face.addColorStop((i + 0.5) / leds.length, ledColor(v, cap)));
        c.fillStyle = face;
      } else c.fillStyle = editing ? '#687a9a' : '#485573';
      c.strokeStyle = '#050814';
      c.lineWidth = Math.max(1, r * 0.24);
      c.beginPath();
      if (flat) c.arc(x, y, half, 0, Math.PI * 2);
      else c.roundRect(x - width / 2, y - half, width, ht, width * 0.22);
      c.fill();
      c.stroke();
    }
    if (focus) {
      c.strokeStyle = '#fff';
      c.lineWidth = 1.5;
      c.beginPath();
      c.arc(x, y, Math.max(9, r * 2.6, ht * 0.65), 0, Math.PI * 2);
      c.stroke();
    }
    if (labels || focus) {
      c.font = 'bold 10px Inter Variable';
      c.textAlign = 'center';
      c.lineWidth = 3;
      c.strokeStyle = '#090918';
      c.fillStyle = 'white';
      c.strokeText(p.label, x, y - ht * 0.55 - 8);
      c.fillText(p.label, x, y - ht * 0.55 - 8);
    }
  }
  return pins;
}
