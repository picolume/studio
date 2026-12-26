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
  watchDrafts,
} from './appDrafts';
import { useAudio } from './audio';
import { loadMyEffects, useMyEffects } from './myEffects';
import { compiled, toast, useEditor } from './store';

interface Client {
  connection: number;
  name: string;
  version: string;
}
interface AccessState {
  phase: 'off' | 'waiting' | 'connected';
  clients: Client[];
  sharing: Sharing;
  reads: number;
  last: string;
  problem: string;
}
const closed = { phase: 'off' as const, clients: [], reads: 0, last: '', problem: '' };
const server = 'PicoLume.mcp.enabled';
const saved = 'PicoLume.ai.share';
/** Keep existing preferences. New users opt in to sharing names and positions. */
export function sharingChoices(): Sharing {
  let kept: Partial<Record<keyof Sharing, unknown>> | null = null;
  try {
    kept = JSON.parse(localStorage.getItem(saved) ?? '{}');
  } catch {
    // Nothing was kept.
  }
  return {
    names: kept?.names === true,
    positions: kept?.positions === true,
    drafts: kept?.drafts !== false,
    playback: kept?.playback !== false,
  };
}
export const useAccess = create<AccessState>(() => ({ ...closed, sharing: sharingChoices() }));
const get = useAccess.getState;
const set = useAccess.setState;

let api: Access | undefined;
let stopping: Promise<void> | undefined;
/** The document the current permission covers. Its public name says nothing about the project. */
let grant: { session: string; document: string } | null = null;
/** Refs for saved effects in the current show. My effects can change without a new revision. */
let effectRefs = new Map<string, string>();
const effectRef = (id: string) => {
  const ref = effectRefs.get(id) ?? 'effect' + (effectRefs.size + 1);
  effectRefs.set(id, ref);
  return ref;
};
/** Opens the preview unless a person is doing something else. True when it is showing. */
let bring: (what: 'draft' | 'effect') => boolean = () => false;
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

/** Explicit changes persist. A window closing or a busy pipe must not change the preference. */
export function enableServer(enabled: boolean) {
  try {
    localStorage.setItem(server, String(enabled));
  } catch {
    toast('Could not remember the MCP server setting for next time.', 'error');
  }
  if (enabled) void openAccess();
  else closeAccess();
}
export async function openAccess() {
  if (!api || get().phase !== 'off') return;
  const attempt = (grant = { session: useEditor.getState().sessionId, document: newId('show') });
  effectRefs.clear();
  set({ ...closed, phase: 'waiting' });
  void loadMyEffects();
  try {
    if (stopping) await stopping;
    if (grant !== attempt) return;
    await api.start();
  } catch (e) {
    if (grant !== attempt) return;
    grant = null;
    set({ ...closed, problem: e instanceof Error ? e.message : String(e) });
  }
}
export function closeAccess() {
  const listening = get().phase !== 'off';
  grant = null;
  forgetDesigns();
  clearDrafts();
  set(closed);
  if (listening) stopping = api?.stop().catch(() => {});
}

function disconnected(connection: number) {
  if (!get().clients.some((c) => c.connection === connection)) return;
  const clients = get().clients.filter((c) => c.connection !== connection);
  forgetRecords(connection);
  forgetDesigns(connection);
  set({ clients, phase: clients.length ? 'connected' : 'waiting' });
}

export function share(change: Partial<Sharing>) {
  const sharing = { ...get().sharing, ...change };
  set({ sharing });
  try {
    localStorage.setItem(saved, JSON.stringify(sharing));
  } catch {
    // The choice still holds until Studio closes.
  }
}

function answer(client: Client, tool: string, args: string) {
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
    app: client.name,
    connection: client.connection,
    sharing: get().sharing,
    effects,
    show: () => bring(tool === 'studio_design_effect' ? 'effect' : 'draft'),
  };
  if (tool === 'studio_design_effect') return suggestEffect(parsed, caller);
  if (tool === 'studio_propose') return proposeDraft(parsed, caller);
  if (tool === 'studio_draft_status') return draftStatus(parsed, caller);
  if (tool === 'studio_preview') return previewDraft(parsed, caller);
  if (tool === 'studio_look')
    return look(
      client.connection,
      fields(parsed, ['document', 'revision', 'draft', 'prop', 'plan', 'beats', 'camera']),
    );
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
function look(connection: number, { document, revision, draft, ...ask }: Record<string, unknown>) {
  const s = useEditor.getState();
  if (document !== grant!.document || revision !== s.revision)
    throw new AccessError('stale_revision', 'The show changed since then.', 'Call studio_overview again.');
  const base = s.committedShow;
  const next = draft === undefined ? base : draftedShow(draft, connection);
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
      if (get().phase === 'off') return;
      set((s) => ({ phase: 'connected', clients: [...s.clients, app] }));
      void access.allow(app.connection, true).catch(() => disconnected(app.connection));
    }),
    access.onCall(({ connection, call, tool, args }) => {
      const client = get().clients.find((c) => c.connection === connection);
      if (!client) return;
      let result = '',
        failure = '';
      try {
        result = JSON.stringify(answer(client, tool, args));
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
    access.onGone(({ connection }) => disconnected(connection)),
    watchDrafts(),
    // The listener follows the editor. Every show gets a fresh document ID.
    useEditor.subscribe((s) => {
      if (s.sessionId === session) return;
      session = s.sessionId;
      if (!grant) return;
      grant.session = session;
      grant.document = newId('show');
      effectRefs.clear();
      forgetDesigns();
      if (!openingOwnShow()) clearDrafts();
      set({ reads: 0, last: '' });
    }),
  ];
  // Subscribe before opening the pipe so the first client cannot be missed.
  try {
    if (typeof localStorage === 'undefined' || localStorage.getItem(server) !== 'false') void openAccess();
  } catch {
    set({ problem: 'Could not read the MCP server preference.' });
  }
  return () => {
    stops.forEach((stop) => stop());
    closeAccess();
    api = undefined;
    bring = () => false;
  };
}
