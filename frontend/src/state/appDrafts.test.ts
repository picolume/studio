// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { afterglow, openingShow } from '../core/studio';
import { getBackend } from '../platform/backend';
import { forget, loadMyEffects, useMyEffects } from './myEffects';
import type { Access } from '../platform/backend';
import type { Frame } from '../core/pictures';
import { closeAccess, drawWith, openAccess, share, startAccessWatch, useAccess } from './access';
import { applyDraft, declineDraft, openNewShow, useDrafts } from './appDrafts';
import { closeDesign, openDesign } from './appDesigns';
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
    share({ names: false, positions: false, drafts: false, playback: false });
    stop = startAccessWatch(api, show);
  });
  afterEach(() => {
    stop();
    closeDesign();
    vi.useRealTimers();
  });

  const design = (more: object = {}) =>
    use('studio_design_effect', {
      ...pin(),
      request: 'first',
      name: 'Glow',
      design: { color: { stops: [{ at: 0, color: '#0077ff' }] } },
      ...more,
    });

  it('checks permission, target and complete effect before opening an external designer', async () => {
    await connect(false);
    const original = editor().show;
    expect(design().error.code).toBe('not_allowed');
    share({ drafts: true });
    expect(design({ revision: -1 }).error.code).toBe('stale_revision');
    expect(design({ apply: true }).error.code).toBe('bad_request');
    expect(design({ design: {} }).error.code).toBe('bad_request');
    const layer = { design: { color: { stops: [{ at: 0, color: '#ff8800' }] } } };
    expect(design({ layers: [{ ...layer, lights: [{ from: 1, to: 999 }] }] }).error.code).toBe('bad_request');
    show.mockReturnValueOnce(false);
    expect(design().error.code).toBe('window_busy');
    expect(openDesign()).toBeUndefined();
    const v1 = design({ layers: [layer] });
    expect(v1).toMatchObject({ number: 1, status: 'in_designer', counts: 8 });
    expect(show).toHaveBeenLastCalledWith('effect');
    expect(design({ layers: [layer] })).toEqual(v1);
    expect(design({ name: 'Other' }).error.code).toBe('request_reused');
    expect(design({ request: 'new' }).error.code).toBe('design_open');
    expect(design({ request: 'new', parent: 'unknown' }).error.code).toBe('unknown_version');
    const change = { request: 'next', parent: v1.version };
    expect(design(change).error.code).toBe('window_busy');
    const receive = vi.fn(() => 2);
    openDesign()!.receive = receive;
    expect(design(change).number).toBe(2);
    expect(receive).toHaveBeenCalledWith(
      expect.objectContaining({ effect: expect.objectContaining({ layers: expect.any(Array) }) }),
      v1.version,
    );
    expect(editor().show).toBe(original);
    expect(waiting()).toBeNull();
    closeDesign();
    expect(design(change).status).toBe('closed');
    expect(design({ ...change, request: 'again' }).error.code).toBe('unknown_version');
  });

  it('keeps unsaved previews private after revocation or reconnect', async () => {
    await connect();
    const v1 = design();
    const revision = { request: 'two', parent: v1.version };
    const receive = vi.fn(() => 2);
    openDesign()!.receive = receive;
    share({ drafts: false });
    expect(design(revision).error.code).toBe('not_allowed');
    gone({ connection });
    await connect();
    expect(design(revision).error.code).toBe('unknown_version');
    expect(receive).not.toHaveBeenCalled();
    expect(openDesign()!.first.id).toBe(v1.version);
  });

  it('keeps simultaneous clients’ drafts and effect versions separate even with the same app name', async () => {
    await connect();
    const first = connection;
    const { draft } = propose();
    const { version } = design();
    asking({ connection: ++connection, name: 'Test app', version: '1' });
    expect(use('studio_draft_status', { draft }).error.code).toBe('unknown_draft');
    expect(use('studio_preview', { draft }).error.code).toBe('not_allowed');
    expect(use('studio_look', { ...pin(), draft }).error.code).toBe('unknown_draft');
    expect(propose().error.code).toBe('draft_waiting');
    expect(design({ parent: version }).error.code).toBe('unknown_version');
    gone({ connection });
    connection = first;
    expect(status(draft)).toBe('pending');
    expect(design().version).toBe(version);
  });

  it('needs its own permission', async () => {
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
    expect(use('studio_preview', { draft }).error.code).toBe('not_allowed');
    expect(propose('two').error.code).toBe('not_allowed');
    // Somebody can still decide about the one that was already waiting.
    expect(status(draft)).toBe('pending');
    gone({ connection });
    expect(useAccess.getState().sharing.drafts).toBe(false);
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

  it('applies every kind of change at once, and one undo takes all of it back', async () => {
    await connect();
    const before = editor().show;
    const answer = propose('all', {
      actions: [
        { op: 'rename', name: 'Renamed' },
        { op: 'section', name: 'Brass', performers: ['person1'] },
        { op: 'prop', name: 'Hoop', leds: 120 },
        { op: 'performer', name: 'New one', prop: 'Hoop', section: 'Brass' },
        {
          op: 'plan',
          name: 'Arch',
          unit: 'in',
          pieces: [
            {
              points: [
                [0, 0],
                [0, 40],
              ],
            },
          ],
        },
        { op: 'phrase', name: 'Verse', from: 0, to: 16 },
        { op: 'moment', name: 'Hit', beat: 8 },
        { op: 'palette', name: 'Fall', colors: [{ color: '#8B2500' }] },
        { op: 'deleteMarker', marker: 'mark1' },
      ],
    });
    expect(answer.summary).toMatchObject({
      showRenamed: true,
      items: { performers: { added: 1 }, props: { added: 1 }, plans: { added: 1 }, moments: { added: 1 } },
    });
    accept();
    expect(editor().show).toMatchObject({ name: 'Renamed', plans: [{ name: 'Arch' }] });
    expect(editor().show.performers).toHaveLength(before.performers.length + 1);
    // What somebody saw on real props is not for an app to touch, or the recording.
    expect(editor().show.observations).toBe(before.observations);
    expect(editor().show.audio).toBe(before.audio);
    undo();
    expect(editor().show).toEqual(before);
  });

  it('draws the show, and a draft while it waits', async () => {
    await connect();
    const drawn: Frame[][] = [];
    drawWith((frames) => {
      drawn.push(frames);
      return 'data:image/jpeg;base64,AAAA';
    });
    const { draft } = propose('look', {
      actions: [{ op: 'prop', name: 'Hoop', leds: 120, shape: [{ arc: { x: 0, y: 0, width: 36 } }] }],
    });
    const seen = use('studio_look', { ...pin(), draft, prop: 'Hoop' });
    expect(seen).toMatchObject({ captions: ['Hoop'], image: { mimeType: 'image/jpeg', data: 'AAAA' } });
    expect(drawn[0]).toMatchObject([{ kind: 'prop', lights: { length: 120 } }]);
    expect(use('studio_look', { ...pin(), prop: 'Hoop' }).error.code).toBe('unknown_ref');
    expect(use('studio_look', { ...pin(), beats: [0, 8] }).captions).toEqual(['Beat 0', 'Beat 8']);
    expect(use('studio_look', { ...pin(), beats: [0], extra: 1 }).error.code).toBe('bad_request');
    accept();
    expect(use('studio_look', { ...pin(), draft, prop: 'Hoop' }).error.code).toBe('draft_closed');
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

  it('keeps a new effect in My effects only once somebody applies it, and finds it again by its ref', async () => {
    await loadMyEffects();
    await connect();
    share({ names: true });
    const mine = () => useMyEffects.getState().items;
    const before = mine().length;
    const effect = {
      op: 'newEffect',
      name: 'Comet',
      keep: true,
      design: { color: { stops: [{ at: 0, color: '#00FF00' }] } },
    };
    propose('no', { actions: [effect] });
    declineDraft(waiting()!);
    await Promise.resolve();
    expect(mine()).toHaveLength(before);
    propose('yes', { actions: [effect] });
    accept();
    await vi.waitFor(() => expect(mine()).toHaveLength(before + 1));
    undo();
    expect(editor().show.library ?? []).toHaveLength(0);
    const found = use('studio_inspect', { ...pin(), topic: 'myEffects' }).items.find(
      (x: { name: string }) => x.name === 'Comet',
    );
    // The ref outlives revisions, and still means the same effect after another one goes.
    edit('Rename', (d) => void (d.name = 'Other'));
    propose('place', {
      actions: [{ op: 'placeEffect', effect: found.ref, track: 'track1', start: 0, length: 4 }],
    });
    accept();
    expect(editor().show.clips.at(-1)!.custom!.color.stops[0]!.color).toBe('#00FF00');
    expect(editor().show.library).toHaveLength(1);
    await forget(mine().at(-1)!.id);
    undo();
    expect(
      propose('gone', { actions: [{ op: 'placeEffect', effect: found.ref, track: 'track1', start: 0 }] }).error
        .code,
    ).toBe('unknown_ref');
  });

  it('opens a new show only for a person, and stays connected to go on with it', async () => {
    await connect();
    const before = editor();
    const old = pin();
    const start = [{ op: 'newShow', name: 'Fall', performers: 24, sections: 2, beats: 64 }];
    const { draft, summary } = propose('new', { actions: start });
    expect(summary).toMatchObject({ newShow: true, performers: 24 });
    expect(editor()).toBe(before);
    expect(() => accept()).toThrow();
    const review = (blocked = false) => createReview({ kind: 'app' }, () => blocked);
    await expect(openNewShow(waiting()!, review(true))).rejects.toThrow(/other edit/);
    expect(status(draft)).toBe('pending');
    const reset = vi.spyOn(getBackend(), 'resetAudio').mockResolvedValue();
    await openNewShow(waiting()!, review());
    expect(reset).toHaveBeenCalledOnce();
    expect(editor()).toMatchObject({ show: { name: 'Fall' }, filePath: null, dirty: true, past: [] });
    const now = use('studio_draft_status', { draft });
    expect(now).toMatchObject({
      status: 'applied',
      appliedAsRevision: 0,
      next: expect.stringContaining('studio_overview'),
    });
    expect(now.document).not.toBe(old.document);
    expect(use('studio_check_show', old).error.code).toBe('stale_revision');
    expect(use('studio_overview')).toMatchObject({ document: now.document, counts: { performers: 24 } });
    expect(useAccess.getState()).toMatchObject({ phase: 'connected', sharing: { drafts: true, names: false } });
    expect(propose('next', { actions: [{ op: 'marker', beat: 8, name: 'Go' }] }).status).toBe('pending');
    // A different show clears the old records but keeps the server connected.
    loadDocument(afterglow(), null, 'sample');
    expect(use('studio_draft_status', { draft }).error.code).toBe('unknown_draft');
    expect(useAccess.getState().phase).toBe('connected');
    reset.mockRestore();
  });

  it('keeps a second client connected when a person opens the first app’s new show', async () => {
    await connect();
    propose('new', { actions: [{ op: 'newShow', name: 'Fall', performers: 4, beats: 16 }] });
    gone({ connection });
    asking({ connection: ++connection, name: 'Other app', version: '' });
    const reset = vi.spyOn(getBackend(), 'resetAudio').mockResolvedValue();
    await openNewShow(
      waiting()!,
      createReview({ kind: 'app' }, () => false),
    );
    expect(editor().show.name).toBe('Fall');
    expect(useAccess.getState().phase).toBe('connected');
    reset.mockRestore();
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
