import { changeTime, type TimeChange, type TimeEdit } from '../core/showTime';
import type { Show } from '../core/model';
import { recordingWith, useAudio } from './audio';
import { seekBeat, setPlaying } from './commands';
import { edit, useEditor } from './store';

/** Works out the change, or says why it cannot be done. */
export function planTime(show: Show, request: TimeEdit, musicMs: number | null): TimeChange | string {
  try {
    return changeTime(show, request, musicMs);
  } catch (e) {
    return e instanceof Error ? e.message : String(e);
  }
}

/** Applies exactly what the window described, as one step to undo. */
export async function applyTime(request: TimeEdit) {
  const base = useEditor.getState().committedShow;
  const { peaks, recording } = useAudio.getState();
  const plan = changeTime(base, request, peaks?.durationMs ?? null);
  const next = plan.show;
  // Everything on the music map moved with the cut, so nobody has to check it again.
  if (next.music?.recording && recording && next.audio?.segments !== base.audio?.segments) {
    const now = await recordingWith(next.audio!);
    const known = (id?: string) => id === recording.id;
    if (now && known(next.music.recording.id))
      next.music = {
        ...next.music,
        recording: now,
        moments: next.music.moments.map((m) => (known(m.recording) ? { ...m, recording: now.id } : m)),
        rejected: next.music.rejected.map((r) => (known(r.recording) ? { ...r, recording: now.id } : r)),
      };
  }
  if (useEditor.getState().committedShow !== base) throw Error('The show changed. Check the list and try again.');
  setPlaying(false);
  const { loop } = useEditor.getState();
  edit(request.kind === 'insert' ? 'Insert time' : 'Remove time', (d) => {
    for (const key of ['lengthBeats', 'tempo', 'clips', 'marks', 'cues', 'drill', 'audio', 'music'] as const)
      if (next[key] !== base[key]) Object.assign(d, { [key]: next[key] });
  });
  const startBeat = plan.move(loop.startBeat),
    endBeat = Math.min(plan.move(loop.endBeat), next.lengthBeats);
  useEditor.setState({ loop: { on: loop.on && endBeat > startBeat, startBeat, endBeat } });
  // A cut is judged by hearing what leads into it.
  seekBeat(request.kind === 'insert' ? request.at : Math.max(0, request.from - 4));
}
