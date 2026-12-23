import { adoptEffect, isEffect, newest, quickStep, unsavedEffects, type Reusable } from '../core/myEffects';
import type { SavedLink, Show } from '../core/model';
import { newId } from '../core/ids';
import { targetProfile } from '../core/sequenceStart';
import { edit, toast } from '../state/store';
import { useMyEffects } from '../state/myEffects';
import { addClip, setPlaying, snapBeat, targetTrackId } from '../state/commands';
import { beat, get, set, space, useSpace } from './session';

/** Where a reusable effect comes from, so a drag or a click can find it again. */
export interface EffectRef {
  from: 'show' | 'mine' | 'used' | 'builtin';
  id: string;
}
export const DRAG = 'application/x-picolume-saved';

export function findEffect({ from, id }: EffectRef): Reusable | undefined {
  const { show } = get();
  if (from === 'builtin') return undefined;
  if (from === 'mine') return useMyEffects.getState().items.find((s) => s.id === id);
  if (from === 'used') return unsavedEffects(show).find((u) => u.item.id === id)?.item;
  return show.library?.filter(isEffect).find((s) => s.id === id);
}
/** What a placed copy remembers. Effects kept on this computer join the show's own library first. */
export function linkFor(draft: Show, from: EffectRef['from'], item: Reusable, version = item.versions.length) {
  if (from === 'used' || from === 'builtin') return null;
  return from === 'mine' ? adoptEffect(draft, item) : ({ id: item.id, version } satisfies Omit<SavedLink, 'fit'>);
}

/** Adds an effect the way a built-in one is added. Asks first when Studio would have to guess. */
export function placeEffect(ref: EffectRef, trackId: string | null, start: number) {
  if (ref.from === 'builtin') {
    const before = get().show;
    addClip(ref.id, trackId, start);
    // A locked track refuses, and says why.
    if (get().show !== before) space({ tab: 'Inspector' });
    return;
  }
  const item = findEffect(ref);
  if (!item) return toast('That effect is no longer there', 'error');
  const { show } = get();
  const track = show.tracks.find((t) => t.id === trackId);
  if (!track) return toast('Add a track first');
  if (track.lock) return toast(track.name + ' is locked. Unlock it to add clips.');
  const profile = targetProfile(show, track.id);
  const build = profile ? { leds: profile.ledCount, parts: profile.design?.parts ?? [] } : null;
  const quick = quickStep(item, build);
  if (!quick) {
    setPlaying(false);
    return space({ effect: { from: ref.from, id: ref.id, trackId: track.id, start } });
  }
  const at = Math.max(0, Math.min(start, show.lengthBeats - 0.5));
  const id = newId('clip');
  try {
    edit('Add ' + item.name, (d) => {
      const link = linkFor(d, ref.from, item);
      const { step } = quick;
      d.clips.push({
        ...step,
        ...(link && item.kind === 'effect' && { saved: { ...link, fit: quick.fit! } }),
        id,
        trackId: track.id,
        start: at,
        length: Math.min(quick.length ?? 16, show.lengthBeats - at),
      });
    });
  } catch (e) {
    return toast((e as Error).message, 'error');
  }
  set({ selection: { clipIds: [id], trackId: null } });
  space({ tab: 'Inspector' });
  if (quick.fitted)
    toast('Fitted ' + item.name + ' from ' + newest(item).leds + ' to ' + build!.leds + ' lights, same lap time');
}

export const pick = (picked: EffectRef | null) => space({ picked });
/** Adds the effect somebody is looking at to the chosen track at the playhead. */
export function addPicked() {
  const { picked, tab } = useSpace.getState();
  if (picked && tab === 'Effects') placeEffect(picked, targetTrackId(), snapBeat(beat()));
}
