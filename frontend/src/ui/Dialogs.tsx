import { lazy, Suspense, useState, useRef, useEffect } from 'react';
import type { Draft, RecentFile } from '../platform/backend';
import { parseShow } from '../core/schema';
import { rehearsal, lightingHash, type Rehearsal } from '../core/rehearsal';
import { lightingDifferences, maxLightingBytes } from '../core/binary';
import { exportReadiness, type WireShow } from '../core/compile';
import { RehearsalBriefing } from './RehearsalBriefing';
import { ShowReview } from './ShowReview';
import { ShowTime } from './ShowTime';
import { PracticeRemote } from './PracticeRemote';
import { Handoff } from './Handoff';
import { AIChoice } from './AIHelp';
import { ConnectApp } from './ConnectApp';
import { AppDraftReview } from './AppDraftReview';
import { guard } from './session';
import { Clapperboard, Download, Usb, X, Plus, Trash2, Music, CheckCircle2, Flag, Users } from 'lucide-react';
import { compiled, edit, loadDocument, useEditor, toast } from '../state/store';
import { getBackend } from '../platform/backend';
import { defaultProps, starter } from '../core/studio';

import { CUE_SLOTS } from '../core/model';
import { tempoMapOf } from '../core/tempo';
import * as cmd from '../state/commands';
import { openPropsPanel } from '../state/devices';
import { openRoster } from './RosterEditor';
import { dialog, mode, useSpace, select, get, beat, newMark, seek, time, space } from './session';
import { Btn, Num } from './kit';
import { MusicMap } from './MusicMap';
import { About } from './About';
import { CommandList } from './CommandList';
import { PreferencesWindow } from './Preferences';
import { changeTiming } from '../state/timing';
import { useVideo } from '../state/video';
import { openDesign } from '../state/appDesigns';

const VideoExport = lazy(() => import('./VideoExport').then((m) => ({ default: m.VideoExport })));
const AssistantDialog = lazy(() => import('./Assistant').then((m) => ({ default: m.AssistantDialog })));
const AIEffectDesigner = lazy(() => import('./AIEffectDesigner'));

function NewShow() {
  const [name, rename] = useState('Untitled show'),
    [count, people] = useState(defaultProps),
    [groups, sections] = useState(1),
    [bpm, tempo] = useState(120),
    [beats, length] = useState(128);
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        cmd.setPlaying(false);
        await getBackend().resetAudio();
        loadDocument(
          starter(name.trim() || 'Untitled show', count, Math.min(count, groups), bpm, beats),
          null,
          'next',
        );
        mode('Sequence');
        dialog(null);
        select([], 's0');
        space({ tab: 'Effects' });
      }}
    >
      <label>
        Show name
        <input autoFocus required value={name} onChange={(e) => rename(e.target.value)} />
      </label>
      <div className="two">
        <label>
          Performers
          <Num label="Performers" value={count} min={1} max={224} onValue={people} />
        </label>
        <label>
          Sections
          <Num label="Sections" value={groups} min={1} max={Math.min(16, count)} onValue={sections} />
        </label>
        <label>
          Tempo
          <Num label="Tempo" value={bpm} unit="BPM" min={20} max={400} onValue={tempo} />
        </label>
        <label>
          Length
          <Num label="Length" value={beats} min={1} unit="beats" onValue={length} />
        </label>
      </div>
      <p>
        {count === defaultProps && groups === 1
          ? 'Starts with six trios, prop IDs 1–18 and one empty track for all props. Each trio is also available as a target group.'
          : 'Starts with an empty track for each section and sequential prop IDs. You can change assignments in the roster.'}
      </p>
      <button className="primary wide" type="submit">
        Create show
      </button>
    </form>
  );
}
function Project() {
  const show = useEditor((s) => s.show);
  const tm = tempoMapOf(show.tempo);
  return (
    <>
      <label>
        Show name
        <input
          value={show.name}
          onChange={(e) =>
            edit('Rename show', (d) => {
              d.name = e.target.value;
            })
          }
        />
      </label>
      <div className="two">
        <label>
          Show length
          <Num
            label="Show length"
            value={show.lengthBeats}
            unit="beats"
            min={1}
            max={99999}
            onValue={(v) =>
              edit('Set length', (d) => {
                d.lengthBeats = v;
              })
            }
          />
        </label>
        <label>
          Duration<div className="numBox">{time(tm.beatToMs(show.lengthBeats))}</div>
        </label>
      </div>
      <hr />
      <div className="between">
        <h4>Tempo map</h4>
        <button
          onClick={() => {
            const b = tm.beatOf(tm.position(beat()).measure);
            if (show.tempo.some((t) => t.startBeat === b)) return toast('Tempo already set for this measure');
            edit('Add tempo change', (d) => {
              d.tempo.push({ startBeat: b, bpm: tm.bpmAt(b), beatsPerMeasure: tm.position(b).beatsPerMeasure });
              d.tempo.sort((a, b) => a.startBeat - b.startBeat);
            });
          }}
        >
          <Plus />
          At current measure
        </button>
      </div>
      {show.tempo.map((s, i) => (
        <div key={s.startBeat} className="formRow">
          <button onClick={() => seek(s.startBeat)}>Beat {s.startBeat}</button>
          <Num
            label="Tempo"
            value={s.bpm}
            min={20}
            max={400}
            step={0.1}
            unit="BPM"
            onValue={(v) =>
              changeTiming({
                label: 'Set tempo',
                recipe: (d) => {
                  d.tempo[i]!.bpm = v;
                },
              })
            }
          />
          <Num
            label="Counts per measure"
            value={s.beatsPerMeasure}
            min={1}
            max={32}
            unit="counts"
            onValue={(v) =>
              edit('Set meter', (d) => {
                d.tempo[i]!.beatsPerMeasure = v;
              })
            }
          />
          <Btn
            title="Remove tempo"
            disabled={s.startBeat === 0}
            onClick={() =>
              changeTiming({
                label: 'Delete tempo',
                recipe: (d) => {
                  d.tempo.splice(i, 1);
                },
              })
            }
          >
            <Trash2 />
          </Btn>
        </div>
      ))}
      <hr />
      <div className="between">
        <h4>Rehearsal markers</h4>
        <button onClick={newMark}>
          <Plus />
          At playhead
        </button>
      </div>
      {show.marks.map((m, i) => (
        <div className="formRow marks" key={m.id}>
          <Btn title="Jump to marker" onClick={() => seek(m.beat)}>
            <Flag />
          </Btn>
          <input
            aria-label="Marker name"
            key={m.label}
            defaultValue={m.label}
            onBlur={(e) => {
              const label = e.target.value.trim() || m.label;
              e.target.value = label;
              edit('Rename marker', (d) => {
                d.marks[i]!.label = label;
              });
            }}
          />
          <Num
            label="Marker beat"
            value={m.beat}
            step={0.25}
            unit="beat"
            max={show.lengthBeats - 0.01}
            onValue={(v) =>
              edit('Move marker', (d) => {
                d.marks[i]!.beat = v;
              })
            }
          />
          <Btn title="Delete marker" onClick={() => cmd.removeMark(m.id)}>
            <Trash2 />
          </Btn>
        </div>
      ))}
      <hr />
      <h4>Remote buttons</h4>
      <div className="two">
        {CUE_SLOTS.map((k) => (
          <div className="inline" key={k}>
            {k}
            <select
              aria-label={'Cue ' + k}
              value={show.cues[k] ?? ''}
              onChange={(e) =>
                edit('Assign cue', (d) => {
                  d.cues[k] = e.target.value || null;
                })
              }
            >
              <option value="">Unassigned</option>
              {show.marks.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
            </select>
          </div>
        ))}
      </div>
      <hr />
      <div className="inline">
        <button onClick={() => dialog('music')}>
          <Music />
          Soundtrack
        </button>
        <button
          onClick={() => {
            dialog(null);
            openRoster();
          }}
        >
          <Users />
          Roster & hardware
        </button>
      </div>
    </>
  );
}
function RehearsalPack() {
  const show = useEditor((s) => s.committedShow);
  const [bundle, setBundle] = useState<Rehearsal | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let active = true;
    setBundle(null);
    setError('');
    rehearsal(show, compiled(show))
      .then((pack) => {
        if (active) setBundle(pack);
      })
      .catch((e) => {
        if (active) setError(String(e));
      });
    return () => {
      active = false;
    };
  }, [show]);
  async function save() {
    if (!bundle || busy) return;
    setBusy(true);
    try {
      const saved = await getBackend().exportRehearsal(bundle);
      if (saved) {
        dialog(null);
        toast('Saved ' + saved.split(/[\\/]/).pop());
      }
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <div className="between" style={{ marginBottom: 12 }}>
        <button onClick={() => dialog('export')} disabled={busy}>
          Back to export
        </button>
        <button className="primary" disabled={!bundle || busy} onClick={save}>
          <Download />
          {busy ? 'Packing…' : 'Save rehearsal ZIP'}
        </button>
      </div>
      <p>
        Includes Project.lum with any embedded music, show.bin and this printable run sheet. Saving the ZIP leaves
        your project save point unchanged.
      </p>
      {error && (
        <p className="warning" role="alert">
          {error}
        </p>
      )}
      {bundle && (
        <iframe
          sandbox=""
          title="Run sheet preview"
          srcDoc={bundle.sheet}
          style={{ width: '100%', height: '56vh', border: 0, borderRadius: 8 }}
        />
      )}
    </>
  );
}
function CheckLighting({ wire }: { wire: WireShow }) {
  const input = useRef<HTMLInputElement>(null);
  const [result, setResult] = useState<{ wire: WireShow; match: boolean; text: string }>();
  const [checking, setChecking] = useState(false);
  async function compare(file: File) {
    setChecking(true);
    setResult(undefined);
    try {
      if (file.size > maxLightingBytes) throw Error('This file is too large for a show.bin.');
      const bytes = new Uint8Array(await file.arrayBuffer());
      const changes = lightingDifferences(wire, bytes);
      const code = await lightingHash(bytes);
      setResult({
        wire,
        match: !changes.length,
        text: changes.length
          ? `${file.name} (${code}) differs in ${changes.join(', ')}. Export again for the current show.`
          : `${file.name} (${code}) matches the current lighting export byte for byte.`,
      });
    } catch (e) {
      setResult({ wire, match: false, text: e instanceof Error ? e.message : String(e) });
    } finally {
      setChecking(false);
    }
  }
  return (
    <>
      <input
        hidden
        type="file"
        aria-label="Lighting file"
        accept=".bin"
        ref={input}
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) void compare(file);
        }}
      />
      <button disabled={checking} onClick={() => input.current?.click()}>
        {checking ? 'Checking…' : 'Check show.bin'}
      </button>
      {result?.wire === wire && (
        <p role="status" className={result.match ? 'ready' : 'warning'}>
          {result.text}
        </p>
      )}
    </>
  );
}
function Export() {
  const s = useEditor((s) => s.committedShow),
    r = compiled(s),
    check = exportReadiness(r);
  const blocked = !check.canExport;
  return (
    <>
      <h3>{s.name}</h3>
      <p>
        Receiver file · {check.bytes.toLocaleString()} bytes · {check.events} of {check.maxEvents} events
      </p>
      <progress max={check.maxEvents} value={check.events} />
      {!check.issues.length && (
        <p className="ready inline">
          <CheckCircle2 />
          All show checks passed
        </p>
      )}
      {check.issues.map((d, i) => (
        <div key={i} className="issue">
          <span className={'sev ' + (d.severity === 'error' ? 'bad' : d.severity === 'warning' ? 'warn' : 'info')}>
            {d.severity}
          </span>
          <p>{d.message}</p>
          {d.clipIds && (
            <button
              onClick={() => {
                mode('Sequence');
                select(d.clipIds);
                const c = s.clips.find((c) => c.id === d.clipIds?.[0]);
                if (c) seek(c.start);
                dialog(null);
              }}
            >
              View
            </button>
          )}
          {d.performerIds && (
            <button
              onClick={() => {
                dialog(null);
                openRoster();
              }}
            >
              Roster
            </button>
          )}
        </div>
      ))}
      <p>
        Save a .lum project to keep the soundtrack and editable timeline. The receiver file contains lighting
        instructions and remote cues.
      </p>
      <div className="inline">
        <button className="primary" disabled={blocked} onClick={() => cmd.exportShowBin()}>
          <Download />
          Export show.bin
        </button>
        <button
          className="soft"
          onClick={() => {
            dialog(null);
            openPropsPanel(true);
          }}
        >
          <Usb />
          Receivers
        </button>
        <button onClick={() => cmd.saveProject(true)}>Save .lum</button>
      </div>
      {!blocked && (
        <div style={{ marginTop: 12 }}>
          <CheckLighting wire={r.wire} />
        </div>
      )}
      <div style={{ marginTop: 18, paddingTop: 16, borderTop: '1px solid var(--line)' }}>
        <button className="soft" disabled={blocked} onClick={() => dialog('rehearsal')}>
          <Flag />
          Preview rehearsal ZIP
        </button>
        <p>Pack the editable project, lighting file, cue times, prop checklist and formation diagrams together.</p>
        <button className="soft" onClick={() => dialog('video')}>
          <Clapperboard />
          Export video
        </button>
        <p>Save the show as a movie with its music, for anyone to watch.</p>
      </div>
    </>
  );
}
const keys = [
  ['Play / pause', 'Space'],
  ['Jump to start', 'Home'],
  ['Previous / next marker', '[ / ]'],
  ['Add marker', 'M'],
  ['Loop section', 'Ctrl L'],
  ['Expand field', 'F'],
  ['Find a command', 'Ctrl K'],
  ['Select multiple', 'Shift + click'],
  ['Select with a box', 'Shift + drag'],
  ['Select all', 'Ctrl A'],
  ['More choices', 'Right-click'],
  ['Free drag', 'Alt + drag'],
  ['Nudge selection', '← / →'],
  ['Split selection', 'S'],
  ['Add the effect you are previewing', 'Enter'],
  ['Duplicate', 'Ctrl D'],
  ['Remove clip', 'Delete'],
  ['Cut / copy / paste', 'Ctrl X / C / V'],
  ['Undo / redo', 'Ctrl Z / Y'],
  ['Open / save', 'Ctrl O / S'],
  ['Export', 'Ctrl E'],
  ['Preferences', 'Ctrl ,'],
];
function Recovery() {
  const [recent, setRecent] = useState<RecentFile[]>([]);
  const [busy, setBusy] = useState(false);
  const [items, setItems] = useState<Draft[] | null>(null);
  const [error, setError] = useState(false);
  const backend = getBackend();
  useEffect(() => {
    void backend
      .listRecent()
      .then(setRecent)
      .catch(() => toast('Could not read recent files.', 'error'));
    void backend
      .listDrafts()
      .then(setItems)
      .catch(() => setError(true));
  }, [backend]);
  async function openFile(path: string) {
    setBusy(true);
    try {
      const imported = await cmd.openProject(path);
      if (imported !== undefined) {
        mode('Sequence');
        dialog(imported ? 'importReport' : null);
      }
    } finally {
      setBusy(false);
    }
  }
  async function restore(id: string) {
    setBusy(true);
    try {
      cmd.setPlaying(false);
      const json = await backend.openDraft(id);
      loadDocument(parseShow(json), null, 'next', true);
      mode('Sequence');
      dialog(null);
      toast('Opened a recovery copy. Save it as a new .lum project.');
    } catch (e) {
      toast('Could not restore this copy. ' + String(e), 'error');
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      {recent.length > 0 && (
        <>
          <div className="between">
            <h4>Recent projects</h4>
            <button
              title="Remove names from history and keep the projects on disk"
              onClick={() =>
                void backend
                  .clearRecent()
                  .then(() => setRecent([]))
                  .catch(() => toast('Could not clear history.', 'error'))
              }
            >
              Clear list
            </button>
          </div>
          {recent.map((file) => (
            <div className="between key" key={file.path}>
              <div style={{ minWidth: 0, overflowWrap: 'anywhere' }}>
                <b>{file.path.split(/[\\/]/).pop()}</b>
                <div
                  style={{
                    fontSize: 12,
                    color: 'var(--fg-2)',
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                  }}
                  title={file.path}
                >
                  {file.path}
                </div>
              </div>
              <button disabled={busy} onClick={() => guard(() => void openFile(file.path))}>
                Open
              </button>
            </div>
          ))}
        </>
      )}
      <h4>Recovery copies</h4>
      <p>
        Studio keeps the last five edited sessions on this device.{' '}
        {backend.kind === 'desktop'
          ? 'Previous saves are also kept for up to five projects.'
          : 'Clearing site data removes browser copies.'}{' '}
        Restore opens a separate copy.
      </p>
      {error ? (
        <p className="warning">Recovery storage unavailable. Save your work as a .lum file.</p>
      ) : !items ? (
        <p>Loading…</p>
      ) : !items.length ? (
        <p>Make an edit and pause for a few seconds to create your first copy.</p>
      ) : (
        items.map((d) => (
          <div className="between key" key={d.id}>
            <div style={{ minWidth: 0, overflowWrap: 'anywhere' }}>
              <b>{d.name || 'Untitled'}</b>
              <div style={{ fontSize: 12, color: 'var(--fg-2)' }}>
                {d.id.startsWith('backup_') ? 'Previous save' : 'Autosave'} ·{' '}
                {new Date(d.updated).toLocaleString()}
              </div>
            </div>
            <button disabled={busy} onClick={() => guard(() => void restore(d.id))}>
              Restore
            </button>
          </div>
        ))
      )}
    </>
  );
}
const titles = {
  briefing: 'Rehearsal briefing',
  rehearsal: 'Rehearsal ZIP',
  review: 'Show review',
  remote: 'Practice the remote',
  handoff: 'Handoff',
  ai: 'How do you want to use AI?',
  access: 'Use your own AI app',
  appDraft: 'Draft from an AI app',
  importReport: 'Original Studio import',
  recovery: 'Recent & recovery',
  manual: 'PicoLume Studio guide',
  new: 'New show',
  project: 'Show settings',
  music: 'Soundtrack',
  discard: 'Unsaved changes',
  export: 'Export show',
  shortcuts: 'Keyboard shortcuts',
  about: 'About Studio',
  preferences: 'Preferences',
  video: 'Export video',
  time: 'Insert or remove time',
};
export function Dialogs() {
  const notes = useEditor((s) => s.importNotes);
  const { dialog: d, onDiscard } = useSpace();
  const making = useVideo((s) => !!s.making);

  if (!d) return null;
  // A stray click or Escape must not hide a video that is being made. It has its own Stop button.
  const close = () => (d === 'video' && making ? undefined : dialog(null));
  if (d === 'appEffect') {
    const external = openDesign();
    return external ? (
      <Suspense fallback={null}>
        <AIEffectDesigner external={external} close={close} />
      </Suspense>
    ) : null;
  }
  if (d === 'assistant' || d === 'aiEffect') {
    const api = getBackend().assistant;
    const Window = d === 'aiEffect' ? AIEffectDesigner : AssistantDialog;
    return api ? (
      <Suspense fallback={null}>
        <Window api={api} close={close} />
      </Suspense>
    ) : null;
  }
  if (d === 'commands')
    return (
      <div
        className="modalWrap"
        onClick={(e) => {
          if (e.target === e.currentTarget) close();
        }}
      >
        <CommandList close={close} />
      </div>
    );
  return (
    <div
      className="modalWrap"
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <dialog
        style={
          d === 'rehearsal' || d === 'handoff' || d === 'appDraft' || d === 'video' || d === 'time'
            ? { width: 'min(940px,95vw)' }
            : d === 'manual' || d === 'music' || d === 'review' || d === 'remote'
              ? { width: 'min(1140px,96vw)' }
              : undefined
        }
        role="dialog"
        open
        aria-label={titles[d]}
        onKeyDown={(e) => {
          if (e.key === 'Escape') close();
        }}
      >
        <div className="between title">
          <h2>{titles[d]}</h2>
          <Btn title="Close" onClick={close} disabled={d === 'video' && making}>
            <X />
          </Btn>
        </div>
        <div className="dialogBody" style={d === 'manual' ? { padding: 0, overflow: 'hidden' } : undefined}>
          {d === 'briefing' ? (
            <RehearsalBriefing />
          ) : d === 'rehearsal' ? (
            <RehearsalPack />
          ) : d === 'review' ? (
            <ShowReview />
          ) : d === 'remote' ? (
            <PracticeRemote />
          ) : d === 'time' ? (
            <ShowTime />
          ) : d === 'video' ? (
            <Suspense fallback={null}>
              <VideoExport />
            </Suspense>
          ) : d === 'handoff' ? (
            <Handoff />
          ) : d === 'ai' ? (
            <AIChoice />
          ) : d === 'access' ? (
            <ConnectApp />
          ) : d === 'appDraft' ? (
            <AppDraftReview />
          ) : d === 'importReport' ? (
            <>
              <p>Review the conversion before rehearsal. The original file stays intact.</p>
              {notes.map((note, i) => (
                <p className="note-box" key={i}>
                  {note}
                </p>
              ))}
              <div className="inline">
                <button className="primary" onClick={close}>
                  Review show
                </button>
                <button
                  onClick={async () => {
                    await cmd.saveProject();
                    if (get().sourceKind === 'next') close();
                  }}
                >
                  Save converted copy
                </button>
              </div>
            </>
          ) : d === 'manual' ? (
            <iframe
              title="Studio guide"
              style={{ display: 'block', border: 0, width: '100%', height: 'calc(90vh - 70px)' }}
              src="./manual.html"
            />
          ) : d === 'about' ? (
            <About />
          ) : d === 'preferences' ? (
            <PreferencesWindow />
          ) : d === 'recovery' ? (
            <Recovery />
          ) : d === 'project' ? (
            <Project />
          ) : d === 'new' ? (
            <NewShow />
          ) : d === 'export' ? (
            <Export />
          ) : d === 'music' ? (
            <MusicMap />
          ) : d === 'discard' ? (
            <>
              <p>Save your changes before switching shows?</p>
              <div className="inline">
                <button
                  className="primary"
                  onClick={async () => {
                    await cmd.saveProject();
                    if (!get().dirty) {
                      close();
                      onDiscard?.();
                    }
                  }}
                >
                  Save
                </button>
                <button
                  onClick={() => {
                    close();
                    onDiscard?.();
                  }}
                >
                  Discard
                </button>
                <button onClick={close}>Cancel</button>
              </div>
            </>
          ) : (
            <>
              {keys.map(([a, b]) => (
                <div className="between key" key={a}>
                  {a}
                  <kbd>{b}</kbd>
                </div>
              ))}
            </>
          )}
        </div>
      </dialog>
    </div>
  );
}
