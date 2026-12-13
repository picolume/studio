import { getBackend } from './backend';
import { serializeShow, parseShow } from '../core/schema';
import { useAudio } from '../state/audio';
import { useEditor, compiled } from '../state/store';
import { rehearsal, projectArchive, rehearsalArchive, type Rehearsal } from '../core/rehearsal';
import { lightCheck } from '../core/studio';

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
};
export const packageProbe = (window as unknown as { go?: { main?: { PackageProbe?: Probe } } }).go?.main
  ?.PackageProbe;

// Runs in WebView2 against the extracted executable, using the regular Wails bindings.
export async function checkPackage(probe: Probe) {
  const backend = getBackend();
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
    if (!(await (await fetch('./manual.html')).text()).includes('From first beat to field'))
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
    if (!document.querySelector('button[aria-label="AI assistant"]'))
      throw Error('Desktop assistant failed to load');
    await backend.assistant.AICancel();
    await probe.Finish('');
  } catch (e) {
    await probe.Finish(String(e));
  }
}
