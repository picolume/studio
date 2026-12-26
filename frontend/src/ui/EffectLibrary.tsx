import {
  BookmarkPlus,
  Ellipsis,
  FolderOpen,
  Layers,
  Pencil,
  Plus,
  Save,
  Search,
  Sparkles,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { CUSTOM } from '../core/customEffect';
import { CATEGORIES, EFFECTS } from '../core/effects';
import { layeredNeeds, lookNeeds } from '../core/library';
import type { Clip, SavedItem } from '../core/model';
import {
  aboutEffect,
  isEffect,
  keptAs,
  newest,
  saveUnsaved,
  unsavedEffects,
  type Reusable,
  type Unsaved,
} from '../core/myEffects';
import { formatTime, tempoMapOf } from '../core/tempo';
import { getBackend } from '../platform/backend';
import { setPlaying, targetTrackId } from '../state/commands';
import { addFromFile, describe, forget, keep, loadMyEffects, saveToFile, useMyEffects } from '../state/myEffects';
import { edit, toast, useEditor } from '../state/store';
import { useAIEnabled } from './AISettings';
import { Art } from './Art';
import { DRAG, addPicked, findEffect, pick, type EffectRef } from './effectShelf';
import { editEffect } from './EffectEditor';
import { Btn, Menu } from './kit';
import { NameInput } from './planFields';
import { PlaceSaved, SavedDialog, SavedFrame, swatches } from './SavedLooks';
import { SequenceLibrary } from './SequenceEditor';
import { dialog, space, useSpace } from './session';
import { Glyph } from './Timeline';
import './library.css';

/** Enough to fill the panel. A search looks through all of them. */
const SHOWN = 8;
const blank = { id: '', trackId: '', start: 0, length: 8 };
function pictured(item: Reusable): Clip {
  const v = newest(item);
  return { ...('step' in v ? v.step : v.look), ...blank } as Clip;
}
function EffectTile({
  item,
  from,
  about,
  children,
}: {
  item: Reusable;
  from: EffectRef['from'];
  about?: string;
  children?: ReactNode;
}) {
  const clip = useMemo(() => pictured(item), [item]);
  const picked = useSpace((s) => s.picked?.from === from && s.picked.id === item.id);
  return (
    <div className="effectTile">
      <button
        draggable
        data-effect
        aria-pressed={picked}
        title={item.note || item.name}
        onDragStart={(e) =>
          e.dataTransfer.setData(DRAG, JSON.stringify({ from, id: item.id } satisfies EffectRef))
        }
        onClick={() => pick({ from, id: item.id })}
      >
        <Art mini clip={clip} leds={newest(item).leds} />
        <span>
          <b>{item.name}</b>
          {about && <small>{about}</small>}
        </span>
      </button>
      <div className="tileTools">{children}</div>
    </div>
  );
}
function Shelf<T>({
  title,
  items,
  all,
  tile,
  children,
}: {
  title: string;
  items: T[];
  /** A search shows every match. */
  all: boolean;
  tile: (item: T) => ReactNode;
  children?: ReactNode;
}) {
  const [open, toggle] = useState(false);
  const shown = all || open ? items : items.slice(0, SHOWN);
  return (
    <div role="group" aria-label={title}>
      <h4>{title}</h4>
      {items.length > 0 && <div className="tiles">{shown.map(tile)}</div>}
      {!all && items.length > SHOWN && (
        <button className="soft wide shelfMore" onClick={() => toggle(!open)}>
          {open ? 'Show fewer' : 'Show all ' + items.length}
        </button>
      )}
      {children}
    </div>
  );
}
const details = (from: 'show' | 'mine' | 'used', id: string) => {
  setPlaying(false);
  space({ effect: { from, id } });
};

function NewEffect({ disabled }: { disabled: boolean }) {
  const enabled = useAIEnabled();
  const label = (
    <>
      <BookmarkPlus /> New custom effect
    </>
  );
  if (!enabled || !getBackend().assistant)
    return (
      <button className="soft accent newEffect" disabled={disabled} onClick={() => editEffect(null)}>
        {label}
      </button>
    );
  return (
    <div className="newEffect">
      <Menu title="New custom effect" label={label} disabled={disabled}>
        <button onClick={() => editEffect(null)}>
          <Pencil /> Open manual editor
        </button>
        <button
          onClick={() => {
            setPlaying(false);
            dialog('aiEffect');
          }}
        >
          <Sparkles /> AI effect designer
        </button>
      </Menu>
    </div>
  );
}

export function EffectLibrary() {
  const [query, search] = useState('');
  const [page, toggle] = useState<'Effects' | 'Sequences'>('Effects');
  const show = useEditor((s) => s.show);
  const mine = useMyEffects();
  const [saving, exporting] = useState(false);
  const picked = useSpace((s) => s.picked);
  useEffect(() => void loadMyEffects(), []);
  const t = show.tracks.find((t) => t.id === targetTrackId());
  const unsaved = useMemo(() => unsavedEffects(show), [show]);
  const wanted = query.trim().toLowerCase();
  const match = (name: string) => name.toLowerCase().includes(wanted);
  const library = show.library ?? [];
  // An effect kept as it is here belongs to every show, so it is listed once.
  const here = library.filter(isEffect).filter((s) => match(s.name) && keptAs(mine.items, s) !== 'same');
  const kept = mine.items.filter((s) => match(s.name));
  const used = unsaved.filter((u) => match(u.item.name));
  const palettes = library.filter((s) => s.kind === 'palette' && match(s.name));
  const tm = tempoMapOf(show.tempo);
  const where = ({ places, start }: Unsaved) =>
    (places.length === 1 ? 'Used at ' : places.length + ' uses, first at ') + formatTime(tm.beatToMs(start));
  async function star(item: Reusable) {
    if ((await keep(item)) && picked?.from === 'show' && picked.id === item.id)
      pick({ from: 'mine', id: item.id });
  }
  function save(u: Unsaved) {
    let name = '';
    try {
      edit('Save ' + u.item.name, (d) => void (name = saveUnsaved(d, u)));
      // Somebody looking at it keeps looking at the saved one.
      if (picked?.id === u.item.id) pick({ from: 'show', id: useEditor.getState().show.library!.at(-1)!.id });
    } catch (e) {
      return toast((e as Error).message, 'error');
    }
    toast('Saved ' + name + ' in this show. Open its details to rename it.');
  }
  return (
    <>
      <div className="libraryMode">
        <button className={page === 'Effects' ? 'active' : ''} onClick={() => toggle('Effects')}>
          <Layers size={14} />
          Effects
        </button>
        <button className={page === 'Sequences' ? 'active' : ''} onClick={() => toggle('Sequences')}>
          Sequences
        </button>
      </div>
      {page === 'Sequences' ? (
        <SequenceLibrary />
      ) : (
        <section>
          <div className="search">
            <Search />
            <input
              placeholder="Search effects"
              aria-label="Find an effect"
              value={query}
              onChange={(e) => search(e.target.value)}
            />
          </div>
          <p>
            Click an effect to look at it. Drag it to the timeline to use it, or press <kbd>Enter</kbd> to add it
            to <b>{t?.name ?? 'a track'}</b> at the playhead.
          </p>
          {match('New custom effect') && <NewEffect disabled={mine.phase !== 'ready'} />}
          {(kept.length > 0 || !wanted) && (
            <Shelf
              title="My effects"
              items={kept}
              all={!!wanted}
              tile={(item) => (
                <EffectTile key={item.id} item={item} from="mine">
                  <Btn title={'Details of ' + item.name} onClick={() => details('mine', item.id)}>
                    <Ellipsis />
                  </Btn>
                </EffectTile>
              )}
            >
              {mine.phase === 'failed' ? (
                <div className="shelfNote" role="alert">
                  <p className="warning">Studio could not read My effects. {mine.error} Nothing was changed.</p>
                  <button className="soft" onClick={() => void loadMyEffects()}>
                    Try again
                  </button>
                </div>
              ) : (
                <>
                  {!mine.items.length && mine.phase === 'ready' && (
                    <p>Effects you keep here are ready in every show on this computer.</p>
                  )}
                  {!wanted && mine.phase === 'ready' && (
                    <div className="inline shelfTools">
                      <button className="soft" onClick={() => void addFromFile()}>
                        <FolderOpen />
                        Add from file
                      </button>
                      <button
                        className="soft"
                        disabled={!mine.items.length && !here.length && !used.length}
                        title="Choose effects to save as a .lumeffects file"
                        onClick={() => exporting(true)}
                      >
                        <Save />
                        Save to file
                      </button>
                    </div>
                  )}
                </>
              )}
            </Shelf>
          )}
          {here.length > 0 && (
            <Shelf
              title="Saved in this show"
              items={here}
              all={!!wanted}
              tile={(item) => {
                const differs = keptAs(mine.items, item) === 'different';
                return (
                  <EffectTile
                    key={item.id}
                    item={item}
                    from="show"
                    about={differs ? 'Differs from My effects' : undefined}
                  >
                    {!differs && mine.phase === 'ready' && (
                      <Btn title={'Keep ' + item.name + ' in My effects'} onClick={() => void star(item)}>
                        <Star />
                      </Btn>
                    )}
                    <Btn title={'Details of ' + item.name} onClick={() => details('show', item.id)}>
                      <Ellipsis />
                    </Btn>
                  </EffectTile>
                );
              }}
            />
          )}
          {used.length > 0 && (
            <Shelf
              title="Used here, not saved"
              items={used}
              all={!!wanted}
              tile={(u) => (
                <EffectTile key={u.item.id} item={u.item} from="used" about={where(u)}>
                  <button className="soft" aria-label={'Save ' + u.item.name} onClick={() => save(u)}>
                    Save
                  </button>
                </EffectTile>
              )}
            />
          )}
          {CATEGORIES.map((cat) => {
            const defs = Object.values(EFFECTS).filter(
              (d) => d.category === cat.id && d.id !== CUSTOM && match(d.name),
            );
            return defs.length ? (
              <div key={cat.id}>
                <h4>{cat.label}</h4>
                <div className="tiles">
                  {defs.map((d) => (
                    <button
                      key={d.id}
                      data-effect
                      aria-pressed={picked?.from === 'builtin' && picked.id === d.id}
                      draggable
                      onDragStart={(e) => e.dataTransfer.setData('application/x-picolume-effect', d.id)}
                      title={d.description}
                      onClick={() => pick({ from: 'builtin', id: d.id })}
                    >
                      <Art mini clip={{ ...blank, effect: d.id, params: d.defaults }} />
                      <span>
                        <Glyph id={d.id} />
                        {d.name}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            ) : null;
          })}
          {palettes.length > 0 && <Palettes items={palettes} />}
        </section>
      )}
      {page === 'Effects' && picked && <Preview key={picked.from + picked.id} picked={picked} />}
      {saving && (
        <SaveEffects
          groups={[
            ['My effects', mine.items],
            ['Saved in this show', here],
            ['Used here, not saved', used.map((u) => u.item)],
          ]}
          close={() => exporting(false)}
        />
      )}
    </>
  );
}
/** A moving look at one effect. It stays in view while the list scrolls. */
function Preview({ picked }: { picked: EffectRef }) {
  const show = useEditor((s) => s.show);
  useMyEffects((s) => s.items);
  const def = picked.from === 'builtin' ? EFFECTS[picked.id] : undefined;
  const item = findEffect(picked);
  const content = item && newest(item);
  const clip = useMemo(
    () => (def ? { ...blank, effect: def.id, params: def.defaults } : item && pictured(item)),
    // Saving other effects makes new objects, which must not restart the picture.
    [def, JSON.stringify(content)],
  );
  if (!clip) return null;
  const { from } = picked;
  const name = def?.name ?? item!.name;
  const lines = def ? [def.description] : aboutEffect(item!);
  return (
    <div className="effectPreview" role="region" aria-label={'Preview of ' + name}>
      <div className="between">
        <b>{name}</b>
        <Btn title="Close preview" onClick={() => pick(null)}>
          <X />
        </Btn>
      </div>
      <Art
        clip={clip}
        leds={content?.leds}
        beats={def?.defaultLength ?? (content && 'step' in content ? content.step.length : 16)}
        tm={tempoMapOf(show.tempo)}
      />
      {item?.note && <p>{item.note}</p>}
      <ul>
        {lines.slice(0, 4).map((text) => (
          <li key={text}>{text}</li>
        ))}
        {lines.length > 4 && <li>and {lines.length - 4} more</li>}
      </ul>
      <button className="primary" title="Add at the playhead (Enter)" onClick={addPicked}>
        <Plus />
        Add at playhead
      </button>
      {def?.kind === 'native' && (
        <button className="soft" onClick={() => editEffect(picked)}>
          <Pencil />
          Make my own version
        </button>
      )}
      {item && (
        <div className="inline">
          <button className="soft" onClick={() => editEffect(picked)}>
            {from === 'mine' ? 'Edit' : 'Edit a copy'}
          </button>
          {(from === 'show' || from === 'mine') && (
            <button className="soft" onClick={() => details(from, picked.id)}>
              Details
            </button>
          )}
          <button
            className="soft"
            title="Save this effect as a .lumeffects file"
            onClick={() => void saveToFile([item], item.name)}
          >
            <Save />
            Save to file
          </button>
        </div>
      )}
    </div>
  );
}
/** Picks which effects go in one file. They need not be saved anywhere first. */
function SaveEffects({ groups, close }: { groups: [string, Reusable[]][]; close: () => void }) {
  const all = groups.flatMap(([, items]) => items);
  // Effects somebody chose to save are ticked. Without any, everything on the timeline is.
  const [chosen, choose] = useState(() => {
    const saved = groups.slice(0, 2).flatMap(([, items]) => items);
    return new Set((saved.length ? saved : all).map((s) => s.id));
  });
  const going = all.filter((s) => chosen.has(s.id));
  const tick = (items: Reusable[], on: boolean) => {
    const next = new Set(chosen);
    for (const { id } of items)
      if (on) next.add(id);
      else next.delete(id);
    choose(next);
  };
  return (
    <SavedFrame name="Save effects to a file" close={close}>
      <div className="dialogBody">
        <p>
          On the other computer, choose <b>Add from file</b> in the Effects panel.
        </p>
        {groups.map(([title, items]) => {
          const on = items.every((s) => chosen.has(s.id));
          return items.length ? (
            <fieldset key={title} className="fileEffects" aria-label={title}>
              <div className="between">
                <h4>{title}</h4>
                <button
                  className="soft"
                  aria-label={(on ? 'Clear ' : 'Choose all in ') + title}
                  onClick={() => tick(items, !on)}
                >
                  {on ? 'Clear' : 'Choose all'}
                </button>
              </div>
              {items.map((s) => (
                <label key={s.id} className="check">
                  <input
                    type="checkbox"
                    checked={chosen.has(s.id)}
                    onChange={(e) => tick([s], e.target.checked)}
                  />
                  <Art mini clip={pictured(s)} leds={newest(s).leds} />
                  <span>{s.name}</span>
                </label>
              ))}
            </fieldset>
          ) : null;
        })}
      </div>
      <div className="between seqFooter">
        <span>Saves a .lumeffects file. Nothing in this show changes.</span>
        <button
          className="primary"
          disabled={!going.length}
          onClick={() =>
            void saveToFile(going, going.length === 1 ? going[0]!.name : 'My effects').then((ok) => ok && close())
          }
        >
          <Save />
          {'Save ' + going.length + (going.length === 1 ? ' effect' : ' effects')}
        </button>
      </div>
    </SavedFrame>
  );
}
function Palettes({ items }: { items: SavedItem[] }) {
  return (
    <div role="group" aria-label="Palettes">
      <h4>Palettes</h4>
      {items.map((s) => (
        <div key={s.id} className="seqCard">
          <button className="seqOpen" onClick={() => details('show', s.id)}>
            <b>{s.name}</b>
          </button>
          <div className="seqBar">
            {swatches(s).map((color, i) => (
              <span key={i} style={{ flex: 1, background: color }} />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

/** One window for whichever effect somebody opened. It stays put when the panel behind it changes. */
export function EffectDetails() {
  const open = useSpace((s) => s.effect);
  const library = useEditor((s) => s.show.library);
  useMyEffects((s) => s.items);
  if (!open) return null;
  const close = () => space({ effect: null });
  const item = open.from === 'show' ? library?.find((s) => s.id === open.id) : findEffect(open);
  if (!item) return null;
  if (open.from === 'show') return <SavedDialog key={item.id} item={item} spot={open} close={close} />;
  if (!isEffect(item)) return null;
  return open.from === 'mine' ? (
    <KeptDialog key={item.id} item={item} spot={open} close={close} />
  ) : (
    <SavedFrame key={item.id} name={item.name} close={close}>
      <div className="dialogBody">
        <Needs item={item} />
        <PlaceSaved from="used" item={item} version={1} spot={open} close={close} />
      </div>
    </SavedFrame>
  );
}
function Needs({ item }: { item: Reusable }) {
  const v = newest(item);
  const needs = 'step' in v ? layeredNeeds(v.step, v.leds) : lookNeeds(v.look, v.leds);
  return (
    <ul>
      {needs.map((text) => (
        <li key={text}>{text}</li>
      ))}
    </ul>
  );
}
function KeptDialog({
  item,
  spot,
  close,
}: {
  item: Reusable;
  spot: { trackId?: string; start?: number };
  close: () => void;
}) {
  const [removing, remove] = useState(false);
  return (
    <SavedFrame name={item.name} close={close}>
      <div className="dialogBody">
        <div className="savedFields">
          <NameInput label="Name" value={item.name} onValue={(name) => void describe(item.id, { name })} />
          <label>
            What to watch for
            <input
              aria-label="Saved note"
              placeholder="Optional"
              maxLength={240}
              defaultValue={item.note}
              onBlur={(e) => {
                const note = e.target.value.trim();
                if (note !== item.note) void describe(item.id, { note });
              }}
            />
          </label>
        </div>
        <Needs item={item} />
        <PlaceSaved from="mine" item={item} version={1} spot={spot} close={close} />
      </div>
      <div className="between seqFooter">
        {removing ? (
          <>
            <span>
              Remove {item.name} from My effects? This cannot be undone. Shows that use it keep their copies.
            </span>
            <button className="soft" onClick={() => remove(false)}>
              Keep it
            </button>
            <button
              className="danger"
              onClick={() => {
                close();
                void forget(item.id).then((done) => done && toast('Removed ' + item.name + ' from My effects'));
              }}
            >
              Remove
            </button>
          </>
        ) : (
          <>
            <span>Kept on this computer. A show that uses it gets its own copy.</span>
            <button className="soft" onClick={() => editEffect({ from: 'mine', id: item.id })}>
              <Pencil />
              Edit
            </button>
            <button className="soft" onClick={() => void saveToFile([item], item.name)}>
              <Save />
              Save to file
            </button>
            <Btn title={'Remove ' + item.name} onClick={() => remove(true)}>
              <Trash2 />
            </Btn>
          </>
        )}
      </div>
    </SavedFrame>
  );
}
