import { create } from 'zustand';
import type { RoutePoint } from '../core/model';

/** A picture to trace. It stays in this window and never enters the show, a recovery copy or a request. */
export interface Reference {
  url: string;
  name: string;
  width: number;
  height: number;
  /** Center, in drawing millimeters. */
  x: number;
  y: number;
  mmPerPixel: number;
  /** Degrees clockwise. */
  rotation: number;
  opacity: number;
  visible: boolean;
}
export const useReferences = create<Record<string, Reference | undefined>>(() => ({}));

export function setReference(planId: string, next: Reference | undefined) {
  const old = useReferences.getState()[planId];
  if (old && old.url !== next?.url) URL.revokeObjectURL(old.url);
  useReferences.setState({ [planId]: next });
}

const types = ['image/png', 'image/jpeg', 'image/webp'];
export const referenceTypes = types.join(',');
export async function readReference(
  file: File,
  view: { x: number; y: number; w: number; h: number },
): Promise<Reference> {
  if (!types.includes(file.type)) throw Error('Choose a PNG, JPEG or WebP picture.');
  if (file.size > 50 * 1024 ** 2) throw Error('Choose a picture up to 50 MB.');
  const url = URL.createObjectURL(file);
  const image = new Image();
  image.src = url;
  try {
    await image.decode();
  } catch {
    URL.revokeObjectURL(url);
    throw Error('Could not read that picture.');
  }
  const { naturalWidth: width, naturalHeight: height } = image;
  return {
    url,
    name: file.name,
    width,
    height,
    x: view.x + view.w / 2,
    y: view.y + view.h / 2,
    mmPerPixel: Math.min(view.w / width, view.h / height) * 0.9,
    rotation: 0,
    opacity: 0.5,
    visible: true,
  };
}
/** Resizes the picture so two marks on it are a known distance apart. The first mark stays put. */
export function scaleReference(r: Reference, [a, b]: [RoutePoint, RoutePoint], length: number): Reference {
  const k = length / Math.hypot(b.x - a.x, b.y - a.y);
  if (!(k > 0 && Number.isFinite(k))) throw Error('Mark two different points on the picture.');
  return { ...r, mmPerPixel: r.mmPerPixel * k, x: a.x + (r.x - a.x) * k, y: a.y + (r.y - a.y) * k };
}
export function referenceSize(r: Reference) {
  const sideways = r.rotation % 180 !== 0;
  return {
    w: (sideways ? r.height : r.width) * r.mmPerPixel,
    h: (sideways ? r.width : r.height) * r.mmPerPixel,
  };
}
