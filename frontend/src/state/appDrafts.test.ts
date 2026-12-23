import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { afterglow, openingShow } from '../core/studio';
import type { Access } from '../platform/backend';
import { closeAccess, decideAccess, openAccess, share, startAccessWatch, useAccess } from './access';
import { applyDraft, declineDraft, useDrafts } from './appDrafts';
import { createReview } from './review';
import { beginGesture, compiled, edit, loadDocument, redo, undo, useEditor } from './store';

type Cb<K extends 'onAsking' | 'onCall' | 'onGone'> = Parameters<Access[K]>[0];
let asking: Cb<'onAsking'>, call: Cb<'onCall'>, gone: Cb<'onGone'>;
let last: { result: string; failure: string };
const api = {
  start: async () => {},
  stop: vi.fn(async () => {}),
  allow: async () => {},
  reply: async (_: number, result: string, failure: string) => void (last = { result, failure }),
  command: async () => [],
  onAsking: (cb: Cb<'onAsking'>) => ((asking = cb), () => {}),
  onCall: (cb: Cb<'onCall'>) => ((call = cb), () => {}),
  onGone: (cb: Cb<'onGone'>) => ((gone = cb), () => {}),
} satisfies Access;
const show = vi.fn((_: string) => true);
let stop: () => void;
let connection = 0;

const use = (tool: string, args: object = {}) => {
  call({ connection, call: 1, tool, args: JSON.stringify(args) });
  return last.failure ? { error: JSON.parse(last.failure) } : JSON.parse(last.result);
};
async function connect(allowed = true) {
  await openAccess();
  asking({ connection: ++connection, name: 'Test app', version: '1' });
  await decideAccess(true);
  if (allowed) share({ drafts: true });
}
const actions = (color = '#0077FF') => [
  {
    op: 'track',
    name: 'Trio 1 finale',
    group: 'group' + (editor().show.groups.findIndex((g) => g.id === 'trio1') + 1),
  },
  {
    op: 'lighting',
    track: 'Trio 1 finale',
    start: 48,
    steps: [
      { length: 12, effect: 'chase', color },
      { length: 4, effect: 'solid', color: '#FFD700' },
    ],
    saveAs: 'Blue and gold',
  },
];
const editor = useEditor.getState;
const pin = () => {
  const { document, revision } = use('studio_overview');
  return { document, revision };
};
const propose = (request = 'one', more: object = {}) =>
  use('studio_propose', { ...pin(), request, actions: actions(), ...more });
const status = (draft: string) => use('studio_draft_status', { draft }).status;
const waiting = () => useDrafts.getState().waiting;
const accept = () =>
  applyDraft(
    waiting()!,
    createReview({ kind: 'app' }, () => false),
  );

describe('suggestions from an AI app', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    show.mockReturnValue(true);
    loadDocument(openingShow(), null, 'sample');
    stop = startAccessWatch(api, show);
  });
  afterEach(() => {
    stop();
    vi.useRealTimers();
  });

  it('needs its own permission, which ends with the connection', async () => {
    await connect(false);
    expect(propose().error).toMatchObject({
      code: 'not_allowed',
      next: expect.stringContaining('Suggest changes'),
    });
    share({ drafts: true });
    const { draft } = propose();
    expect(use('studio_preview', { draft }).error.code).toBe('not_allowed');
    share({ playback: true });
    expect(use('studio_preview', { draft }).playing).toBe(true);
    share({ drafts: false });
    expect(useAccess.getState().sharing.playback).toBe(false);
    expect(propose('two').error.code).toBe('not_allowed');
    // Somebody can still decide about the one that was already waiting.
    expect(status(draft)).toBe('pending');
    gone({ connection });
    expect(useAccess.getState().sharing).toMatchObject({ drafts: false, playback: false });
  });

  it('changes nothing until a person applies it, then is one undo', async () => {
    await connect();
    const before = editor();
    const answer = propose();
    expect(answer).toMatchObject({
      status: 'pending',
      showing: true,
      summary: { limits: { bytes: { after: 3036 } } },
    });
    expect(show).toHaveBeenLastCalledWith('draft');
    expect(editor()).toBe(before);
    accept();
    expect(compiled(editor().show)).toMatchObject({ eventCount: 23, byteSize: 3036 });
    expect(editor().past.map((p) => p.label)).toEqual(['AI app edits']);
    expect(use('studio_draft_status', { draft: answer.draft })).toMatchObject({
      status: 'applied',
      appliedAsRevision: editor().revision,
      meaning: expect.stringContaining('does not save'),
    });
    undo();
    expect(editor().show).toEqual(before.show);
    redo();
    expect(compiled(editor().show).eventCount).toBe(23);
  });

  it('answers a retry with the same draft, before and after somebody decides', async () => {
    await connect();
    const args = { ...pin(), request: 'one', actions: actions() };
    const first = use('studio_propose', args);
    const again = use('studio_propose', args);
    expect([again.draft, again.status, again.summary]).toEqual([first.draft, 'pending', first.summary]);
    expect(use('studio_propose', { ...args, actions: actions('#FF0000') }).error.code).toBe('request_reused');
    accept();
    // Late. The revision it names is old, but it must not be told to start over and draft it twice.
    expect(use('studio_propose', args)).toMatchObject({ draft: first.draft, status: 'applied' });
    expect(waiting()).toBeNull();
    expect(editor().past).toHaveLength(1);
    undo();
    expect(use('studio_propose', args)).toMatchObject({ draft: first.draft, status: 'applied' });
    expect(editor().past).toHaveLength(0);
  });

  it('answers a retry with what is shared now', async () => {
    await connect();
    share({ names: true });
    const args = { ...pin(), request: 'one', actions: actions() };
    expect(use('studio_propose', args).summary.changes.join()).toContain('Trio 1');
    share({ names: false });
    expect(use('studio_propose', args).summary).not.toHaveProperty('changes');
  });

  it('ends the wait on any edit, undo or redo, and refuses old revisions', async () => {
    await connect();
    const old = pin();
    const { draft } = propose();
    edit('Move finale', (d) => void (d.marks[3]!.beat = 50));
    expect(waiting()).toBeNull();
    expect(status(draft)).toBe('expired');
    expect(use('studio_propose', { ...old, request: 'two', actions: actions() }).error.code).toBe(
      'stale_revision',
    );
    const second = propose('three').draft;
    undo();
    expect(status(second)).toBe('expired');
    const third = propose('four').draft;
    redo();
    expect(status(third)).toBe('expired');
    expect(editor().past).toHaveLength(1);
  });

  it('lets one draft wait, and never applies one that was replaced', async () => {
    await connect();
    const first = propose();
    const old = waiting()!;
    const review = createReview({ kind: 'app' }, () => false);
    expect(propose('two').error.code).toBe('draft_waiting');
    expect(propose('two', { replaces: 'made up' }).error.code).toBe('unknown_draft');
    // A plan that fails leaves the waiting one alone.
    expect(propose('two', { replaces: first.draft, actions: [{ op: 'extend', length: 1 }] }).error.code).toBe(
      'bad_change',
    );
    expect(waiting()).toBe(old);
    const second = propose('two', { replaces: first.draft, actions: actions('#FF0000') });
    expect(use('studio_draft_status', { draft: first.draft })).toMatchObject({
      status: 'superseded',
      replacedBy: second.draft,
    });
    expect(() => applyDraft(old, review)).toThrow(/no longer waiting/);
    expect(editor().past).toHaveLength(0);
    expect(propose('three', { replaces: first.draft }).error.code).toBe('draft_closed');
    declineDraft(waiting()!);
    expect(status(second.draft)).toBe('declined');
    expect(propose('four').status).toBe('pending');
  });

  it('waits its turn while somebody drags, and stays pending when Apply is blocked', async () => {
    await connect();
    const drag = beginGesture();
    expect(propose().error.code).toBe('show_busy');
    drag.cancel();
    const { draft } = propose();
    expect(() =>
      applyDraft(
        waiting()!,
        createReview({ kind: 'app' }, () => true),
      ),
    ).toThrow(/other edit/);
    expect(status(draft)).toBe('pending');
    accept();
    expect(status(draft)).toBe('applied');
  });

  it('keeps a draft when the app leaves, but not when access or the show ends', async () => {
    await connect();
    const { draft } = propose();
    gone({ connection });
    // A command-line app closes as soon as it has answered.
    expect(waiting()?.id).toBe(draft);
    asking({ connection: ++connection, name: 'Other app', version: '' });
    await decideAccess(true);
    share({ drafts: true });
    expect(use('studio_draft_status', { draft }).error.code).toBe('unknown_draft');
    expect(propose('one').error.code).toBe('draft_waiting');
    accept();
    expect(editor().past).toHaveLength(1);

    propose('two', { actions: [{ op: 'marker', beat: 4, name: 'Turn' }] });
    expect(waiting()).not.toBeNull();
    closeAccess();
    expect(waiting()).toBeNull();
    await connect();
    propose('three', { actions: [{ op: 'marker', beat: 4, name: 'Turn' }] });
    expect(waiting()).not.toBeNull();
    loadDocument(afterglow(), null, 'sample');
    expect(waiting()).toBeNull();
    expect(editor().past).toHaveLength(0);
  });

  it('refuses empty changes, floods and unknown arguments', async () => {
    vi.useFakeTimers();
    await connect();
    const mark = editor().show.marks[0]!;
    expect(propose('same', { actions: [{ op: 'marker', beat: mark.beat, name: mark.label }] }).error.code).toBe(
      'no_change',
    );
    expect(propose('x', { apply: true }).error.code).toBe('bad_request');
    expect(use('studio_propose', { request: 'x', actions: actions() }).error.code).toBe('bad_request');
    for (let i = 0; i < 9; i++) {
      propose('n' + i);
      declineDraft(waiting()!);
    }
    expect(propose('more').error.code).toBe('too_many_drafts');
    vi.advanceTimersByTime(61_000);
    expect(propose('more').status).toBe('pending');
  });

  it('plays only a waiting draft, in a range that exists, when the person is free', async () => {
    await connect();
    share({ playback: true });
    const { draft } = propose();
    const before = editor();
    expect(use('studio_preview', { draft })).toMatchObject({ startMs: 22000, endMs: 32000 });
    expect(use('studio_preview', { draft, from: 56, to: 60, camera: 'Strips' })).toMatchObject({ startMs: 28000 });
    expect(useDrafts.getState().playing).toMatchObject({
      turn: 2,
      startMs: 28000,
      endMs: 30000,
      camera: 'Strips',
    });
    for (const wrong of [{ from: 60, to: 50 }, { to: 900 }, { from: '1' }, { camera: 'Drone' }, { speed: 2 }])
      expect(use('studio_preview', { draft, ...wrong }).error.code).toBe('bad_request');
    expect(editor()).toBe(before);
    show.mockReturnValue(false);
    expect(use('studio_preview', { draft }).error.code).toBe('window_busy');
    declineDraft(waiting()!);
    expect(useDrafts.getState().playing).toBeNull();
    expect(use('studio_preview', { draft }).error.code).toBe('draft_closed');
  });
});
