import { freeze } from 'immer';
import { interpretReply } from '../core/assistant';
import { planEffect, type DesignedEffect, type EffectPlacement } from '../core/aiEffect';
import type { NewSetTiming } from '../core/drillEdit';
import { planFinale, type FinaleOptions } from '../core/finale';
import type { ListedEffect } from '../core/access';
import type { CueSlot, Show } from '../core/model';
import type { Proposal } from '../core/proposals';
import { getBackend } from '../platform/backend';
import { keepFrom } from './myEffects';
import { edit, gestureInProgress, loadDocument, useEditor } from './store';

export type ReviewScope =
  | { kind: 'finale'; cue: CueSlot }
  | { kind: 'assistant' }
  | { kind: 'effect' }
  | { kind: 'app' }
  | { kind: 'newSet'; timing: NewSetTiming };

const assistant = [
  'clips',
  'tracks',
  'groups',
  'profiles',
  'drill',
  'marks',
  'cues',
  'tempo',
  'sequences',
  'library',
  'lengthBeats',
  'name',
  'performers',
  'sections',
  'plans',
  'music',
  'legacyDefaultProfileId',
] as const;
// Never the recording, or what somebody saw on real props. Only the planner can
// supply a candidate. Fail closed if a future operation
// introduces a project field that the review path does not yet support.
const allowed: Record<ReviewScope['kind'], readonly (keyof Show)[]> = {
  finale: ['tracks', 'clips', 'sequences'],
  effect: ['tracks', 'clips'],
  newSet: ['drill', 'lengthBeats'],
  assistant,
  app: assistant,
};

const labels: Record<ReviewScope['kind'], string> = {
  finale: 'Apply finale',
  effect: 'Place custom effect',
  assistant: 'AI show edits',
  newSet: 'AI show edits',
  app: 'AI app edits',
};

export function changedFields(base: Show, candidate: Show, scope: Pick<ReviewScope, 'kind'>) {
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
    if (candidate.newShow) {
      if (scope.kind !== 'assistant' && scope.kind !== 'app') throw Error('This review cannot start a show.');
    } else if (!changedFields(base, candidate.show, scope).length)
      throw Error('This draft makes no changes to the project.');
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
    effect(design: DesignedEffect, placement: EffectPlacement) {
      if (scope.kind !== 'effect' || applied || pending) throw Error('Finish designing the effect first.');
      checkBase();
      return stage(planEffect(base, design, placement));
    },
    /** A draft that an outside app made earlier. It only fits the show it was planned from. */
    app(candidate: Proposal, from: Show) {
      if (scope.kind !== 'app' || applied) throw Error('Start a new review.');
      if (from !== base) throw Error('The project changed. This draft no longer fits it.');
      checkBase();
      return stage(candidate);
    },
    // The ticket is single-use. Cancellation, a newer request or closing the
    // dialog makes both late and duplicate responses inert.
    beginRequest() {
      if (scope.kind === 'finale' || scope.kind === 'app' || applied) throw Error('Start a new assistant review.');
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
    receive(ticket: symbol, text: string, effects?: ListedEffect[]) {
      if (pending !== ticket || scope.kind === 'effect') return;
      pending = undefined;
      checkBase();
      const reply = interpretReply(base, text, scope.kind === 'newSet' ? scope.timing : undefined, effects);
      if (reply.proposal) stage(reply.proposal);
      return reply;
    },
    apply(candidate: Proposal) {
      if (candidate === applied) return false;
      if (candidate.newShow) throw Error('Open a new show instead of applying it.');
      if (!draft || candidate !== draft || pending) throw Error('Review the current draft before applying.');
      checkBase();
      const keys = changedFields(base, candidate.show, scope);
      // Consume before notifying store subscribers. Repeated clicks cannot replay an edit, even after Undo.
      applied = candidate;
      draft = undefined;
      edit(labels[scope.kind], (show) => {
        for (const key of keys) Object.assign(show, { [key]: candidate.show[key] });
      });
      void keepFrom(candidate);
      return true;
    },
    /**
     * Opens a drafted show in place of the open one, once. The person has already decided
     * about unsaved changes. `around` runs while the show changes hands and may still refuse.
     */
    async open(candidate: Proposal, around = (load: () => void) => load()) {
      const ready = () => {
        if (!candidate.newShow || candidate !== draft || pending)
          throw Error('Review the current draft before opening it.');
        checkBase();
      };
      ready();
      await getBackend().resetAudio();
      // Something may have happened in between.
      ready();
      around(() => {
        applied = candidate;
        draft = undefined;
        // Unsaved from the start, so closing Studio asks about it.
        loadDocument(structuredClone(candidate.show), null, 'next', true);
      });
      void keepFrom(candidate);
    },
  };
}
