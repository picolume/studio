import { getBackend } from './backend';
import { serializeShow, parseShow } from '../core/schema';
import { useAudio } from '../state/audio';
import { compiled, edit, loadDocument, undo, useEditor } from '../state/store';
import { openAccess, share } from '../state/access';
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
  if ((await read('studio_overview')).error?.code !== 'access_off') throw Error('AI access was not off');
  await openAccess();
  const first = read('studio_overview');
  const button = (name: string) =>
    [...document.querySelectorAll('button')].find((b) => b.textContent?.trim() === name);
  for (let i = 0; i < 50 && !button('Allow'); i++) await new Promise((resolve) => setTimeout(resolve, 100));
  if (!button('Allow')) throw Error('Studio did not ask before sharing');
  button('Allow')!.click();
  const before = await first;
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

  loadDocument(lightCheck(), null, 'sample');
  const gone = [(await read('studio_overview')).error?.code, (await read('studio_overview')).error?.code];
  if (gone.includes(undefined) || gone[1] !== 'access_off') throw Error('Opening another show kept AI access');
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
