import { getBackend } from './backend';
import { serializeShow, parseShow } from '../core/schema';
import { useAudio } from '../state/audio';
import { useEditor, compiled } from '../state/store';
import { rehearsal, type Rehearsal } from '../core/rehearsal';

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
    await probe.Finish('');
  } catch (e) {
    await probe.Finish(String(e));
  }
}
