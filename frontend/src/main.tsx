import { getBackend, notifyDirty } from './platform/backend';
import { packageProbe, checkPackage } from './platform/packageCheck';
import { startRecovery, useRecovery } from './state/recovery';
import { createRoot } from 'react-dom/client';
import { Fragment, useEffect, useState } from 'react';
import {
  AudioLines,
  Shapes,
  Presentation,
  Save,
  Undo2,
  Redo2,
  Settings2,
  Users,
  Keyboard,
  Usb,
  Download,
  CheckCircle2,
  AlertCircle,
  Folder,
  History,
  Cable,
  Sparkles,
} from 'lucide-react';
import '@fontsource/jetbrains-mono/latin-400.css';
import './ui/utility.css';
import './ui/studio.css';
import './ui/host.css';
import { addPicked } from './ui/effectShelf';
import { loadMyEffects } from './state/myEffects';
import { compiled, toast, useEditor } from './state/store';
import * as cmd from './state/commands';
import { useVideo } from './state/video';
import { startDeviceWatch, useDevices, openPropsPanel } from './state/devices';
import { startAudioWatch } from './state/audio';
import { drawFrames } from './ui/picture';
import { drawWith, readSelection, startAccessWatch, useAccess } from './state/access';
import { useDrafts } from './state/appDrafts';
import { closeDesign } from './state/appDesigns';
import { AIButton } from './ui/AIHelp';
import { Stage } from './ui/Stage';
import { Inspector } from './ui/Inspector';
import { PropDesigner } from './ui/PropDesigner';
import { AssignmentReview } from './ui/AssignmentReview';
import { TimingReview } from './ui/TimingReview';
import { CompareLooks } from './ui/CompareLooks';
import { PartTiming } from './ui/PartTiming';
import { Timeline, Transport } from './ui/Timeline';
import { FormationPanel, Rehearsal } from './ui/Modes';
import { Dialogs } from './ui/Dialogs';
import { Btn, Menu, drag } from './ui/kit';
import {
  mode,
  modes,
  space,
  useSpace,
  get,
  select,
  dialog,
  seek,
  newMark,
  copy,
  cut,
  paste,
  selectAll,
  split,
  clamp,
} from './ui/session';
import { RosterEditor, openRoster } from './ui/RosterEditor';
import { DrillImport } from './ui/DrillImport';
import { PropsPanel } from './ui/PropsPanel';
import { openShow, projectMenu } from './ui/actions';
import { ContextMenu, closeContextMenu } from './ui/ContextMenu';
import { HistoryMenu } from './ui/History';
import { startPreferences, usePreferences } from './ui/kept';
import { CloseGuard } from './ui/CloseGuard';
import { CrashScreen, takeRestart } from './ui/CrashScreen';
import { watchProblems } from './state/problems';
import { newerVersion, startDesktopUpdates, useUpdates } from './state/updates';
import { tempoMapOf } from './core/tempo';
import { exportReadiness } from './core/compile';

function Header() {
  const access = useAccess((s) => s.phase);
  const draft = useDrafts((s) => s.waiting);
  const m = useSpace((s) => s.mode);
  const name = useEditor((s) => s.show.name),
    dirty = useEditor((s) => s.dirty);
  const undo = useEditor((s) => s.past.at(-1)),
    redo = useEditor((s) => s.future.at(-1));
  return (
    <header>
      <div className="inline">
        <strong className="logo">
          <img src="./studio.svg" alt="" />
          <span>
            PicoLume <span className="studio-name">Studio</span>
          </span>
        </strong>
        <i />
        <Menu
          title="Project menu"
          wide
          label={
            <>
              <Folder size={16} />
              <b>
                {name || 'Untitled'}
                {dirty ? ' •' : ''}
              </b>
            </>
          }
        >
          {projectMenu.map((column, i) => (
            <div key={i}>
              {column.map(({ group, actions }) => (
                <Fragment key={group}>
                  <div className="menuTitle">{group}</div>
                  {actions
                    .filter((a) => !a.off?.())
                    .map((a) => (
                      <button key={a.name} onClick={() => void a.run()}>
                        {a.icon}
                        {a.name}
                        {a.keys && <kbd>{a.keys}</kbd>}
                      </button>
                    ))}
                </Fragment>
              ))}
            </div>
          ))}
        </Menu>
      </div>
      <nav>
        {modes.map((k, i) => {
          const Icon = [AudioLines, Shapes, Presentation][i]!;
          return (
            <button key={k} className={k === m ? 'on' : ''} onClick={() => mode(k)}>
              <Icon />
              {k}
            </button>
          );
        })}
      </nav>
      <div className="inline actions">
        <AIButton />
        {draft && (
          <button
            className="accessChip asking"
            title={'Review the change ' + draft.app + ' suggests'}
            onClick={() => {
              cmd.setPlaying(false);
              dialog('appDraft');
            }}
          >
            <Sparkles />
            <span>AI draft</span>
          </button>
        )}
        {access !== 'off' && (
          <button
            className={'accessChip ' + access}
            title="Another app can read this show"
            onClick={() => dialog('access')}
          >
            <Cable />
            <span>
              {access === 'connected'
                ? 'AI app connected'
                : access === 'asking'
                  ? 'AI app asking'
                  : 'Open to AI apps'}
            </span>
          </button>
        )}
        <Btn title={'Undo ' + (undo?.label ?? '')} disabled={!undo} onClick={cmd.undo}>
          <Undo2 />
        </Btn>
        <Btn title={'Redo ' + (redo?.label ?? '')} disabled={!redo} onClick={cmd.redo}>
          <Redo2 />
        </Btn>
        <HistoryMenu />
        <i />
        <Btn title="Save show (Ctrl S)" onClick={() => cmd.saveProject()}>
          <Save />
          <span>Save</span>
        </Btn>
        <button className="primary" onClick={() => dialog('export')}>
          <Download />
          Export
        </button>
      </div>
    </header>
  );
}
function Footer() {
  const recovery = useRecovery();
  const newer = useUpdates(newerVersion);
  const show = useEditor((s) => s.committedShow);
  const scan = useDevices((s) => s.scan);
  const r = exportReadiness(compiled(show)),
    issues = r.issues.filter((d) => d.severity !== 'info');
  return (
    <footer>
      <button className={issues.length ? 'warning' : 'ready'} onClick={() => dialog('export')}>
        {issues.length ? (
          <>
            <AlertCircle />
            {issues.length} {issues.length === 1 ? 'issue' : 'issues'}
          </>
        ) : (
          <>
            <CheckCircle2 />
            Export ready
          </>
        )}
      </button>
      <i />
      <button onClick={() => openRoster()}>
        <Users />
        {show.performers.length} performers
      </button>
      <button onClick={() => dialog('export')}>
        <AudioLines />
        {r.events} / {r.maxEvents} events
      </button>
      <div className="grow" />
      {newer && (
        <button title={'Studio ' + newer + ' is available'} onClick={() => dialog('about')}>
          <Download />
          Update available
        </button>
      )}
      {recovery.phase !== 'idle' && (
        <button
          className={recovery.phase === 'failed' ? 'warning' : ''}
          title={
            recovery.updated
              ? 'Last local copy at ' + new Date(recovery.updated).toLocaleTimeString()
              : 'Recent & recovery'
          }
          onClick={() => dialog('recovery')}
        >
          <History />
          {recovery.phase === 'ready'
            ? 'Recovery copy saved'
            : recovery.phase === 'failed'
              ? 'Recovery failed'
              : recovery.phase === 'saving'
                ? 'Saving recovery copy…'
                : 'Unsaved edits'}
        </button>
      )}
      <button onClick={() => openPropsPanel(true)}>
        <Usb />
        {scan ? scan.receivers.length + ' receivers' : 'Receivers'}
      </button>
      <i />
      <Btn title="Keyboard shortcuts" onClick={() => dialog('shortcuts')}>
        <Keyboard />
        Shortcuts
      </Btn>
      <Btn title="Show settings" onClick={() => dialog('project')}>
        <Settings2 />
      </Btn>
    </footer>
  );
}
function Notifications() {
  const toasts = useEditor((s) => s.toasts);
  return (
    <div className="toasts" aria-live="polite">
      {toasts.slice(-3).map((t) => (
        <div key={t.id} className={'toast ' + t.tone}>
          {t.text}
        </div>
      ))}
    </div>
  );
}
function key(e: KeyboardEvent) {
  // The native designer handles Escape through its cancel event and checks for unsaved versions.
  const open = useSpace.getState().dialog;
  if (open === 'appEffect' || open === 'aiEffect') return;
  const el = e.target as HTMLElement,
    k = e.key.toLowerCase(),
    ctrl = e.ctrlKey || e.metaKey;
  // These two work while somebody types as well.
  const tool = ctrl && !e.shiftKey && !e.altKey ? ({ k: 'commands', ',': 'preferences' } as const)[k] : undefined;
  if (tool) {
    e.preventDefault();
    if (!document.querySelector('[role=dialog],dialog[open]')) {
      closeContextMenu();
      dialog(tool);
    }
    return;
  }
  if (e.key === 'Escape' && useSpace.getState().dialog) {
    if (!useVideo.getState().making) dialog(null);
    return;
  }
  if (
    document.querySelector('[role=dialog],[role=menu]') ||
    el.closest('input:not([type=range]),select,textarea,[contenteditable]')
  )
    return;
  const { selection, show, playheadMs, ui } = get();
  // Clip commands must not modify hidden lighting tracks in the drill editor.
  if (
    useSpace.getState().mode === 'Formation' &&
    (ctrl ? ['c', 'x', 'v', 'd'].includes(k) : ['s', 'delete', 'backspace'].includes(k))
  )
    return;
  const shortcuts: Record<string, () => unknown> = ctrl
    ? {
        s: () => cmd.saveProject(e.shiftKey),
        o: openShow,
        a: selectAll,
        z: e.shiftKey ? cmd.redo : cmd.undo,
        y: cmd.redo,
        d: cmd.duplicateSelection,
        l: cmd.toggleLoop,
        e: () => dialog('export'),
        c: copy,
        v: paste,
        x: cut,
      }
    : {
        ' ': cmd.togglePlay,
        home: () => seek(0),
        end: () => seek(show.lengthBeats),
        '[': () => cmd.jumpMark(-1),
        ']': () => cmd.jumpMark(1),
        m: newMark,
        s: split,
        '?': () => dialog('shortcuts'),
        // Any other button keeps its own Enter.
        ...(!e.repeat && (!el.closest('button,a,summary') || el.closest('[data-effect][aria-pressed=true]'))
          ? { enter: addPicked }
          : {}),
        delete: cmd.deleteSelection,
        backspace: cmd.deleteSelection,
        escape: () => {
          select();
          space({ expanded: false, selected: [], picked: null });
        },
        f: () => space((s) => ({ expanded: !s.expanded })),
      };
  if (!ctrl && (k === 'arrowleft' || k === 'arrowright')) {
    const v = (k === 'arrowleft' ? -1 : 1) * (ui.snap || 1) * (e.shiftKey ? 4 : 1);
    shortcuts[k] = () =>
      selection.clipIds.length ? cmd.nudgeSelection(v) : seek(tempoMapOf(show.tempo).msToBeat(playheadMs) + v);
  }
  const fn = shortcuts[k];
  if (Object.hasOwn(shortcuts, k) && typeof fn === 'function') {
    e.preventDefault();
    fn();
  }
}
function App() {
  const { expanded, mode: m } = useSpace();
  const [height, resize] = useState(0);
  useEffect(() => {
    const stop = startAudioWatch(),
      stopAccess = startAccessWatch(getBackend().access, (what) => {
        const draft = what === 'draft';
        const { dialog: open } = useSpace.getState();
        if (open === 'appEffect' || open === 'aiEffect') return false;
        if (what === 'effect') {
          if (open && open !== 'access') return false;
          const others = document.querySelectorAll('[role=dialog],dialog[open]').length;
          if (others > (open === 'access' ? 1 : 0)) return false;
          dialog('appEffect');
          return true;
        }
        if (draft && open === 'appDraft') return true;
        // Never replace something somebody is filling in, or stop a rehearsal. The header shows it too.
        // Somebody who just chose Allow is still looking at the connection, which makes way for a draft.
        const others = [...document.querySelectorAll('[role=dialog],dialog[open]')].length;
        if (others > (draft && open === 'access' ? 1 : 0) || (draft && useEditor.getState().playing)) {
          toast(draft ? 'An AI app suggests a change' : 'An AI app is asking to read this show');
          return false;
        }
        dialog(draft ? 'appDraft' : 'access');
        return true;
      }),
      stopRecovery = startRecovery(getBackend()),
      end = packageProbe ? () => {} : startDeviceWatch();
    readSelection(() => useSpace.getState().selected);
    drawWith(drawFrames);
    const stopDesigner = useSpace.subscribe((next, prev) => {
      if (prev.dialog === 'appEffect' && next.dialog !== 'appEffect') closeDesign();
    });
    void loadMyEffects();
    if (packageProbe) void checkPackage(packageProbe);
    const sync = useEditor.subscribe((s, p) => {
      if (s.dirty !== p.dirty) notifyDirty(s.dirty);
      if (
        useSpace.getState().exactFormationBeat !== undefined &&
        (s.playheadMs !== p.playheadMs || s.sessionId !== p.sessionId)
      )
        space({ exactFormationBeat: undefined });
    });
    function leave(e: BeforeUnloadEvent) {
      if (cmd.backendKind === 'web' && get().dirty) {
        e.preventDefault();
        e.returnValue = true;
      }
    }
    window.addEventListener('keydown', key);
    window.addEventListener('beforeunload', leave);
    return () => {
      stop();
      stopAccess();
      stopDesigner();
      stopRecovery();
      end();
      sync();
      window.removeEventListener('keydown', key);
      window.removeEventListener('beforeunload', leave);
    };
  }, []);
  return (
    <div className={'app ' + (expanded ? 'expanded' : '')}>
      {!expanded && <Header />}
      <main>
        <div className="workspace">
          <Stage />
          {!expanded && m !== 'Rehearse' && (
            <div
              className="divider"
              title="Resize field and timeline"
              onDoubleClick={() => resize(0)}
              onPointerDown={(e) => {
                const h = e.currentTarget.parentElement!.querySelector('.timeline')!.clientHeight;
                drag(e, (_, dy) => resize(clamp(h - dy, 150, window.innerHeight - 350)));
              }}
            />
          )}
          <Transport />
          {!expanded &&
            (m === 'Rehearse' ? (
              <Rehearsal />
            ) : (
              <div className="sequencer" style={height ? { height } : undefined}>
                <Timeline />
              </div>
            ))}
        </div>
        {!expanded && (m === 'Sequence' ? <Inspector /> : m === 'Formation' ? <FormationPanel /> : null)}
      </main>
      {!expanded && <Footer />}
      <Dialogs />
      <PropsPanel />
      <DrillImport />
      <RosterEditor />
      <PropDesigner />
      <AssignmentReview />
      <TimingReview />
      <PartTiming />
      <CompareLooks api={getBackend().assistant} />
      <Notifications />
      <ContextMenu />
    </div>
  );
}
async function start() {
  const { host } = getBackend();
  watchProblems(host);
  if (host && !packageProbe) await startDesktopUpdates(host);
  if (!packageProbe) startPreferences();
  // Load Explorer's selection before the starter show can receive edits.
  if (!packageProbe && cmd.backendKind === 'desktop') {
    let imported = await cmd.openProject({ startup: true });
    if (imported === undefined && usePreferences.getState().startWith === 'last') imported = await cmd.openLast();
    if (imported) dialog('importReport');
  }
  if (takeRestart()) dialog('recovery');
  createRoot(document.getElementById('root')!).render(
    <>
      <CrashScreen>
        <App />
      </CrashScreen>
      <CloseGuard host={packageProbe ? undefined : host} />
    </>,
  );
}
void start();
