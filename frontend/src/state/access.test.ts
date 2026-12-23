import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { afterglow, openingShow } from '../core/studio';
import type { Access } from '../platform/backend';
import {
  closeAccess,
  decideAccess,
  openAccess,
  share,
  sharingChoices,
  startAccessWatch,
  useAccess,
} from './access';
import { beginGesture, edit, loadDocument, undo, useEditor } from './store';

type Cb<K extends 'onAsking' | 'onCall' | 'onGone'> = Parameters<Access[K]>[0];
let asking: Cb<'onAsking'>, call: Cb<'onCall'>, gone: Cb<'onGone'>;
const replies: { result: string; failure: string }[] = [];
const api = {
  start: vi.fn(async () => {}),
  stop: vi.fn(async () => {}),
  allow: vi.fn(async () => {}),
  reply: vi.fn(async (_: number, result: string, failure: string) => void replies.push({ result, failure })),
  command: async () => [],
  onAsking: (cb: Cb<'onAsking'>) => ((asking = cb), () => {}),
  onCall: (cb: Cb<'onCall'>) => ((call = cb), () => {}),
  onGone: (cb: Cb<'onGone'>) => ((gone = cb), () => {}),
} satisfies Access;
let stop: () => void;
const show = vi.fn(() => true);
const read = (tool = 'studio_overview', args: object = {}, connection = 1) => {
  const before = replies.length;
  call({ connection, call: 1, tool, args: JSON.stringify(args) });
  if (replies.length === before) return undefined;
  const { result, failure } = replies.at(-1)!;
  return failure ? { error: JSON.parse(failure) } : JSON.parse(result);
};
async function connect() {
  await openAccess();
  asking({ connection: 1, name: 'Test app', version: '1' });
  await decideAccess(true);
}

describe('permission for an AI app', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    replies.length = 0;
    loadDocument(openingShow(), null, 'sample');
    useAccess.setState({ sharing: { names: false, positions: false, drafts: false, playback: false } });
    stop = startAccessWatch(api, show);
  });
  afterEach(() => stop());

  it('starts off, asks, and answers only after somebody allows it', async () => {
    expect(useAccess.getState().phase).toBe('off');
    asking({ connection: 1, name: 'Early', version: '' });
    expect(useAccess.getState().phase).toBe('off');
    await openAccess();
    expect(read()).toBeUndefined();
    asking({ connection: 1, name: 'Test app', version: '1' });
    expect(show).toHaveBeenCalledOnce();
    expect(read()!.error.code).toBe('access_ended');
    await decideAccess(true);
    expect(api.allow).toHaveBeenCalledWith(1, true);
    expect(read()!.durationMs).toBe(32000);
    expect(read('studio_overview', {}, 2)).toBeUndefined();
    expect(useAccess.getState()).toMatchObject({ phase: 'connected', reads: 1 });
  });

  it('sees unsaved edits and undo, and changes nothing itself', async () => {
    await connect();
    const before = read()!;
    edit('Move finale', (d) => void (d.marks.find((m) => m.id === d.cues.D)!.beat = 50));
    const after = read()!;
    expect([before.cues[3].timeMs, after.cues[3].timeMs, after.unsavedChanges]).toEqual([24000, 25000, true]);
    const old = { document: before.document, revision: before.revision };
    expect(read('studio_check_show', old)!.error.code).toBe('stale_revision');
    undo();
    const editor = useEditor.getState();
    expect(read()!.cues[3].timeMs).toBe(24000);
    read('studio_check_show', { ...old, revision: editor.revision });
    read('studio_inspect', { ...old, revision: editor.revision, topic: 'clips' });
    expect(useEditor.getState()).toBe(editor);
    const drag = beginGesture();
    drag.preview((d) => void (d.marks[3]!.beat = 60));
    expect(read()).toMatchObject({ note: expect.stringContaining('dragging') });
    drag.cancel();
  });

  it('follows the sharing choices at once', async () => {
    await connect();
    expect(read()!.name).toBeUndefined();
    share({ names: true });
    expect(read()!.name).toBe(openingShow().name);
    share({ names: false });
    expect(read()!.name).toBeUndefined();
    expect(read()!.document).not.toContain(useEditor.getState().sessionId);
  });

  it('ends when another show opens, the app is refused or somebody turns it off', async () => {
    await connect();
    loadDocument(afterglow(), null, 'sample');
    expect(api.stop).toHaveBeenCalledOnce();
    expect(useAccess.getState()).toMatchObject({ phase: 'off', app: null });
    expect(read()).toBeUndefined();

    await openAccess();
    asking({ connection: 2, name: 'Test app', version: '' });
    await decideAccess(false);
    expect(api.allow).toHaveBeenLastCalledWith(2, false);
    gone({ connection: 2 });
    expect(useAccess.getState().phase).toBe('off');

    await connect();
    gone({ connection: 1 });
    // The app left. A new connection needs a new decision.
    expect(useAccess.getState()).toMatchObject({ phase: 'waiting', app: null });
    expect(read()).toBeUndefined();
    closeAccess();
    expect(useAccess.getState().phase).toBe('off');
  });

  it('shares everything until somebody turns it off, and then never turns it back on', async () => {
    const kept = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => kept.get(key) ?? null,
      setItem: (key: string, value: string) => void kept.set(key, value),
    });
    try {
      const all = { names: true, positions: true, drafts: true, playback: true };
      const chosen = { ...all, names: false };
      const sharing = () => useAccess.getState().sharing;
      expect(sharingChoices()).toEqual(all);
      share(all);
      await connect();
      expect(read()!.name).toBeTruthy();
      share({ names: false });

      gone({ connection: 1 });
      expect(sharing()).toEqual(chosen);
      closeAccess();
      expect(sharing()).toEqual(chosen);
      await connect();
      expect(read()!.name).toBeUndefined();
      loadDocument(afterglow(), null, 'sample');
      expect(sharing()).toEqual(chosen);
      // The next start of Studio.
      expect(sharingChoices()).toEqual(chosen);

      for (const broken of ['{', 'null', '[]', '3']) {
        kept.set('PicoLume.ai.share', broken);
        expect(sharingChoices()).toEqual(all);
      }
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('stays off when Studio cannot listen', async () => {
    api.start.mockRejectedValueOnce(Error('Another Studio window is open to AI apps.'));
    await openAccess();
    expect(useAccess.getState().phase).toBe('off');
    expect(useEditor.getState().toasts.at(-1)?.text).toMatch(/Another Studio/);
  });
});
