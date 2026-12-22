import { create } from 'zustand';
import { effectName } from '../core/customEffect';
import { newId } from '../core/ids';
import {
  MAX_LOOKS,
  nextTag,
  sameLook,
  targetLook,
  withLook,
  type LookOption,
  type LookTarget,
} from '../core/looks';
import { edit, gestureInProgress, useEditor } from './store';

/**
 * Options stay with the open show until it is closed. They are not part of the
 * project, so they never reach a saved file, undo or an export.
 */
interface Comparisons {
  sessionId: string;
  sets: Record<string, LookOption[]>;
}
export const useLooks = create<Comparisons>(() => ({ sessionId: '', sets: {} }));
const keyOf = ({ clipId, part }: LookTarget) => JSON.stringify([clipId, part]);
const none: LookOption[] = [];

export const optionsFor = ({ sessionId, sets }: Comparisons, target: LookTarget) =>
  (sessionId === useEditor.getState().sessionId && sets[keyOf(target)]) || none;

function save(target: LookTarget, change: (options: LookOption[]) => LookOption[]) {
  const { sessionId } = useEditor.getState();
  useLooks.setState((s) => ({
    sessionId,
    sets: { ...(s.sessionId === sessionId ? s.sets : {}), [keyOf(target)]: change(optionsFor(s, target)) },
  }));
}
export type NewLook = Pick<LookOption, 'name' | 'look'> & Partial<Pick<LookOption, 'note' | 'from'>>;
/** Always adds. A revision never replaces the look it came from. */
export function addLooks(target: LookTarget, looks: NewLook[], limit = MAX_LOOKS) {
  const options = optionsFor(useLooks.getState(), target).slice();
  if (options.length + looks.length > limit)
    throw Error('Compare up to ' + limit + ' looks. Discard one to make room.');
  const added = looks.map(({ name, look, note = '', from = null }) => {
    const option = { id: newId('look'), tag: nextTag(options, from), name, note, look, from };
    options.push(option);
    return option;
  });
  save(target, () => options);
  return added;
}
export const changeLook = (
  target: LookTarget,
  id: string,
  patch: Partial<Pick<LookOption, 'name' | 'note' | 'look'>>,
) => save(target, (options) => options.map((o) => (o.id === id ? { ...o, ...patch } : o)));
export const discardLook = (target: LookTarget, id: string) =>
  save(target, (options) => options.filter((o) => o.id !== id));
export const restoreLook = (target: LookTarget, option: LookOption, index: number) =>
  save(target, (options) => [...options.slice(0, index), option, ...options.slice(index)]);

/** One undo step. The look it replaces joins the options. */
export function applyLook(target: LookTarget, option: LookOption) {
  const { committedShow, show } = useEditor.getState();
  if (gestureInProgress() || committedShow !== show) throw Error('Finish or cancel the other edit first.');
  const now = targetLook(show, target);
  if (!now) throw Error('That clip or part is no longer in the show.');
  if (now.track.lock) throw Error('Unlock ' + now.track.name + ' to use this look.');
  const next = withLook(show, target, option.look);
  if (
    !sameLook(now.look, option.look) &&
    !optionsFor(useLooks.getState(), target).some((o) => sameLook(o.look, now.look))
  )
    addLooks(
      target,
      [{ name: effectName(now.look), look: now.look, note: 'In the show before you used ' + option.tag + '.' }],
      Infinity,
    );
  edit('Use look ' + option.tag, (d) => {
    d.clips = next.clips;
  });
}
