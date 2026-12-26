import { freeze } from 'immer';
import { create } from 'zustand';
import { AccessError, type ListedEffect, type Sharing } from '../core/access';
import { describeAppDraft, parseDraft, planAppDraft } from '../core/appDraft';
import { newId } from '../core/ids';
import type { Show } from '../core/model';
import type { Proposal } from '../core/proposals';
import { tempoMapOf } from '../core/tempo';
import { changedFields, type createReview } from './review';
import { gestureInProgress, useEditor } from './store';

/**
 * Drafts from an AI app outside Studio. One can wait at a time. Only the review in
 * Studio applies one, and any edit to the show ends the wait.
 */
export type DraftStatus = 'pending' | 'applied' | 'declined' | 'superseded' | 'expired';
export interface AppDraft {
  id: string;
  /** What the app called itself. */
  app: string;
  explanation?: string;
  base: Show;
  proposal: Proposal;
}
interface Playing {
  /** Changes with every request, so the same passage can start again. */
  turn: number;
  draft: string;
  startMs: number;
  endMs: number;
  camera?: PreviewCamera;
}
const cameras = ['Overhead', 'Stadium', 'Strips'] as const;
type PreviewCamera = (typeof cameras)[number];

export const useDrafts = create<{ waiting: AppDraft | null; playing: Playing | null }>(() => ({
  waiting: null,
  playing: null,
}));
const get = useDrafts.getState;
const set = useDrafts.setState;

interface Kept {
  connection: number;
  id: string;
  /** The whole request, to tell a retry from a different one with the same ID. */
  asked: string;
  status: DraftStatus;
  /** The revision it was planned from. */
  revision: number;
  appliedAs?: number;
  newShow?: true;
  replacedBy?: string;
}
/** This connection's drafts by request. A new connection cannot see them. */
let records = new Map<string, Kept>();
let recent: number[] = [];
let applying = false;

const MOST = 200;
const PER_MINUTE = 10;

export interface Caller {
  connection: number;
  document: string;
  app: string;
  sharing: Sharing;
  effects: ListedEffect[];
  /** Brings the review up if nothing else needs the person. True when it is showing. */
  show: () => boolean;
}

function settle(status: Exclude<DraftStatus, 'pending'>, more: Partial<Kept> = {}) {
  const { waiting } = get();
  if (!waiting) return;
  for (const r of records.values()) if (r.id === waiting.id) Object.assign(r, { status, ...more });
  set({ waiting: null, playing: null });
}

const meanings: Record<DraftStatus, string> = {
  pending: 'Waiting for a person to decide in Studio. The show has not changed.',
  applied: 'A person applied it. That does not save the file, and they may have undone it since.',
  declined: 'A person declined it. The show did not change. Ask them what they want before trying again.',
  superseded: 'A later draft took its place. It was never applied.',
  expired: 'The show changed first, so it no longer fits. It was never applied. Read the show again.',
};
const report = (r: Kept, document: string) => ({
  document,
  draft: r.id,
  status: r.status,
  meaning: meanings[r.status],
  plannedFrom: r.revision,
  revision: useEditor.getState().revision,
  ...(r.replacedBy ? { replacedBy: r.replacedBy } : {}),
  ...(r.appliedAs !== undefined ? { appliedAsRevision: r.appliedAs } : {}),
  ...(r.newShow && r.status === 'applied'
    ? { next: 'The new show is open under this document. It has no file yet. Call studio_overview to go on.' }
    : {}),
});

/** Worked out again each time, so a retry follows what is shared now. */
function summary(r: Kept, sharing: Sharing) {
  const { waiting } = get();
  return waiting?.id === r.id ? { summary: describeAppDraft(waiting.base, waiting.proposal, sharing) } : {};
}

export function fields(raw: unknown, allowed: string[]): Record<string, unknown> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw))
    throw new AccessError('bad_request', 'Arguments must be an object.');
  if (Object.keys(raw).some((k) => !allowed.includes(k)))
    throw new AccessError('bad_request', 'That tool takes only: ' + allowed.join(', ') + '.');
  return raw as Record<string, unknown>;
}
const refuse = (what: string, choice: string): never => {
  throw new AccessError(
    'not_allowed',
    'The user has not allowed ' + what + '.',
    'They can turn on ' + choice + ' in PicoLume Studio under AI, Use your own AI app.',
  );
};
const find = (id: unknown, connection: number) => {
  const r = [...records.values()].find((r) => r.id === id && r.connection === connection);
  if (!r)
    throw new AccessError(
      'unknown_draft',
      'Studio has no draft like that from this connection.',
      'Use the draft that studio_propose returned.',
    );
  return r;
};

export function proposeDraft(raw: unknown, caller: Caller) {
  if (!caller.sharing.drafts) refuse('suggestions', 'Suggest changes');
  const args = fields(raw, ['document', 'revision', 'request', 'replaces', 'explanation', 'actions']);
  if (typeof args.document !== 'string' || typeof args.revision !== 'number')
    throw new AccessError('bad_request', 'Give document and revision.', 'Call studio_overview first.');
  const ask = parseDraft(args);
  const editor = useEditor.getState();
  // A retry comes first. Its draft may already be applied, which changed the revision.
  const asked = JSON.stringify([args.document, args.revision, ask]);
  const key = caller.connection + ':' + ask.request;
  const earlier = records.get(key);
  if (earlier) {
    if (earlier.asked !== asked)
      throw new AccessError(
        'request_reused',
        'That request ID belongs to a different draft.',
        'Use a new request ID for new changes.',
      );
    return { ...report(earlier, caller.document), ...summary(earlier, caller.sharing) };
  }
  if (args.document !== caller.document || args.revision !== editor.revision)
    throw new AccessError('stale_revision', 'The show changed since then.', 'Call studio_overview again.');
  if (gestureInProgress() || editor.show !== editor.committedShow)
    throw new AccessError('show_busy', 'Somebody is in the middle of an edit.', 'Try again in a few seconds.');
  const { waiting } = get();
  if (ask.replaces !== undefined && find(ask.replaces, caller.connection).id !== waiting?.id)
    throw new AccessError(
      'draft_closed',
      'The draft to replace is no longer waiting.',
      'Call studio_draft_status, then send this without replaces.',
    );
  if (waiting && !ask.replaces)
    throw new AccessError(
      'draft_waiting',
      'Another draft is waiting for the user.',
      'Ask them to decide in Studio, or give your own waiting draft in replaces.',
    );
  const minuteAgo = Date.now() - 60_000;
  recent = recent.filter((t) => t > minuteAgo);
  if (recent.length >= PER_MINUTE || records.size >= MOST)
    throw new AccessError(
      'too_many_drafts',
      'That is too many drafts.',
      'Wait for the user before suggesting more.',
    );
  recent.push(Date.now());

  const base = editor.committedShow;
  const proposal = freeze(planAppDraft(base, ask.actions, caller.sharing, caller.effects), true);
  if (!proposal.newShow && !changedFields(base, proposal.show, { kind: 'app' }).length)
    throw new AccessError('no_change', 'That would leave the show as it is.', 'Inspect the show again.');
  const id = newId('draft');
  const record: Kept = {
    connection: caller.connection,
    id,
    asked,
    status: 'pending',
    revision: editor.revision,
    ...(proposal.newShow && { newShow: true }),
  };
  settle('superseded', { replacedBy: id });
  records.set(key, record);
  set({ waiting: { id, app: caller.app, explanation: ask.explanation || undefined, base, proposal } });
  const showing = caller.show();
  return { ...report(record, caller.document), showing, ...summary(record, caller.sharing) };
}

/** The show as this draft would leave it, while it waits. */
export function draftedShow(id: unknown, connection: number): Show {
  const { waiting } = get();
  if (waiting?.id !== find(id, connection).id)
    throw new AccessError('draft_closed', 'That draft is no longer waiting.', 'Call studio_draft_status.');
  return waiting.proposal.show;
}

export function draftStatus(raw: unknown, caller: Caller) {
  return report(find(fields(raw, ['draft']).draft, caller.connection), caller.document);
}

export function previewDraft(raw: unknown, caller: Caller) {
  if (!caller.sharing.drafts || !caller.sharing.playback) refuse('previews', 'Play previews');
  const args = fields(raw, ['draft', 'from', 'to', 'camera']);
  const record = find(args.draft, caller.connection);
  const { waiting, playing } = get();
  if (waiting?.id !== record.id)
    throw new AccessError('draft_closed', 'That draft is no longer waiting.', 'Call studio_draft_status.');
  const { show, start } = waiting.proposal;
  const beat = (key: 'from' | 'to', otherwise: number) => {
    const value = args[key] ?? otherwise;
    if (typeof value !== 'number' || !(value >= 0 && value <= show.lengthBeats))
      throw new AccessError('bad_request', key + ' must be a beat from 0 to ' + show.lengthBeats + '.');
    return value;
  };
  const from = beat('from', Math.max(0, start - 4));
  const to = beat('to', show.lengthBeats);
  const tm = tempoMapOf(show.tempo);
  const startMs = Math.floor(tm.beatToMs(from)),
    endMs = Math.floor(tm.beatToMs(to));
  if (startMs >= endMs) throw new AccessError('bad_request', 'from must come before to.');
  const camera = cameras.find((c) => c === args.camera);
  if (args.camera !== undefined && !camera)
    throw new AccessError('bad_request', 'camera must be ' + cameras.join(', ') + '.');
  if (!caller.show())
    throw new AccessError(
      'window_busy',
      'Studio is showing something else, or the show is playing.',
      'Ask the user to choose AI draft at the top of Studio.',
    );
  set({ playing: { turn: (playing?.turn ?? 0) + 1, draft: record.id, startMs, endMs, camera } });
  return {
    draft: record.id,
    status: record.status,
    playing: true,
    startMs,
    endMs,
    note: 'Playing on the screen of this computer. No prop receives anything, and nobody has said that they watched it.',
  };
}

/** The only way a draft reaches the show. The review checks everything again first. */
export function applyDraft(draft: AppDraft, review: ReturnType<typeof createReview>) {
  if (get().waiting !== draft) throw Error('This draft is no longer waiting.');
  const staged = review.app(draft.proposal, draft.base);
  applying = true;
  try {
    review.apply(staged);
  } finally {
    applying = false;
  }
  settle('applied', { appliedAs: useEditor.getState().revision });
}
/** Set while the connected app's own new show opens. Its permission goes along, because that show holds nothing it did not write. */
let opening = false;
export const openingOwnShow = () => opening;
/** Opens the show an app put together, in place of the open one. The person has already decided about unsaved changes. */
export async function openNewShow(draft: AppDraft, review: ReturnType<typeof createReview>) {
  const waits = () => {
    if (get().waiting !== draft) throw Error('This draft is no longer waiting.');
  };
  waits();
  await review.open(review.app(draft.proposal, draft.base), (load) => {
    waits();
    applying = true;
    opening = [...records.values()].some((r) => r.id === draft.id);
    try {
      load();
    } finally {
      applying = opening = false;
    }
  });
  settle('applied', { appliedAs: useEditor.getState().revision });
}
/** Closing the review ends what an app asked to play, so opening it again stays quiet. */
export const stopPreview = () => set({ playing: null });
export function declineDraft(draft: AppDraft) {
  if (get().waiting === draft) settle('declined');
}

/** The app left. Somebody can still decide about its draft, but no other app can ask about it. */
export function forgetRecords(connection?: number) {
  if (connection !== undefined) {
    for (const [key, r] of records) if (r.connection === connection) records.delete(key);
    return;
  }
  records = new Map();
  recent = [];
}
/** Access ended or another show opened, so nothing may wait. */
export function clearDrafts() {
  settle('expired');
  forgetRecords();
}

/** Any edit, undo or redo ends the wait, because the draft was planned from an older show. */
export const watchDrafts = () =>
  useEditor.subscribe((s) => {
    const { waiting } = get();
    if (waiting && !applying && s.committedShow !== waiting.base) settle('expired');
  });
