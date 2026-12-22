import { produce } from 'immer';
import { create } from 'zustand';
import { clockOf, holdHits, reviewTiming } from '../core/music';
import type { Show } from '../core/model';
import { edit, useEditor } from './store';

export interface TimingRequest {
  label: string;
  /** Changes only the tempo map or where beat one falls. */
  recipe: (show: Show) => void;
  done?: () => void;
}
export const useTiming = create<{ request?: TimingRequest }>(() => ({}));

/** The change with everything on a fixed hit kept there, or left on its counts. */
export function planTiming(show: Show, request: TimingRequest, hold = true) {
  let problems: string[] = [];
  const after = produce(show, (d) => {
    const before = clockOf(d);
    request.recipe(d);
    if (hold) problems = holdHits(d, before);
  });
  return { after, review: reviewTiming(show, after, problems) };
}
export function applyTiming(request: TimingRequest, hold = true) {
  edit(request.label, (d) => {
    const before = clockOf(d);
    request.recipe(d);
    if (hold) holdHits(d, before);
  });
  request.done?.();
}
/** Applies a tempo or first-beat change at once when nothing on the music map moves. Otherwise asks first. */
export function changeTiming(request: TimingRequest) {
  if (planTiming(useEditor.getState().committedShow, request).review.needed) useTiming.setState({ request });
  else applyTiming(request);
}
