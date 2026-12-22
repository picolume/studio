import { inspectShow } from '../core/inspection';
import type { CueSlot } from '../core/model';
import { compiled, useEditor } from './store';

interface InspectionRequest {
  expected?: { sessionId: string; revision: number };
  cue?: CueSlot;
  selectedPerformerIds?: readonly string[];
}

/** Read one committed editor snapshot. Never seek, select, save or poll devices. */
export function inspectProject(
  { expected, cue, selectedPerformerIds }: InspectionRequest = {},
  scope: 'summary' | 'local' = 'summary',
) {
  const { sessionId, revision, committedShow, show, dirty, selection, playheadMs } = useEditor.getState();
  if (expected && (expected.sessionId !== sessionId || expected.revision !== revision)) {
    throw new Error('Stale project inspection. Refresh the rehearsal briefing.');
  }
  return {
    sessionId,
    revision,
    dirty,
    previewPending: show !== committedShow,
    ...inspectShow(
      committedShow,
      compiled(committedShow),
      { selection, playheadMs, cue, selectedPerformerIds },
      scope,
    ),
  };
}
