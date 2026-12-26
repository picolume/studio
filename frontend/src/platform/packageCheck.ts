import { getBackend } from './backend';
import { serializeShow, parseShow } from '../core/schema';
import { useAudio } from '../state/audio';
import { compiled, edit, loadDocument, undo, useEditor } from '../state/store';
import { enableServer, share, useAccess } from '../state/access';
import { rehearsal, projectArchive, rehearsalArchive, type Rehearsal } from '../core/rehearsal';
import { lightCheck } from '../core/studio';
import { startCustom } from '../core/customEffect';
import { readEffects, writeEffects } from '../core/myEffects';
import { dialog } from '../ui/session';

// Load the self-contained player without a web server or access to receivers.
async function checkPlayer() {
  const frame = document.createElement('iframe');
  frame.width = '375';
  frame.height = '664';
  frame.srcdoc = await (await fetch('./player.html')).text();
  document.body.append(frame);
  try {
    for (let i = 0; i < 50; i++) {
      const doc = frame.contentDocument;
      if (doc?.getElementById('detail')?.textContent?.includes('Music ready')) {
        const marks = doc.querySelectorAll<HTMLButtonElement>('#marks button');
        if (marks.length !== 4 || doc.documentElement.scrollWidth > frame.clientWidth)
          throw Error('Player layout or markers failed');
        marks[2]!.click();
        if (
          doc.getElementById('now')?.textContent !== '0:16' ||
          doc.getElementById('count')?.textContent !== 'Bar 9 · 1'
        )
          throw Error('Player cue timing failed');
        const sample = lightCheck();
        const pack = await rehearsal(sample, compiled(sample));
        const zip = await rehearsalArchive(pack, projectArchive(pack.manifest, {}));
        const selection = new DataTransfer();
        selection.items.add(new File([new Uint8Array(zip)], pack.name));
        const input = doc.getElementById('file') as HTMLInputElement;
        input.files = selection.files;
        input.dispatchEvent(new Event('change'));
        for (let attempt = 0; attempt < 20; attempt++) {
          if (
            doc.getElementById('show')?.textContent === sample.name &&
            doc.getElementById('detail')?.textContent?.includes('Lighting verified')
          )
            return;
          await new Promise((resolve) => setTimeout(resolve, 100));
        }
        throw Error('Offline player could not verify rehearsal ZIP');
      }
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    throw Error('Player could not load music');
  } finally {
    frame.remove();
  }
}

type Probe = {
  ProjectPath(): Promise<string>;
  Finish(error: string): Promise<void>;
  CheckRehearsal(bundle: Rehearsal): Promise<void>;
  /** Sends one line to the helper as an AI app would, and waits for its reply. */
  AskHelper(line: string): Promise<string>;
};
export const packageProbe = (window as unknown as { go?: { main?: { PackageProbe?: Probe } } }).go?.main
  ?.PackageProbe;

// Keeps an effect in the app's own settings file, and refuses to write over a newer copy.
async function checkEffects({ effects }: ReturnType<typeof getBackend>) {
  if ((await effects.read()) !== '') throw Error('My effects was not empty at first');
  const item = { id: 'check', kind: 'effect', name: 'Check', note: '' } as const;
  const look = { effect: 'custom', params: {}, custom: startCustom() };
  const text = writeEffects([{ ...item, versions: [{ leds: 164, look }] }]);
  if (!(await effects.write('', text)) || (await effects.read()) !== text) throw Error('My effects was not saved');
  if (await effects.write('', '{}')) throw Error('My effects wrote over a newer copy');
  if (readEffects(await effects.read())[0]?.name !== 'Check') throw Error('My effects did not come back');
}

// Everything an app once had to click through Studio for, sent the way an AI app sends it.
async function checkAbilities(
  read: (name: string, args?: object) => Promise<any>,
  see: (args: object) => Promise<any>,
  wait: (what: string, ready: () => unknown) => Promise<void>,
  button: (name: string) => HTMLButtonElement | undefined,
) {
  const must = (ok: unknown, what: string) => {
    if (!ok) throw Error('An AI app could not ' + what);
  };
  const pin = async () => {
    const { document, revision } = await read('studio_overview');
    return { document, revision };
  };
  const inspect = async (topic: string) => (await read('studio_inspect', { ...(await pin()), topic })).items;
  let n = 0;
  const propose = async (actions: object[], label: string) => {
    const r = await read('studio_propose', { ...(await pin()), request: 'ability-' + ++n, actions });
    if (r.error) throw Error('AI draft refused: ' + r.error.message);
    await wait('Studio did not show ' + label, () => button(label));
    button(label)!.click();
    await wait('AI draft did not apply', () => !document.querySelector('.appDraft'));
    const status = await read('studio_draft_status', { draft: r.draft });
    must(status.status === 'applied', 'see that its draft was applied');
    return { ...r, now: status };
  };
  const show = () => useEditor.getState().show;
  const before = show();
  const at = before.clips.findIndex((c) => c.length > 2 && c.start + c.length <= 48);
  const old = before.clips[at]!;
  const mark = before.marks.findIndex((m) => m.id === before.cues.B);
  const design = {
    color: {
      stops: [
        { at: 0, color: '#FFFFFF' },
        { at: 100, color: '#0044FF' },
      ],
      along: 'head',
    },
    motion: { clock: { value: 2, unit: 'counts' }, head: 3, trail: 20, tail: 0, rest: 0 },
    brightness: { high: 200 },
  };
  await propose(
    [
      { op: 'newEffect', name: 'Comet', keep: true, design },
      { op: 'clip', clip: 'clip' + (at + 1), start: old.start + 1, length: old.length - 1 },
      { op: 'editMarker', marker: 'mark' + (mark + 1), name: 'Turn', beat: before.marks[mark]!.beat + 1 },
      { op: 'shorten', length: 56 },
    ],
    'Apply changes',
  );
  const { start, length, ...rest } = show().clips[at]!;
  const { start: _, length: __, ...same } = old;
  must(start === old.start + 1 && length === old.length - 1, 'move and resize a clip');
  must(JSON.stringify(rest) === JSON.stringify(same), 'keep what a moved clip plays');
  must(show().lengthBeats === 56, 'shorten the show');
  const turn = show().marks.find((m) => m.id === show().cues.B)!;
  must(turn.label === 'Turn' && turn.beat === before.marks[mark]!.beat + 1, 'edit a marker and keep its cue');

  share({ names: true });
  let comet: { ref: string } | undefined;
  for (let i = 0; i < 50 && !comet; i++) {
    comet = (await inspect('myEffects')).find(
      (e: { name: string; savedIn: string }) => e.name === 'Comet' && e.savedIn.startsWith('My effects'),
    );
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  must(comet, 'find an effect in My effects');
  must(
    readEffects(await getBackend().effects.read()).some((e) => e.name === 'Comet'),
    'keep an effect on the computer',
  );
  await propose(
    [{ op: 'placeEffect', effect: comet!.ref, track: 'track1', start: 4, length: 6 }],
    'Apply changes',
  );
  const [placed] = await inspect('customEffects');
  must(
    placed?.startBeat === 4 &&
      placed.lengthBeats === 6 &&
      placed.designs[0].design.motion.trail === 20 &&
      placed.designs[0].savedEffect === comet!.ref,
    'place a saved effect and read it back',
  );
  must((await read('studio_check_show', await pin())).canExport, 'place an effect that exports');

  // A prop of its own, seen before anybody applies it, then lit with a layer.
  const hoop = await read('studio_propose', {
    ...(await pin()),
    request: 'hoop',
    actions: [
      {
        op: 'prop',
        name: 'Hoop',
        leds: 120,
        stripType: 'WS2812B',
        colorOrder: 'GRB',
        shape: [{ arc: { x: 0, y: 0, width: 36 } }],
      },
      { op: 'layer', clip: placed.ref, light: { effect: 'sparkle', color: '#FFFFFF' } },
      { op: 'blend', clip: placed.ref, kind: 'cross', length: 1 },
    ],
  });
  if (hoop.error) throw Error('AI draft refused: ' + hoop.error.message);
  const seen = await see({ ...(await pin()), draft: hoop.draft, prop: 'Hoop' });
  must(
    seen.content[0].type === 'image' &&
      atob(seen.content[0].data).startsWith('\xff\xd8') &&
      !JSON.stringify(seen.structuredContent).includes('image'),
    'see the prop it drew',
  );
  await wait('Studio did not show the prop', () => button('Apply changes'));
  button('Apply changes')!.click();
  await wait('AI draft did not apply', () => !document.querySelector('.appDraft'));
  must(
    (await inspect('props')).some((p: { name: string; leds: number }) => p.name === 'Hoop' && p.leds === 120),
    'add a prop',
  );
  const layered = (await inspect('clips')).find((c: { ref: string }) => c.ref === placed.ref);
  must(layered.layers.length === 1 && layered.blend.kind === 'cross', 'read back a layer and a blend');
  const field = await see({ ...(await pin()), beats: [4, 8] });
  must(field.content[0].data.length > 5000, 'see the show');

  const first = await pin();
  const opened = await propose(
    [
      { op: 'newShow', name: 'Made by an app', performers: 24, sections: 3, bpm: 100, seconds: 60 },
      { op: 'placeEffect', effect: comet!.ref, track: 'track2', start: 0 },
    ],
    'Open without saving',
  );
  const made = await read('studio_overview');
  must(
    made.document === opened.now.document && made.document !== first.document && made.unsavedChanges,
    'go on with the show it started',
  );
  must(
    made.lengthBeats === 100 &&
      made.counts.performers === 24 &&
      made.counts.tracks === 3 &&
      made.counts.clips === 1,
    'start a show',
  );
  must(
    show().performers.every((p, i) => p.propId === i + 1),
    'number the props of a new show',
  );
}

// Runs the helper from the same executable and reads the open show through it.
async function checkAccess(probe: Probe) {
  let id = 0;
  const ask = async (method: string, params: object) =>
    JSON.parse(await probe.AskHelper(JSON.stringify({ jsonrpc: '2.0', id: ++id, method, params }))).result;
  const read = async (name: string, args = {}) =>
    (await ask('tools/call', { name, arguments: args })).structuredContent;
  await ask('initialize', {
    protocolVersion: '2025-11-25',
    capabilities: {},
    clientInfo: { name: 'Package check' },
  });
  if (useAccess.getState().phase !== 'waiting') throw Error('MCP did not start automatically');
  const defaults = useAccess.getState().sharing;
  if (defaults.names || defaults.positions || !defaults.drafts || !defaults.playback)
    throw Error('Unexpected MCP sharing defaults');
  // Each one is turned on again below, once an app was refused without it.
  share({ names: false, positions: false, drafts: false, playback: false });
  const first = read('studio_overview');
  const button = (name: string) =>
    [...document.querySelectorAll('button')].find((b) => b.textContent?.trim() === name);
  const before = await first;
  if (document.querySelector('dialog[open]')) throw Error('MCP interrupted the editor');
  if (before.cues?.[3]?.timeMs !== 24000 || JSON.stringify(before).includes(useEditor.getState().show.name))
    throw Error('AI overview is wrong');
  edit('Move finale', (d) => {
    d.marks.find((m) => m.id === d.cues.D)!.beat = 50;
  });
  const args = { document: before.document, revision: before.revision };
  if ((await read('studio_check_show', args)).error?.code !== 'stale_revision')
    throw Error('AI access used an old revision');
  const after = await read('studio_overview');
  if (after.cues[3].timeMs !== 25000 || !after.unsavedChanges) throw Error('AI access missed an unsaved edit');
  const next = { ...args, revision: after.revision };
  if (!(await read('studio_check_show', next)).canExport) throw Error('AI show check is wrong');
  if ((await read('studio_inspect', { ...next, topic: 'clips' })).total !== useEditor.getState().show.clips.length)
    throw Error('AI details are incomplete');

  // A suggestion: refused at first, then reviewed, applied by the button and taken back by one Undo.
  const wait = async (what: string, ready: () => unknown) => {
    for (let i = 0; i < 50 && !ready(); i++) await new Promise((resolve) => setTimeout(resolve, 100));
    if (!ready()) throw Error(what);
  };
  const tracks = (await read('studio_inspect', { ...next, topic: 'tracks' })).items;
  const suggestion = {
    ...next,
    request: 'check-1',
    actions: [
      { op: 'track', name: 'Suggested', group: tracks[0].group },
      { op: 'lighting', track: 'Suggested', start: 48, steps: [{ length: 4, effect: 'solid', color: '#FFD700' }] },
    ],
  };
  if ((await read('studio_propose', suggestion)).error?.code !== 'not_allowed')
    throw Error('An AI app could suggest changes without permission');
  const effect = {
    ...next,
    request: 'comet',
    name: 'Blue comet',
    design: { color: { stops: [{ at: 0, color: '#0055FF' }] }, motion: { trail: 12 } },
    layers: [{ name: 'Gold', mode: 'add', design: { color: { stops: [{ at: 0, color: '#FFAA00' }] } } }],
  };
  const design = (args: object) => read('studio_design_effect', args);
  if ((await design(effect)).error?.code !== 'not_allowed')
    throw Error('An AI app could open the designer without permission');
  share({ drafts: true });
  const v1 = await design(effect);
  if (v1.status !== 'in_designer') throw Error('Effect was refused: ' + JSON.stringify(v1));
  const lab = 'dialog.effectLab[open]';
  await wait('Studio did not open the effect designer', () => document.querySelector(lab + ' .labLayer'));
  if (!document.querySelector(lab + ' [aria-label="Loop preview"]') || document.querySelector(lab + ' textarea'))
    throw Error('External effect started playing without permission or opened API chat');
  const revision = {
    ...next,
    request: 'longer',
    parent: v1.version,
    name: effect.name,
    design: { ...effect.design, motion: { trail: 20 } },
  };
  button('Fine-tune')!.click();
  await wait('Fine-tuning did not open', () => button('Keep version'));
  if ((await design(revision)).error?.code !== 'window_busy') throw Error('Revision interrupted fine-tuning');
  document.querySelector<HTMLButtonElement>(lab + ' .labTools button')!.click();
  await wait('Fine-tuning did not close', () => button('Fine-tune'));
  const v2 = await design(revision);
  await wait('No revision to compare', () => button('Compare with V1'));
  if (
    v2.number !== 2 ||
    (await design(revision)).version !== v2.version ||
    document.querySelectorAll(lab + ' .labVersion').length !== 2 ||
    !document.querySelector(lab + ' .labLayer') ||
    !document.querySelector(lab + ' .labStage')?.textContent?.includes('20 trailing LEDs')
  )
    throw Error('Effect revision was not appended once with the original layer');
  button('Compare with V1')!.click();
  await wait('Comparison did not open', () => button('End comparison'));
  button('Restore V1')!.click();
  await wait('Could not restore the original', () =>
    document.querySelector(lab + ' .labStage')?.textContent?.includes('12 trailing LEDs'),
  );
  const alternative = { ...revision, request: 'solo', layers: [] };
  if ((await design(alternative)).number !== 3) throw Error('Could not branch from the first version');
  await wait(
    'The branch did not remove its layer',
    () => button('Compare with V1') && !document.querySelector(lab + ' .labLayer'),
  );
  button('Preview in show')!.click();
  await wait('Missing effect placement review', () => button('Apply changes'));
  if ((await design({ ...revision, request: 'more' })).error?.code !== 'window_busy')
    throw Error('Revision interrupted placement review');
  document.querySelector<HTMLButtonElement>(lab + ' [aria-label="Back to designer"]')!.click();
  await wait('Could not leave placement review', () => button('Fine-tune'));
  document.querySelector<HTMLButtonElement>(lab + ' [aria-label="Close designer"]')!.click();
  await wait('Missing effect discard choice', () => button('Discard'));
  button('Discard')!.click();
  await wait('Designer stayed open', () => !document.querySelector(lab));
  if ((await design(effect)).status !== 'closed' || useEditor.getState().revision !== next.revision)
    throw Error('Effect changed the show or reopened on retry');
  share({ drafts: true, playback: true });
  const original = useEditor.getState().show;
  const draft = await read('studio_propose', suggestion);
  if (draft.status !== 'pending' || !draft.showing || useEditor.getState().show !== original)
    throw Error('AI draft was not held for review');
  await wait('Studio did not show the AI draft', () => button('Apply changes'));
  if (!(await read('studio_preview', { draft: draft.draft, from: 46, to: 52 })).playing)
    throw Error('AI draft did not play');
  await wait('The AI preview did not start', () => document.querySelector('button[aria-label="Pause preview"]'));
  if ((await ask('tools/call', { name: 'studio_apply', arguments: { draft: draft.draft } })) !== undefined)
    throw Error('An AI app could apply its own draft');
  button('Apply changes')!.click();
  if (
    (await read('studio_draft_status', { draft: draft.draft })).status !== 'applied' ||
    (await read('studio_propose', suggestion)).draft !== draft.draft ||
    useEditor.getState().show.tracks.length !== original.tracks.length + 1
  )
    throw Error('AI draft was not applied once');
  undo();
  if (JSON.stringify(useEditor.getState().show) !== JSON.stringify(original))
    throw Error('Undo did not take back the AI draft');
  await checkAbilities(read, (args) => ask('tools/call', { name: 'studio_look', arguments: args }), wait, button);

  loadDocument(lightCheck(), null, 'sample');
  const changed = await read('studio_overview');
  if (!changed.document || changed.document === before.document)
    throw Error('MCP did not follow the newly opened show');
  enableServer(false);
  await wait('MCP stayed connected', () => !useAccess.getState().clients.length);
  const stopped = await read('studio_overview');
  if (!['access_off', 'access_ended'].includes(stopped.error?.code)) throw Error('MCP stayed on');
  enableServer(true);
  await new Promise((resolve) => setTimeout(resolve, 150));
  if (!(await read('studio_overview')).document) throw Error('MCP failed to reconnect');
}

// A fresh profile has used neither way, so the AI button offers both.
async function checkAIHelp() {
  const click = async (name: string, then: string) => {
    const button = [...document.querySelectorAll('button')].find(
      (b) => b.textContent?.trim() === name || b.getAttribute('aria-label') === name,
    );
    if (!button) throw Error('AI help has no ' + name);
    button.click();
    const window = () => document.querySelector('dialog[open][aria-label="' + then + '"]');
    for (let i = 0; i < 50 && !window(); i++) await new Promise((resolve) => setTimeout(resolve, 100));
    if (!window()) throw Error('AI help did not open ' + then);
  };
  await click('AI help', 'How do you want to use AI?');
  await click('Set up chat', 'AI assistant');
  await click('Use your own AI app', 'Use your own AI app');
  for (let i = 0; i < 50 && !document.querySelector('.accessSetup pre'); i++)
    await new Promise((resolve) => setTimeout(resolve, 100));
  if (!document.querySelector('.accessSetup pre')?.textContent?.includes('--ai-helper'))
    throw Error('AI app setup is missing');
  dialog(null);
}

// Runs in WebView2 against the extracted executable, using the regular Wails bindings.
export async function checkPackage(probe: Probe) {
  const backend = getBackend();
  await checkEffects(backend);
  try {
    const updates = await backend.host?.installedUpdates();
    if (updates !== null && typeof updates !== 'boolean') throw Error('Update preference is unavailable');
    const show = useEditor.getState().show;
    if (
      backend.kind !== 'desktop' ||
      !backend.assistant ||
      show.performers.length !== 18 ||
      !show.audio ||
      !document.querySelector('canvas[aria-label="Field simulation"]')
    )
      throw Error('Editor did not mount');
    const bundle = await rehearsal(show, compiled(show));
    if ((await backend.showHash(bundle.wire)) !== bundle.hash)
      throw Error('Native and browser binary writers disagree');
    await probe.CheckRehearsal(bundle);
    const pack = await backend.openProject({ startup: true });
    if (
      !pack?.packed ||
      pack.path ||
      pack.json !== bundle.manifest ||
      !pack.audioNames.includes(show.audio.file) ||
      (await backend.openProject({ startup: true }))
    )
      throw Error('Could not reopen a rehearsal copy');
    const guide = await (await fetch('./manual.html')).text();
    if (!guide.includes('From first beat to field') || !guide.includes('data:image/webp'))
      throw Error('Guide missing');
    const path = await probe.ProjectPath();
    const json = serializeShow(show);
    const edited = serializeShow({ ...show, name: 'Second save' });
    await backend.saveProject(path, json, false);
    await backend.saveProject(path, edited, false);
    const recent = await backend.listRecent();
    if (recent.length !== 1 || recent[0]?.path !== path) throw Error('Recent projects missing');
    const reopened = await backend.openProject(recent[0].path);
    if (reopened?.json !== edited || !reopened.audioNames.includes(show.audio.file)) throw Error('Reopen failed');
    await backend.saveDraft('draft_1234567890', edited);
    const drafts = await backend.listDrafts();
    const previous = drafts.find((x) => x.id.startsWith('backup_'));
    if (!previous || (await backend.openDraft(previous.id)) !== json) throw Error('Previous save missing');
    if (parseShow(await backend.openDraft('draft_1234567890')).name !== 'Second save')
      throw Error('Draft restore failed');
    const restored = await fetch(backend.audioUrl(show.audio.file)!);
    if (!restored.ok || (await restored.arrayBuffer()).byteLength !== 1536044)
      throw Error('Restored soundtrack unavailable');
    for (let i = 0; i < 15 && useAudio.getState().status === 'loading'; i++)
      await new Promise((resolve) => setTimeout(resolve, 250));
    const audio = useAudio.getState();
    if (audio.status !== 'ready' || Math.round(audio.peaks?.durationMs ?? 0) !== 32000)
      throw Error(audio.error ?? 'Soundtrack failed to decode');
    await checkPlayer();
    await checkAIHelp();
    await backend.assistant.AICancel();
    await checkAccess(probe);
    await probe.Finish('');
  } catch (e) {
    await probe.Finish(String(e));
  }
}
