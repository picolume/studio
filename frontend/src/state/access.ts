import { create } from 'zustand';
import { AccessError, answerAccess, savedEffects, type Sharing } from '../core/access';
import { newId } from '../core/ids';
import { chooseFrames, type Frame } from '../core/pictures';
import type { Access } from '../platform/backend';
import { forgetDesigns, suggestEffect } from './appDesigns';
import {
  clearDrafts,
  draftedShow,
  draftStatus,
  fields,
  forgetRecords,
  openingOwnShow,
  previewDraft,
  proposeDraft,
  useDrafts,
  watchDrafts,
} from './appDrafts';
import { useAudio } from './audio';
import { loadMyEffects, useMyEffects } from './myEffects';
import { compiled, toast, useEditor } from './store';

/** What an outside AI app may read and suggest right now. Access is never saved, so every start of Studio begins off. */
interface AccessState {
  phase: 'off' | 'waiting' | 'asking' | 'connected';
  app: { connection: number; name: string; version: string } | null;
  sharing: Sharing;
  /** Reads answered for the connected app. */
  reads: number;
  last: string;
}
const closed = { phase: 'off', app: null, reads: 0, last: '' } as const;
const saved = 'PicoLume.ai.share';
/** Everything is on until somebody turns it off. What they turned off stays off, in this and every later show. */
export function sharingChoices(): Sharing {
  let kept: Partial<Record<keyof Sharing, unknown>> | null = null;
  try {
    kept = JSON.parse(localStorage.getItem(saved) ?? '{}');
  } catch {
    // Nothing was kept.
  }
  const on = (kind: keyof Sharing) => kept?.[kind] !== false;
  return { names: on('names'), positions: on('positions'), drafts: on('drafts'), playback: on('playback') };
}
export const useAccess = create<AccessState>(() => ({ ...closed, sharing: sharingChoices() }));
const get = useAccess.getState;
const set = useAccess.setState;

let api: Access | undefined;
/** The document the current permission covers. Its public name says nothing about the project. */
let grant: { session: string; document: string } | null = null;
/** Refs for saved effects, in the order this connection first saw them. My effects can change without a new revision. */
let effectRefs = new Map<string, string>();
const effectRef = (id: string) => {
  const ref = effectRefs.get(id) ?? 'effect' + (effectRefs.size + 1);
  effectRefs.set(id, ref);
  return ref;
};
/** Opens the question or the draft unless a person is doing something else. True when it is showing. */
let bring: (what: 'asking' | 'draft' | 'effect') => boolean = () => false;
let selectedPerformers: () => readonly string[] = () => [];
export const readSelection = (read: () => readonly string[]) => {
  selectedPerformers = read;
};

/** Draws frames as a JPEG data URL. Set by the window, which has the drawing code. */
let draw: (frames: Frame[]) => string = () => {
  throw Error('Nothing can draw here.');
};
export const drawWith = (painter: typeof draw) => {
  draw = painter;
};

const words: Record<string, string> = {
  studio_overview: 'the overview',
  studio_check_show: 'the show check',
  studio_inspect: 'show details',
  studio_look: 'a picture',
};

export async function openAccess() {
  if (!api || get().phase !== 'off') return;
  grant = { session: useEditor.getState().sessionId, document: newId('show') };
  set({ ...closed, phase: 'waiting' });
  void loadMyEffects();
  try {
    await api.start();
  } catch (e) {
    closeAccess();
    toast(e instanceof Error ? e.message : String(e), 'error');
  }
}
export function closeAccess(why?: string) {
  if (get().phase === 'off') return;
  grant = null;
  forgetDesigns();
  clearDrafts();
  set(closed);
  void api?.stop().catch(() => {});
  if (why) toast(why);
}
export async function decideAccess(yes: boolean) {
  const { app, phase } = get();
  if (!api || !app || phase !== 'asking') return;
  if (!yes) {
    // The app hears that it was refused, and leaving turns access off.
    declined = app.connection;
    set({ phase: 'waiting', app: null });
  } else {
    effectRefs = new Map();
    set({ phase: 'connected' });
  }
  try {
    await api.allow(app.connection, yes);
  } catch (e) {
    set({ phase: 'waiting', app: null });
    toast(e instanceof Error ? e.message : String(e), 'error');
  }
}
let declined = 0;
export function share(change: Partial<Sharing>) {
  const sharing = { ...get().sharing, ...change };
  set({ sharing });
  try {
    localStorage.setItem(saved, JSON.stringify(sharing));
  } catch {
    // The choice still holds until Studio closes.
  }
}

function answer(tool: string, args: string) {
  const s = useEditor.getState();
  if (!grant || grant.session !== s.sessionId || get().phase !== 'connected')
    throw new AccessError('access_ended', 'Studio ended the connection.');
  let parsed: unknown;
  try {
    parsed = args ? JSON.parse(args) : {};
  } catch {
    throw new AccessError('bad_request', 'Arguments must be an object.');
  }
  const { phase, items } = useMyEffects.getState();
  const mine = phase === 'ready' ? items : [];
  const effects = savedEffects(s.committedShow, mine, effectRef);
  const caller = {
    document: grant.document,
    app: get().app!.name,
    sharing: get().sharing,
    effects,
    show: () => bring(tool === 'studio_design_effect' ? 'effect' : 'draft'),
  };
  if (tool === 'studio_design_effect') return suggestEffect(parsed, caller);
  if (tool === 'studio_propose') return proposeDraft(parsed, caller);
  if (tool === 'studio_draft_status') return draftStatus(parsed, caller);
  if (tool === 'studio_preview') return previewDraft(parsed, caller);
  if (tool === 'studio_look')
    return look(fields(parsed, ['document', 'revision', 'draft', 'prop', 'plan', 'beats', 'camera']));
  return answerAccess(tool, parsed, get().sharing, {
    document: grant.document,
    revision: s.revision,
    dirty: s.dirty,
    dragging: s.show !== s.committedShow,
    show: s.committedShow,
    result: compiled(s.committedShow),
    context: {
      playheadMs: s.playheadMs,
      selection: s.selection,
      selectedPerformerIds: selectedPerformers(),
    },
    effects: phase === 'ready' ? effects : null,
    peaks: useAudio.getState().peaks,
  });
}
/** The helper turns image into a picture and leaves the rest as text. */
function look({ document, revision, draft, ...ask }: Record<string, unknown>) {
  const s = useEditor.getState();
  if (document !== grant!.document || revision !== s.revision)
    throw new AccessError('stale_revision', 'The show changed since then.', 'Call studio_overview again.');
  const base = s.committedShow;
  const next = draft === undefined ? base : draftedShow(draft);
  const { frames, note } = chooseFrames(ask, base, next, get().sharing);
  return {
    document,
    revision,
    ...(draft === undefined ? {} : { draft }),
    captions: frames.map((f) => f.caption),
    note,
    image: { mimeType: 'image/jpeg', data: draw(frames).split(',')[1] },
  };
}

export function startAccessWatch(access: Access | undefined, show: typeof bring) {
  if (!access) return () => {};
  api = access;
  bring = show;
  let session = useEditor.getState().sessionId;
  const stops = [
    access.onAsking((app) => {
      if (get().phase !== 'waiting') return;
      set({ phase: 'asking', app, reads: 0, last: '' });
      show('asking');
    }),
    access.onCall(({ connection, call, tool, args }) => {
      if (get().app?.connection !== connection) return;
      let result = '',
        failure = '';
      try {
        result = JSON.stringify(answer(tool, args));
        if (words[tool]) set((s) => ({ reads: s.reads + 1, last: words[tool]! }));
      } catch (e) {
        failure = JSON.stringify(
          e instanceof AccessError
            ? { code: e.code, message: e.message, next: e.next }
            : { code: 'failed', message: 'Studio could not do that.' },
        );
      }
      void access.reply(call, result, failure).catch(() => {});
    }),
    access.onGone(({ connection }) => {
      if (connection === declined) {
        declined = 0;
        return closeAccess();
      }
      if (get().app?.connection !== connection) return;
      if (get().phase === 'connected') toast(get().app!.name + ' disconnected');
      if (useDrafts.getState().waiting) toast('Its draft is still waiting for you');
      forgetRecords();
      forgetDesigns();
      set({ phase: 'waiting', app: null, reads: 0, last: '' });
    }),
    watchDrafts(),
    // Permission covers one show. Another one needs a new decision.
    useEditor.subscribe((s) => {
      if (s.sessionId === session) return;
      session = s.sessionId;
      forgetDesigns();
      // A new show that the app wrote and a person just opened. Nothing in it is private from the app.
      if (grant && openingOwnShow()) {
        grant = { session, document: newId('show') };
        return;
      }
      clearDrafts();
      if (grant) closeAccess('Another show opened. AI apps can no longer read it.');
    }),
  ];
  return () => {
    stops.forEach((stop) => stop());
    closeAccess();
    api = undefined;
    bring = () => false;
  };
}
