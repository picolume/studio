import { freeze } from 'immer';
import { interpretReply } from '../core/assistant';
import type { NewSetTiming } from '../core/drillEdit';
import { planFinale, type FinaleOptions } from '../core/finale';
import type { CueSlot, Show } from '../core/model';
import type { Proposal } from '../core/proposals';
import { edit, gestureInProgress, useEditor } from './store';

export type ReviewScope =
  { kind: 'finale'; cue: CueSlot } | { kind: 'assistant' } | { kind: 'newSet'; timing: NewSetTiming };

// Only the planner can supply a candidate. Fail closed if a future operation
// introduces a project field that the review path does not yet support.
const allowed: Record<ReviewScope['kind'], readonly (keyof Show)[]> = {
  finale: ['tracks', 'clips', 'sequences'],
  newSet: ['drill', 'lengthBeats'],
  assistant: [
    'clips',
    'tracks',
    'groups',
    'profiles',
    'drill',
    'marks',
    'cues',
    'tempo',
    'sequences',
    'lengthBeats',
  ],
};

function changedFields(base: Show, candidate: Show, scope: ReviewScope) {
  const keys = new Set([...Object.keys(base), ...Object.keys(candidate)] as (keyof Show)[]);
  const changes = [...keys].filter((key) => JSON.stringify(base[key]) !== JSON.stringify(candidate[key]));
  if (changes.some((key) => !allowed[scope.kind].includes(key))) {
    throw Error('The draft changes fields outside this review. Request a new draft.');
  }
  return changes;
}

/** One local review, bound to the committed document and edit scope that opened it. */
export function createReview(requested: ReviewScope, blocked: () => boolean) {
  const scope = structuredClone(requested);
  const { sessionId, revision, committedShow: base } = useEditor.getState();
  let draft: Proposal | undefined;
  let applied: Proposal | undefined;
  let pending: symbol | undefined;

  function checkBase() {
    const editor = useEditor.getState();
    if (editor.sessionId !== sessionId || editor.revision !== revision || editor.committedShow !== base)
      throw Error('The project changed. Close this review and start a new draft.');
    if (gestureInProgress() || editor.show !== base || blocked())
      throw Error('Finish or cancel the other edit before continuing.');
  }

  function stage(candidate: Proposal) {
    const changes = changedFields(base, candidate.show, scope);
    if (!changes.length) throw Error('This draft makes no changes to the project.');
    // Replace the previous preview only after a successful plan. Preserve generated IDs.
    draft = freeze(candidate, true);
    return draft;
  }

  function discard() {
    pending = undefined;
    draft = undefined;
  }

  return {
    base,
    discard,
    finale(options: FinaleOptions) {
      if (scope.kind !== 'finale' || applied) throw Error('Start a new finale review.');
      checkBase();
      return stage(planFinale(base, scope.cue, options));
    },
    // The ticket is single-use. Cancellation, a newer request or closing the
    // dialog makes both late and duplicate responses inert.
    beginRequest() {
      if (scope.kind === 'finale' || applied) throw Error('Start a new assistant review.');
      checkBase();
      const ticket = Symbol();
      pending = ticket;
      return ticket;
    },
    isPending(ticket: symbol) {
      return pending === ticket;
    },
    cancelRequest() {
      pending = undefined;
    },
    receive(ticket: symbol, text: string) {
      if (pending !== ticket) return;
      pending = undefined;
      checkBase();
      const reply = interpretReply(base, text, scope.kind === 'newSet' ? scope.timing : undefined);
      if (reply.proposal) stage(reply.proposal);
      return reply;
    },
    apply(candidate: Proposal) {
      if (candidate === applied) return false;
      if (!draft || candidate !== draft || pending) throw Error('Review the current draft before applying.');
      checkBase();
      const keys = changedFields(base, candidate.show, scope);
      // Consume before notifying store subscribers. Repeated clicks cannot replay an edit, even after Undo.
      applied = candidate;
      draft = undefined;
      edit(scope.kind === 'finale' ? 'Apply finale' : 'AI show edits', (show) => {
        for (const key of keys) Object.assign(show, { [key]: candidate.show[key] });
      });
      return true;
    },
  };
}
